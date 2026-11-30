import { writeCellConfiguration, parseCellConfiguration } from '../src/parser/cellConfigurationParser';
import { ReductionPipeline } from '../src/reduction/pipeline';
import { seededRandom } from '../src/utils/random';
import { cellNetlist, validatePlacement } from '../src/verify/placementValidator';
import { getSpec, loadExample } from './helpers/examples';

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

    const check = validatePlacement(layout, placement.config, placement.nodeGadgets, atomic);
    expect(check.errors).toEqual([]);
    expect([check.sizeX, check.sizeY]).toEqual([grid.sizeX, grid.sizeY]);

    // the layout survives a write/parse round trip
    const reparsed = parseCellConfiguration(writeCellConfiguration(layout));
    expect([...cellNetlist(reparsed)].sort()).toEqual([...cellNetlist(layout)].sort());
  });
});
