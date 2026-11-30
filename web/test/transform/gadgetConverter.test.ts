import { gadgetToCellConfiguration } from '../../src/transform/gadgetConverter';
import { CellType } from '../../src/types/configuration/cells';
import { Direction } from '../../src/types/direction';
import { readTestGadget } from '../helpers/resources';

describe('gadgetToCellConfiguration', () => {
  it('converts a gadget into port cells', () => {
    const gadget = readTestGadget('types/gadget/circuit/and.txt');
    const grid = gadgetToCellConfiguration(gadget, [1, 2, 3]);
    expect(grid.sizeX).toBe(1);
    expect(grid.sizeY).toBe(2);

    const c1 = grid.getCellXY(0, 0);
    expect(c1.cellType).toBe(CellType.PORT);
    expect(c1.getName()).toBe('AND');
    expect(c1.inputSize()).toBe(1);
    expect(c1.outputSize()).toBe(1);
    expect(c1.isInput(Direction.WEST)).toBe(true);
    expect(c1.isOutput(Direction.EAST)).toBe(true);
    expect(c1.getId()).toEqual([1, 2, 3]);

    const c2 = grid.getCellXY(0, 1);
    expect(c2.cellType).toBe(CellType.PORT);
    expect(c2.getName()).toBe('AND');
    expect(c2.inputSize()).toBe(1);
    expect(c2.outputSize()).toBe(0);
    expect(c2.isInput(Direction.WEST)).toBe(true);
    expect(c2.getId()).toEqual([1, 2, 3]);
  });
});
