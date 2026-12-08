import { writeCellConfiguration } from '../../../src/parser/cellConfigurationParser';
import { ReductionPipeline } from '../../../src/reduction/pipeline';
import { directionListKey } from '../../../src/transform/gadgetUtils';
import { BaseCost } from '../../../src/transform/planar/costFunction';
import { DijkstrasPather } from '../../../src/transform/planar/dijkstrasPather';
import { CellConfiguration } from '../../../src/types/configuration/cellConfiguration';
import type { Cell } from '../../../src/types/configuration/cells';
import { Direction } from '../../../src/types/direction';
import type { Location } from '../../../src/types/location';
import { Side } from '../../../src/types/side';
import { seededRandom } from '../../../src/utils/random';
import { loadExample } from '../../helpers/examples';

describe('routing equivalence with web-port', () => {
  it.fails('produces the same layout after restoring a turn as with a fresh gadget set', async () => {
    const data = await loadExample('Akari');
    const fresh = new ReductionPipeline(data);
    const edited = new ReductionPipeline(data);
    const minesweeper = new ReductionPipeline(await loadExample('Minesweeper'));
    const key = directionListKey([Direction.NORTH, Direction.WEST]);

    // Prime the routing costs with a 6x6 turn, then restore the stock 3x3 Akari turn.
    edited.gadgetSet.turns.set(key, minesweeper.gadgetSet.turns.get(key)!);
    new BaseCost(new CellConfiguration(1, 1), edited.gadgetSet);
    edited.gadgetSet.turns.set(key, fresh.gadgetSet.turns.get(key)!);

    const atomic = fresh.substitute(fresh.parseFormula('x || !x'));
    const layout = (p: ReductionPipeline) =>
      writeCellConfiguration(p.planarize(atomic, { random: seededRandom(1), iterations: 1 }));
    expect(layout(edited)).toBe(layout(fresh));
  });

  it.fails('honors a getCost override when choosing between a straight path and a detour', async () => {
    class AvoidCenter extends BaseCost {
      override getCost(c: Cell, loc: Location): number {
        return super.getCost(c, loc) + (loc.x === 3 && loc.y === 1 ? 100 : 0);
      }
    }

    const grid = new CellConfiguration(7, 3);
    const { gadgetSet } = new ReductionPipeline(await loadExample('Akari'));
    const start = new Side(0, 1, Direction.EAST);
    const end = new Side(6, 1, Direction.WEST);
    const pather = new DijkstrasPather(grid, start, new AvoidCenter(grid, gadgetSet), false);
    expect(pather.getPath(end).some((s) => s.x === 3 && s.y === 1)).toBe(false);
  });
});
