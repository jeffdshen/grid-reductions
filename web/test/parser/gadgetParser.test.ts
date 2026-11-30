import { Direction } from '../../src/types/direction';
import { Side } from '../../src/types/side';
import { readTestGadget } from '../helpers/resources';

describe('parseGadget', () => {
  it('parses ports and cells', () => {
    const gadget = readTestGadget('parser/and.txt');

    expect(gadget.getInputSize()).toBe(2);
    expect(gadget.getOutputSize()).toBe(1);
    expect(gadget.getInput(0)).toEqual(new Side(0, 0, Direction.WEST));
    expect(gadget.getInput(1)).toEqual(new Side(0, 2, Direction.WEST));
    expect(gadget.getOutput(0)).toEqual(new Side(2, 1, Direction.EAST));
    expect(gadget.getCellXY(0, 0)).toBe('1');
    expect(gadget.getCellXY(1, 0)).toBe('1');
    expect(gadget.getCellXY(2, 0)).toBe('0');
    expect(gadget.getCellXY(0, 1)).toBe('0');
    expect(gadget.getCellXY(1, 1)).toBe('2');
    expect(gadget.getCellXY(2, 1)).toBe('1');
    expect(gadget.getCellXY(0, 2)).toBe('1');
    expect(gadget.getCellXY(1, 2)).toBe('1');
    expect(gadget.getCellXY(2, 2)).toBe('0');
  });
});
