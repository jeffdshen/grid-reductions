import { wireDirection, wireLength } from '../../../src/transform/gadgetUtils';
import { FrobeniusWirer } from '../../../src/transform/wiring/frobeniusWirer';
import { TurnShifter } from '../../../src/transform/wiring/turnShifter';
import { Direction } from '../../../src/types/direction';
import type { Gadget } from '../../../src/types/gadget';
import { Side } from '../../../src/types/side';
import { readTestGadgetDir } from '../../helpers/resources';

const { NORTH, SOUTH, EAST, WEST } = Direction;

const turns = readTestGadgetDir('transform/wiring/gadgets/turns');
const allWires = readTestGadgetDir('transform/wiring/gadgets/wires');

function makeShifter(wires: Gadget[] = allWires): TurnShifter {
  return new TurnShifter(turns, new FrobeniusWirer(wires));
}

const keys = (sides: Iterable<Side>) => [...sides].map((s) => s.key()).sort();

describe('TurnShifter', () => {
  it('shifts 2 input wires east', () => {
    const shifter = makeShifter();
    const isInput = [true, true];
    expect(shifter.minSeparation(EAST, true, isInput)).toEqual([1]);
    expect(shifter.minSeparation(EAST, false, [false, false])).toEqual([1]);

    const thickness = shifter.minThickness(EAST, isInput);
    const length = shifter.minLength(EAST, isInput, thickness);
    const inputs = [new Side(0, thickness, WEST), new Side(0, thickness + 2, WEST)];
    const outputs = [new Side(length - 1, thickness, EAST), new Side(length - 1, thickness + 2, EAST)];

    const shift = shifter.shift(inputs, outputs, isInput, thickness);
    expect(keys(shift.getInputs())).toEqual(keys(inputs));
    expect(keys(shift.getOutputs())).toEqual(keys(outputs));
    const grid = shift.toGrid('.');
    expect(grid.sizeY).toBe(thickness + 2 + 1 + 1);
    expect(grid.sizeX).toBe(length);
  });

  it('shifts mixed wires east', () => {
    const shifter = makeShifter();
    const isInput = [true, false];
    expect(shifter.minSeparation(EAST, true, isInput)).toEqual([2]);
    expect(shifter.minSeparation(EAST, false, [false, true])).toEqual([2]);

    const thickness = shifter.minThickness(EAST, isInput);
    const length = shifter.minLength(EAST, isInput, thickness);
    const start = [new Side(0, thickness, WEST), new Side(0, thickness + 3, WEST)];
    const end = [new Side(length - 1, thickness, EAST), new Side(length - 1, thickness + 3, EAST)];

    const shift = shifter.shift(start, end, isInput, thickness);
    expect(keys(shift.getInputs())).toEqual(keys([start[0], end[1]]));
    expect(keys(shift.getOutputs())).toEqual(keys([start[1], end[0]]));
    const grid = shift.toGrid('.');
    expect(grid.sizeY).toBe(thickness + 3 + 1 + 1);
    expect(grid.sizeX).toBe(length);
  });

  it('shifts mixed wires east with an offset', () => {
    const shifter = makeShifter();
    const isInput = [true, false];
    expect(shifter.minSeparation(EAST, true, isInput)).toEqual([2]);
    expect(shifter.minSeparation(EAST, false, [false, true])).toEqual([2]);

    const thickness = shifter.minThickness(EAST, isInput);
    const length = shifter.minLength(EAST, isInput, thickness);
    const start = [new Side(0, thickness, WEST), new Side(0, thickness + 3, WEST)];
    const end = [new Side(length - 1, thickness + 1, EAST), new Side(length - 1, thickness + 5, EAST)];

    const shift = shifter.shift(start, end, isInput, thickness);
    expect(keys(shift.getInputs())).toEqual(keys([start[0], end[1]]));
    expect(keys(shift.getOutputs())).toEqual(keys([start[1], end[0]]));
    const grid = shift.toGrid('.');
    expect(grid.sizeY).toBe(thickness + 5 + 1 + 1);
    expect(grid.sizeX).toBe(length);
  });

  it('shifts 2 mixed wires south with an offset', () => {
    const shifter = makeShifter();
    const isInput = [true, false];
    expect(shifter.minSeparation(SOUTH, true, isInput)).toEqual([2]);
    expect(shifter.minSeparation(SOUTH, false, [false, true])).toEqual([2]);

    const thickness = shifter.minThickness(SOUTH, isInput);
    const length = shifter.minLength(SOUTH, isInput, thickness);
    const start = [new Side(4, 0, NORTH), new Side(1, 0, NORTH)];
    const end = [new Side(6, length - 1, SOUTH), new Side(2, length - 1, SOUTH)];

    const shift = shifter.shift(start, end, isInput, thickness);
    expect(keys(shift.getInputs())).toEqual(keys([start[0], end[1]]));
    expect(keys(shift.getOutputs())).toEqual(keys([start[1], end[0]]));
    const grid = shift.toGrid('.');
    expect(grid.sizeX).toBe(thickness + 6 + 1);
    expect(grid.sizeY).toBe(length);
  });

  it.each([
    ['all wires', allWires, 9],
    // only east has wires that are long
    ['long east wires', allWires.filter((g) => wireDirection(g) !== EAST || wireLength(g) >= 5), 10],
  ])('shifts 3 mixed wires south with an offset using %s', (_name, wires, extent) => {
    const shifter = makeShifter(wires);
    const isInput = [true, false, true];
    expect(shifter.minSeparation(SOUTH, true, isInput)).toEqual([2, 2]);
    expect(shifter.minSeparation(SOUTH, false, [false, true, false])).toEqual([2, 2]);

    const thickness = shifter.minThickness(SOUTH, isInput);
    const length = shifter.minLength(SOUTH, isInput, thickness);
    const start = [new Side(10, 0, NORTH), new Side(4, 0, NORTH), new Side(1, 0, NORTH)];
    const end = [new Side(9, length - 1, SOUTH), new Side(6, length - 1, SOUTH), new Side(2, length - 1, SOUTH)];

    const shift = shifter.shift(start, end, isInput, thickness);
    expect(keys(shift.getInputs())).toEqual(keys([start[0], end[1], start[2]]));
    expect(keys(shift.getOutputs())).toEqual(keys([end[0], start[1], end[2]]));
    const grid = shift.toGrid('.');
    expect(grid.sizeX).toBe(thickness + extent + 1);
    expect(grid.sizeY).toBe(length);
  });
});
