import { writeCellConfiguration, parseCellConfiguration } from '../src/parser/cellConfigurationParser';
import { ReductionPipeline } from '../src/reduction/pipeline';
import { loadReductionData } from '../src/reduction/reductionData';
import { withNodeSymmetries } from '../src/reduction/spec';
import { CellType } from '../src/types/configuration/cells';
import type { CellConfiguration } from '../src/types/configuration/cellConfiguration';
import { seededRandom } from '../src/utils/random';
import { cellNetlist, validatePlacement } from '../src/verify/placementValidator';
import { getSpec, loadExample, readExample } from './helpers/examples';

describe('full pipeline', () => {
  it.each(['Akari', 'Minesweeper'])('%s formula reduces to a valid placement', async (name) => {
    const spec = getSpec(name);
    const pipeline = new ReductionPipeline(await loadExample(name));
    const atomic = pipeline.substitute(pipeline.parseFormula(spec.formula));
    const t0 = performance.now();
    const layout = pipeline.planarize(atomic, { random: seededRandom(1) });
    const t1 = performance.now();
    const placement = pipeline.align(layout);
    const grid = pipeline.toGrid(placement);
    const t2 = performance.now();
    console.log(
      `${name}: layout ${layout.sizeX}x${layout.sizeY} in ${(t1 - t0).toFixed(0)}ms, ` +
        `grid ${grid.sizeX}x${grid.sizeY} in ${(t2 - t1).toFixed(0)}ms`,
    );

    const check = validatePlacement(placement.config, placement.nodeGadgets, { layout: layout, atomic: atomic });
    expect(check.errors).toEqual([]);
    expect([check.sizeX, check.sizeY]).toEqual([grid.sizeX, grid.sizeY]);

    // the layout survives a write/parse round trip
    const reparsed = parseCellConfiguration(writeCellConfiguration(layout));
    expect(cellNetlist(reparsed)).toEqual(cellNetlist(layout));
  });

  it.each(['Akari', 'Minesweeper'])('%s resolves xor, xnor, nand, nor and constants to its gadgets', async (name) => {
    const pipeline = new ReductionPipeline(await loadExample(name));
    expect(() => pipeline.substitute(pipeline.parseFormula('(a != b) && (b !| true) == false'))).not.toThrow();
  });

  it('reduces a formula with constants and nand to a valid Akari placement', async () => {
    const pipeline = new ReductionPipeline(await loadExample('Akari'));
    const atomic = pipeline.substitute(pipeline.parseFormula('a !& true'));
    const layout = pipeline.planarize(atomic, { random: seededRandom(1) });
    const placement = pipeline.align(layout);
    expect(validatePlacement(placement.config, placement.nodeGadgets, { layout: layout, atomic: atomic }).errors).toEqual([]);
  });

  it('chooses among rotated and reflected node gadget variants', async () => {
    const spec = withNodeSymmetries(getSpec('Akari'), 'all');
    const pipeline = new ReductionPipeline(await loadReductionData(spec, (p) => readExample(spec.base, p)));
    const gadgets = pipeline.gadgetSet;
    expect(gadgets.getVariants('AND').map((v) => v.key)).toEqual(['r0', 'r90', 'r180', 'r270', 't0', 't90', 't180', 't270']);
    // NOT is mirror symmetric, so its reflections are aliases of its rotations
    expect(gadgets.getVariants('NOT').map((v) => [v.key, v.aliases])).toEqual([
      ['r0', ['t270']],
      ['r90', ['t0']],
      ['r180', ['t90']],
      ['r270', ['t180']],
    ]);
    expect(gadgets.getGadget('NOT', 't270')).toBe(gadgets.getGadget('NOT'));
    expect(() => gadgets.getGadget('NOT', 'r45')).toThrow(/No variant r45 of gadget NOT/);

    const atomic = pipeline.substitute(pipeline.parseFormula(spec.formula));
    const layout = pipeline.planarize(atomic, { random: seededRandom(2) });
    const variants = (l: CellConfiguration) => {
      const set = new Set<string>();
      for (let i = 0; i < l.sizeX; i++) {
        for (let j = 0; j < l.sizeY; j++) {
          const c = l.getCellXY(i, j);
          if (c.cellType === CellType.NODE || c.cellType === CellType.PORT) set.add(`${c.getId()}:${c.getVariant()}`);
        }
      }
      return [...set].sort();
    };
    expect(variants(layout).some((v) => !v.endsWith(':r0'))).toBe(true);

    const placement = pipeline.align(layout);
    const grid = pipeline.toGrid(placement);
    expect(validatePlacement(placement.config, placement.nodeGadgets, { layout: layout, atomic: atomic }).errors).toEqual([]);

    // the chosen variants survive a write/parse round trip and align to the same grid
    const reparsed = parseCellConfiguration(writeCellConfiguration(layout));
    expect(variants(reparsed)).toEqual(variants(layout));
    const placement2 = pipeline.align(reparsed);
    expect(validatePlacement(placement2.config, placement2.nodeGadgets, { layout: reparsed, atomic: atomic }).errors).toEqual([]);
    const grid2 = pipeline.toGrid(placement2);
    expect([grid2.sizeX, grid2.sizeY]).toEqual([grid.sizeX, grid.sizeY]);
  });
});
