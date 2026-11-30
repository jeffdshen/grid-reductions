import { FrobeniusWirer } from '../../../src/transform/wiring/frobeniusWirer';
import { Direction } from '../../../src/types/direction';
import { Side } from '../../../src/types/side';
import { readTestGadget } from '../../helpers/resources';

const dir = 'types/gadget/circuit/';

describe('FrobeniusWirer', () => {
  it('builds wires of exact lengths', () => {
    const wires = ['wire_2', 'wire_3', 'wire_5', 'wire_7'].map((n) => readTestGadget(`${dir}${n}.txt`));
    const empty = readTestGadget(`${dir}empty.txt`);
    const wirer = new FrobeniusWirer(wires);
    expect(wirer.minThickness(Direction.EAST)).toBe(0);
    expect(wirer.minLength(Direction.EAST, 0)).toBe(24);
    expect(wirer.minLength(Direction.EAST, 2)).toBe(2);
    expect(wirer.minLength(Direction.EAST, 1)).toBe(2);

    const grid = wirer.wire(new Side(0, 1, Direction.WEST), 8, 1).toGrid(empty.getCellXY(0, 0));
    expect(grid.sizeX).toBe(8);
    expect(grid.sizeY).toBe(3);
    const grid2 = wirer.wire(new Side(0, 1, Direction.WEST), 24, 0).toGrid(empty.getCellXY(0, 0));
    expect(grid2.sizeX).toBe(24);
    expect(grid2.sizeY).toBe(2);
  });
});
