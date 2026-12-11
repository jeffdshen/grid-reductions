import { parseCellConfiguration } from '../../src/parser/cellConfigurationParser';
import { parseGadget } from '../../src/parser/gadgetParser';
import { ReductionPipeline } from '../../src/reduction/pipeline';
import { GadgetCompactor } from '../../src/transform/compactor';
import { getRotations, getSymmetries } from '../../src/transform/gadgetUtils';
import { type GadgetPlacement, LPGadgetPlacer } from '../../src/transform/lpGadgetPlacer';
import { GadgetSet } from '../../src/transform/planar/gadgetSet';
import { CellConfiguration } from '../../src/types/configuration/cellConfiguration';
import { CellType, CrossoverCell, PortCell, TurnCell, WireCell } from '../../src/types/configuration/cells';
import { GadgetConfiguration } from '../../src/types/configuration/gadgetConfiguration';
import { Direction } from '../../src/types/direction';
import { Location } from '../../src/types/location';
import { type Random, seededRandom } from '../../src/utils/random';
import { placementStats } from '../../src/verify/placementStats';
import { checkPlacement, validatePlacement } from '../../src/verify/placementValidator';
import { getSpec, loadExample, readExample } from '../helpers/examples';
import { readTestGadget } from '../helpers/resources';

const { NORTH, SOUTH, EAST, WEST } = Direction;
const testGadget = (name: string) => readTestGadget(`transform/${name}.txt`);

function wireGadget(len: number, thick: number): ReturnType<typeof parseGadget> {
  const h = 2 * thick + 1;
  const rows: string[] = [];
  rows.push(Array(len + 2).fill('_').join(' '));
  for (let y = 0; y < h; y++) {
    const left = y === thick ? 'I_0' : '_';
    const right = y === thick ? 'O_0' : '_';
    rows.push([left, ...Array(len).fill('w'), right].join(' '));
  }
  rows.push(Array(len + 2).fill('_').join(' '));
  return parseGadget(`WIRE\n${len} ${h}\n${rows.join('\n')}\n`, `w-${len}x${h}`);
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/** 2-4 straight wires of random length, thickness and (often off-centre) port row, lengths coprime. */
function randomWires(random: Random): ReturnType<typeof parseGadget>[] {
  const int = (lo: number, hi: number) => lo + Math.floor(random() * (hi - lo + 1));
  for (;;) {
    const wires = Array.from({ length: int(2, 4) }, (_, i) => {
      const len = int(1, 8);
      const h = int(1, 7);
      const row = int(0, h - 1);
      const rows = [Array(len + 2).fill('_').join(' ')];
      for (let y = 0; y < h; y++) {
        rows.push([y === row ? 'I_0' : '_', ...Array(len).fill('w'), y === row ? 'O_0' : '_'].join(' '));
      }
      rows.push(Array(len + 2).fill('_').join(' '));
      return parseGadget(`WIRE\n${len} ${h}\n${rows.join('\n')}\n`, `w${i}-${len}x${h}r${row}`);
    });
    if (wires.map((w) => w.sizeX).reduce(gcd) === 1) return wires;
  }
}

function addNotLoop(grid: CellConfiguration, x0: number, y0: number, x1: number, y1: number, id: number): void {
  const wire = (x: number, y: number, d: Direction) => {
    const cell = grid.getCellXY(x, y);
    grid.put(cell.cellType === CellType.WIRE ? new CrossoverCell(cell.getOutputDirection(0), d) : WireCell.getWire(d), x, y);
  };
  for (let x = x0 + 1; x < x1; x++) {
    wire(x, y0, EAST);
    wire(x, y1, WEST);
  }
  for (let y = y0 + 1; y < y1; y++) {
    wire(x1, y, SOUTH);
    wire(x0, y, NORTH);
  }
  grid.put(new TurnCell(SOUTH, EAST), x0, y0);
  grid.put(
    new PortCell(
      'NOT',
      [id],
      [WEST],
      [SOUTH],
      new Map([
        [WEST, 0],
        [SOUTH, 0],
      ]),
    ),
    x1,
    y0,
  );
  grid.put(new TurnCell(NORTH, WEST), x1, y1);
  grid.put(new TurnCell(EAST, NORTH), x0, y1);
}

function crossingLoops(): CellConfiguration {
  const grid = new CellConfiguration(7, 7);
  addNotLoop(grid, 0, 2, 4, 6, 0);
  addNotLoop(grid, 2, 0, 6, 4, 1);
  return grid;
}

/** A 2-cell LargeNode (bigand, named AND) fed by two VAR nodes and feeding an END node. */
function bigAndLayout(): CellConfiguration {
  const grid = new CellConfiguration(6, 4);
  grid.put(new PortCell('VAR', [0], [], [EAST], new Map([[EAST, 0]])), 0, 1);
  grid.put(new PortCell('VAR', [1], [], [EAST], new Map([[EAST, 0]])), 0, 2);
  grid.put(WireCell.getWire(EAST), 1, 1);
  grid.put(WireCell.getWire(EAST), 1, 2);
  grid.put(new PortCell('AND', [2], [WEST], [], new Map([[WEST, 0]])), 2, 1);
  grid.put(
    new PortCell(
      'AND',
      [2],
      [WEST],
      [EAST],
      new Map([
        [WEST, 1],
        [EAST, 0],
      ]),
    ),
    2,
    2,
  );
  grid.put(WireCell.getWire(EAST), 3, 2);
  grid.put(new PortCell('END', [3], [WEST], [], new Map([[WEST, 0]])), 4, 2);
  return grid;
}

const CASES: [string, string][] = [
  ['Akari', 'akari-layout.txt'],
  ['Akari', 'akari-and-layout.txt'],
  ['Akari', 'akari-mcphail-unopt-layout.txt'],
  ['Akari', 'akari-mcphail-opt-layout.txt'],
  ['Minesweeper', 'minesweeper-layout.txt'],
  ['Minesweeper', 'minesweeper-opt-layout.txt'],
];

describe('GadgetCompactor', () => {
  it.each(CASES)('%s %s: compacts the aligned layout to a smaller valid placement', async (name, file) => {
    const pipeline = new ReductionPipeline(await loadExample(name));
    const layout = parseCellConfiguration(readExample(getSpec(name).base, file), file);
    const aligned = pipeline.align(layout);
    const compacted = pipeline.compact(aligned);

    expect(validatePlacement(compacted.config, compacted.nodeGadgets, { layout }).errors).toEqual([]);
    expect(compacted.width * compacted.height).toBeLessThan(aligned.width * aligned.height);

    const before = placementStats(aligned.config, aligned.nodeGadgets);
    const after = placementStats(compacted.config, compacted.nodeGadgets);
    expect([after.sizeX, after.sizeY]).toEqual([compacted.width, compacted.height]);
    // node, turn and crossover gadgets are kept; only wires are rebuilt
    const { wire: _w0, ...rigidBefore } = before.gadgets;
    const { wire: _w1, ...rigidAfter } = after.gadgets;
    expect(rigidAfter).toEqual(rigidBefore);
  });

  it('compacts asymmetric fat wires without overlapping bands or mismatched dimensions', () => {
    const gadgets = new GadgetSet(
      ['wire-3x6', 'wire-6x4', 'wire-9x4'].map(testGadget).flatMap(getSymmetries),
      getSymmetries(testGadget('turn')),
      getRotations(testGadget('crossover')),
      testGadget('empty'),
      [testGadget('bigand'), testGadget('not')],
    );
    const layout = crossingLoops();
    const aligned = new LPGadgetPlacer(gadgets).place(layout);
    const compacted = new GadgetCompactor(gadgets).compact(aligned);

    expect(validatePlacement(compacted.config, compacted.nodeGadgets, { layout }).errors).toEqual([]);
    expect(compacted.width * compacted.height).toBeLessThanOrEqual(aligned.width * aligned.height);
    if (compacted !== aligned) {
      const stats = placementStats(compacted.config, compacted.nodeGadgets);
      expect([stats.sizeX, stats.sizeY]).toEqual([compacted.width, compacted.height]);
    }
  });

  it.each([
    ['fat wires', ['wire-3x6', 'wire-6x4', 'wire-9x4'].map(testGadget)],
    ['mixed thin and thick wires', [wireGadget(5, 0), wireGadget(7, 0), wireGadget(2, 1), wireGadget(3, 1)]],
    ['length-1 wires (minLength 0)', [wireGadget(1, 0), wireGadget(2, 0)]],
  ])('compacts a LargeNode + TurnShifter placement with %s', (_label, baseWires) => {
    const varG = parseGadget('VAR\n3 3\n_ _ _ _ _\n_ v v v _\n_ v v v O_0\n_ v v v _\n_ _ _ _ _\n', 'var');
    const endG = parseGadget('END\n3 3\n_ _ _ _ _\n_ e e e _\nI_0 e e e _\n_ e e e _\n_ _ _ _ _\n', 'end');
    const gadgets = new GadgetSet(
      baseWires.flatMap(getSymmetries),
      getSymmetries(testGadget('turn')),
      getRotations(testGadget('crossover')),
      testGadget('empty'),
      [testGadget('bigand'), varG, endG],
    );
    const layout = bigAndLayout();
    const aligned = new LPGadgetPlacer(gadgets).place(layout);
    const compacted = new GadgetCompactor(gadgets).compact(aligned);

    expect(validatePlacement(compacted.config, compacted.nodeGadgets, { layout }).errors).toEqual([]);
    expect(compacted.width * compacted.height).toBeLessThanOrEqual(aligned.width * aligned.height);
    if (compacted !== aligned) {
      const stats = placementStats(compacted.config, compacted.nodeGadgets);
      expect([stats.sizeX, stats.sizeY]).toEqual([compacted.width, compacted.height]);
    }
  });

  it('handles minLength 0 runs shrinking to length 0 across another gadget without inverted-box overlap', () => {
    const w1 = wireGadget(1, 1);
    const w2 = wireGadget(2, 1);
    const src = parseGadget('SRC\n2 3\n_ _ _ _\n_ s s _\n_ s s O_0\n_ s s _\n_ _ _ _\n', 'src');
    const dst = parseGadget('DST\n2 3\n_ _ _ _\n_ d d _\nI_0 d d _\n_ d d _\n_ _ _ _\n', 'dst');
    const bar = parseGadget('BAR\n6 1\n_ _ _ _ _ _ _ _\n_ b b b b b b _\n_ _ _ _ _ _ _ _\n', 'bar');
    const gadgets = new GadgetSet(
      [w1, w2].flatMap(getSymmetries),
      [],
      [],
      testGadget('empty'),
      [src, dst, bar],
    );
    const config = new GadgetConfiguration();
    const srcId = config.connect(new Location(1, 0), src);
    config.connect(new Location(3, 0), w2);
    const dstId = config.connect(new Location(5, 0), dst);
    // spans across x = 1..6 directly below where the shrunk length-0 seam lands at [2, 1]
    const barId = config.connect(new Location(1, 3), bar);
    const nodeGadgets = new Map([
      ['0', srcId],
      ['1', dstId],
      ['2', barId],
    ]);
    const compacted = new GadgetCompactor(gadgets).compact({ config, nodeGadgets, width: 7, height: 4 });

    expect(checkPlacement(compacted.config, compacted.nodeGadgets).errors).toEqual([]);
    const stats = placementStats(compacted.config, compacted.nodeGadgets);
    expect([stats.sizeX, stats.sizeY]).toEqual([compacted.width, compacted.height]);
    expect(compacted.width * compacted.height).toBeLessThan(7 * 4);
  });

  // any placement the alignment produces, for any wire set, must compact to a valid, no larger placement
  it('compacts placements with random wire sets validly', () => {
    const varG = parseGadget('VAR\n3 3\n_ _ _ _ _\n_ v v v _\n_ v v v O_0\n_ v v v _\n_ _ _ _ _\n', 'var');
    const endG = parseGadget('END\n3 3\n_ _ _ _ _\n_ e e e _\nI_0 e e e _\n_ e e e _\n_ _ _ _ _\n', 'end');
    let compactedCount = 0;
    for (let seed = 0; seed < 100; seed++) {
      const random = seededRandom(seed);
      const wires = randomWires(random).flatMap(random() < 0.5 ? getSymmetries : getRotations);
      const gadgets = new GadgetSet(
        wires,
        getSymmetries(testGadget('turn')),
        getRotations(testGadget('crossover')),
        testGadget('empty'),
        [testGadget('bigand'), testGadget('not'), varG, endG],
      );
      for (const [name, layout] of [
        ['crossingLoops', crossingLoops()],
        ['bigAndLayout', bigAndLayout()],
      ] as const) {
        let aligned: GadgetPlacement;
        try {
          aligned = new LPGadgetPlacer(gadgets).place(layout);
        } catch {
          // the alignment itself does not support every wire set; only compaction is tested here
          continue;
        }
        const where = `seed ${seed}, ${name}`;
        const compacted = new GadgetCompactor(gadgets).compact(aligned);
        expect(validatePlacement(compacted.config, compacted.nodeGadgets, { layout }).errors, where).toEqual([]);
        expect(compacted.width * compacted.height, where).toBeLessThanOrEqual(aligned.width * aligned.height);
        const stats = placementStats(compacted.config, compacted.nodeGadgets);
        expect([stats.sizeX, stats.sizeY], where).toEqual([compacted.width, compacted.height]);
        compactedCount++;
      }
    }
    expect(compactedCount).toBeGreaterThan(100);
  });
});
