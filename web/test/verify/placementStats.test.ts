import { parseCellConfiguration } from '../../src/parser/cellConfigurationParser';
import { ReductionPipeline } from '../../src/reduction/pipeline';
import { placementStats, routingKind } from '../../src/verify/placementStats';
import { loadExample, readExample } from '../helpers/examples';

describe('placementStats', () => {
  it.each(['Akari', 'Minesweeper'])('%s: classifies the typed routing gadgets by their ports', async (game) => {
    const data = await loadExample(game);
    for (const type of ['wire', 'turn', 'crossover'] as const) {
      for (const g of data.typedGadgets.get(type) ?? []) expect(routingKind(g), `${g.name}`).toBe(type);
    }
  });

  it('measures the Akari layout placement', async () => {
    const pipeline = new ReductionPipeline(await loadExample('Akari'));
    const placement = pipeline.align(parseCellConfiguration(readExample('Akari', 'akari-layout.txt')));
    const stats = placementStats(placement.config, placement.nodeGadgets);
    const grid = pipeline.toGrid(placement);
    expect([stats.sizeX, stats.sizeY]).toEqual([grid.sizeX, grid.sizeY]);
    expect(stats.gadgets).toEqual({ node: placement.nodeGadgets.size, wire: 21, turn: 7, crossover: 0, other: 0 });
    expect(stats.fill).toBeGreaterThan(0);
    expect(stats.fill).toBeLessThanOrEqual(1);
  });
});
