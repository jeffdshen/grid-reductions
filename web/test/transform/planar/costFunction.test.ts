import { writeCellConfiguration } from '../../../src/parser/cellConfigurationParser';
import { ReductionPipeline } from '../../../src/reduction/pipeline';
import { directionListKey } from '../../../src/transform/gadgetUtils';
import { AbstractCostFunction, BaseCost } from '../../../src/transform/planar/costFunction';
import { DijkstrasPather } from '../../../src/transform/planar/dijkstrasPather';
import { CellConfiguration } from '../../../src/types/configuration/cellConfiguration';
import { type Cell, NodeCell, TurnCell } from '../../../src/types/configuration/cells';
import { Direction } from '../../../src/types/direction';
import { Side } from '../../../src/types/side';
import { seededRandom } from '../../../src/utils/random';
import { loadExample } from '../../helpers/examples';

describe('cost function', () => {
  it('keeps the same detour with a fractional incremental weight', async () => {
    const { gadgetSet } = new ReductionPipeline(await loadExample('Akari'));
    const { gadgetSet: big } = new ReductionPipeline(await loadExample('Minesweeper'));
    const { EAST, NORTH, WEST } = Direction;
    const key = directionListKey([WEST, NORTH]);
    gadgetSet.turns.set(key, big.turns.get(key)!);
    const grid = new CellConfiguration(7, 5);
    const start = new Side(0, 2, EAST);
    const end = new Side(5, 2, EAST);
    grid.put(new NodeCell('start', [0]), start.location);
    grid.put(new NodeCell('end', [1]), end.location);
    grid.put(new TurnCell(NORTH, WEST), 6, 0);

    const path = new DijkstrasPather(grid, start, new AbstractCostFunction(grid, gadgetSet, 0.7), false).getPath(end);
    // web-port goes below the destination; weighting the sum selects the upper detour.
    expect(path.some(s => s.x === 5 && s.y === 3)).toBe(true);
  });

  it('preserves per-axis rounding with fractional incremental weights', async () => {
    const { gadgetSet } = new ReductionPipeline(await loadExample('Akari'));
    const { gadgetSet: big } = new ReductionPipeline(await loadExample('Minesweeper'));
    const turn = new TurnCell(Direction.NORTH, Direction.WEST);
    const grid = new CellConfiguration(1, 2);
    grid.put(turn, 0, 0);
    const cost = new AbstractCostFunction(grid, gadgetSet, 0.7);
    const key = directionListKey([Direction.NORTH, Direction.WEST]);
    gadgetSet.turns.set(key, big.turns.get(key)!);
    // At (0, 1) the 6x6 turn grows the existing column by 3 and the empty row by 6.
    expect(cost.getCost(turn, 0, 1)).toBe(3 * 0.7 + 6 * 0.7 + 6 + 6 + 1);
  });

  it('prices a replacement turn without rebuilding the cost function', async () => {
    const { gadgetSet } = new ReductionPipeline(await loadExample('Akari'));
    const { gadgetSet: big } = new ReductionPipeline(await loadExample('Minesweeper'));
    const key = directionListKey([Direction.NORTH, Direction.WEST]);
    const cost = new BaseCost(new CellConfiguration(1, 1), gadgetSet);
    const turn = new TurnCell(Direction.NORTH, Direction.WEST);
    expect(cost.getCost(turn, 0, 0)).toBe(7);
    gadgetSet.turns.set(key, big.turns.get(key)!);
    expect(cost.getCost(turn, 0, 0)).toBe(13);
  });

  it('reports a removed turn when an existing cost function next uses it', async () => {
    const { gadgetSet } = new ReductionPipeline(await loadExample('Akari'));
    const key = directionListKey([Direction.NORTH, Direction.WEST]);
    const cost = new BaseCost(new CellConfiguration(1, 1), gadgetSet);
    gadgetSet.turns.delete(key);
    expect(() => cost.getCost(new TurnCell(Direction.NORTH, Direction.WEST), 0, 0)).toThrow(`Missing gadget for ${key}`);
  });

  it('uses the gadget set as it is when the cost function is built', async () => {
    const { gadgetSet } = new ReductionPipeline(await loadExample('Akari'));
    const { gadgetSet: big } = new ReductionPipeline(await loadExample('Minesweeper'));
    const key = directionListKey([Direction.NORTH, Direction.WEST]);
    const turn = new TurnCell(Direction.NORTH, Direction.WEST);
    const grid = new CellConfiguration(1, 1);
    const before = new BaseCost(grid, gadgetSet).getCost(turn, 0, 0);

    gadgetSet.turns.set(key, big.turns.get(key)!);
    const after = new BaseCost(grid, gadgetSet).getCost(turn, 0, 0);

    const size = (g: { sizeX: number; sizeY: number }) => g.sizeX + g.sizeY + 1;
    expect(before).toBe(3 + 3 + 1);
    expect(after).toBe(size(big.turns.get(key)!));
  });

  it('planarizes the same after a turn is replaced and restored as with a fresh gadget set', async () => {
    const data = await loadExample('Akari');
    const fresh = new ReductionPipeline(data);
    const edited = new ReductionPipeline(data);
    const minesweeper = new ReductionPipeline(await loadExample('Minesweeper'));
    const key = directionListKey([Direction.NORTH, Direction.WEST]);

    // build costs with a 6x6 turn, then restore the stock 3x3 Akari turn
    edited.gadgetSet.turns.set(key, minesweeper.gadgetSet.turns.get(key)!);
    new BaseCost(new CellConfiguration(1, 1), edited.gadgetSet);
    edited.gadgetSet.turns.set(key, fresh.gadgetSet.turns.get(key)!);

    const atomic = fresh.substitute(fresh.parseFormula('x || !x'));
    const layout = (p: ReductionPipeline) =>
      writeCellConfiguration(p.planarize(atomic, { random: seededRandom(1), iterations: 1 }));
    expect(layout(edited)).toBe(layout(fresh));
  });

  it('routes around a cell that a getCost override makes expensive', async () => {
    class AvoidCenter extends BaseCost {
      override getCost(c: Cell, x: number, y: number): number {
        return super.getCost(c, x, y) + (x === 3 && y === 1 ? 100 : 0);
      }
    }

    const grid = new CellConfiguration(7, 3);
    const { gadgetSet } = new ReductionPipeline(await loadExample('Akari'));
    const start = new Side(0, 1, Direction.EAST);
    const end = new Side(6, 1, Direction.WEST);
    const avoid = new DijkstrasPather(grid, start, new AvoidCenter(grid, gadgetSet), false);
    const plain = new DijkstrasPather(grid, start, new BaseCost(grid, gadgetSet), false);
    expect(plain.getPath(end).some((s) => s.x === 3 && s.y === 1)).toBe(true);
    expect(avoid.getPath(end).some((s) => s.x === 3 && s.y === 1)).toBe(false);
    expect(avoid.distanceTo(end)).toBeGreaterThan(plain.distanceTo(end));
  });
});
