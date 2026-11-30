import { parseCellConfiguration } from '../src/parser/cellConfigurationParser';
import { parseStringGrid } from '../src/parser/stringGridParser';
import { ReductionPipeline } from '../src/reduction/pipeline';
import { validatePlacement } from '../src/verify/placementValidator';
import { getSpec, loadExample, readExample } from './helpers/examples';

const CASES: [string, string, string][] = [
  ['Akari', 'akari-layout.txt', 'akari.txt'],
  ['Akari', 'akari-and-layout.txt', 'akari-and-unopt.txt'],
  ['Akari', 'akari-and-opt-layout.txt', 'akari-and-opt.txt'],
  ['Akari', 'akari-or-layout.txt', 'akari-or.txt'],
  ['Akari', 'akari-mcphail-unopt-layout.txt', 'akari-mcphail-unopt.txt'],
  ['Akari', 'akari-mcphail-opt-layout.txt', 'akari-mcphail-opt.txt'],
  ['Minesweeper', 'minesweeper-layout.txt', 'minesweeper.txt'],
  ['Minesweeper', 'minesweeper-opt-layout.txt', 'minesweeper-opt.txt'],
];

describe('alignment of Java golden layouts', () => {
  it.each(CASES)('%s %s matches the Java output size and is valid', async (name, layoutFile, gridFile) => {
    const spec = getSpec(name);
    const pipeline = new ReductionPipeline(await loadExample(name));
    const layout = parseCellConfiguration(readExample(spec.base, layoutFile), layoutFile);
    const placement = pipeline.align(layout);
    const grid = pipeline.toGrid(placement);
    const golden = parseStringGrid(readExample(spec.base, gridFile));
    expect([grid.sizeX, grid.sizeY]).toEqual([golden.sizeX, golden.sizeY]);

    const check = validatePlacement(placement.config, placement.nodeGadgets, { layout: layout });
    expect(check.errors).toEqual([]);
    expect(check.netlist.edges.size).toBeGreaterThan(0);
  });
});
