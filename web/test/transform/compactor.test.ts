import { parseCellConfiguration } from '../../src/parser/cellConfigurationParser';
import { ReductionPipeline } from '../../src/reduction/pipeline';
import { placementStats } from '../../src/verify/placementStats';
import { validatePlacement } from '../../src/verify/placementValidator';
import { getSpec, loadExample, readExample } from '../helpers/examples';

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
});
