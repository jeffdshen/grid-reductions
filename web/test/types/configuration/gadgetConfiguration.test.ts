import { gridEquals } from '../../../src/transform/gridUtils';
import { GadgetConfiguration } from '../../../src/types/configuration/gadgetConfiguration';
import { Direction } from '../../../src/types/direction';
import { Location } from '../../../src/types/location';
import { Side } from '../../../src/types/side';
import { readTestGadget } from '../../helpers/resources';

/** Offset placing `other` so its gadget toId's input port meets output port outPort of gadget fromId in `config`. */
function inputPortOffset(
  config: GadgetConfiguration,
  fromId: number,
  outPort: number,
  other: GadgetConfiguration,
  toId: number,
  inPort: number,
): Location {
  return config.getOutputSide(fromId, outPort).opposite().location.subtract(other.getInputSide(toId, inPort).location);
}

/** Offset placing `other` so its gadget toId's output port meets input port inPort of gadget fromId in `config`. */
function outputPortOffset(
  config: GadgetConfiguration,
  fromId: number,
  inPort: number,
  other: GadgetConfiguration,
  toId: number,
  outPort: number,
): Location {
  return config.getInputSide(fromId, inPort).opposite().location.subtract(other.getOutputSide(toId, outPort).location);
}

describe('GadgetConfiguration', () => {
  it('connects gadgets and configurations', () => {
    const dir = 'types/gadget/circuit/';
    const and = readTestGadget(`${dir}and.txt`);
    const wire = readTestGadget(`${dir}wire_2.txt`);
    const wire2 = readTestGadget(`${dir}wire_3.txt`);
    const empty = readTestGadget(`${dir}empty.txt`);
    const variable = readTestGadget(`${dir}variable.txt`);
    const longAnd = readTestGadget('types/configuration/and.txt');
    const twoAnds = readTestGadget('types/configuration/2ands.txt');
    const emptyCell = empty.getCellXY(0, 0);

    const g = new GadgetConfiguration();
    const start = new Side(0, 1, Direction.WEST).opposite();

    expect(g.canConnectInputPort(start, wire, 0)).toBe(true);
    const g0 = g.connectInputPort(start, wire, 0);

    expect(g.canConnectInputPort(g.getOutputSide(g0, 0), wire2, 0)).toBe(true);
    const g1 = g.connectInputPortTo(g0, 0, wire2, 0);

    expect(g.canConnectInputPort(g.getOutputSide(g1, 0), and, 0)).toBe(true);
    const g2 = g.connectInputPortTo(g1, 0, and, 0);

    expect(g.canConnectOutputPort(g.getInputSide(g2, 1), wire, 0)).toBe(true);
    const g3 = g.connectOutputPort(g.getInputSide(g2, 1), wire, 0);

    expect(g.canConnectOutputPort(g.getInputSide(g3, 0), wire2, 0)).toBe(true);
    const g4 = g.connectOutputPort(g.getInputSide(g3, 0), wire2, 0);

    expect(g.canConnectInputPort(g.getOutputSide(g2, 0), wire, 0)).toBe(true);
    const g5 = g.connectInputPortTo(g2, 0, wire, 0);

    const end = new Side(12, 3, Direction.EAST).opposite();
    expect(g.canConnectOutputPort(end, wire2, 0)).toBe(true);
    const g6 = g.connectOutputPort(end, wire2, 0);

    expect(g.canConnectOutputPort(g.getInputSide(g4, 0), wire, 0)).toBe(true);
    expect(g.canConnectInputPort(g.getOutputSide(g4, 0), wire, 0)).toBe(false);
    expect(g.canConnectInputPort(g.getOutputSide(g6, 0), wire, 0)).toBe(true);
    expect(g.canConnectInputPort(g.getOutputSide(g5, 0), wire2, 0)).toBe(false);

    expect(gridEquals(g.toGrid(emptyCell), longAnd)).toBe(true);

    const v = new GadgetConfiguration();
    const v0 = v.connect(new Location(0, 0), variable);

    const config = new GadgetConfiguration();
    expect(config.canConnectConfig(new Location(0, 0), g)).toBe(true);
    const ids = config.connectConfig(new Location(0, 0), g);
    const id6 = ids.get(g6) as number;
    const offset = inputPortOffset(config, id6, 0, g, g0, 0);
    expect(config.canConnectConfig(offset, g)).toBe(true);
    const ids2 = config.connectConfig(offset, g);
    const id4 = ids2.get(g4) as number;
    const offset2 = outputPortOffset(config, id4, 0, v, v0, 0);
    expect(config.canConnectConfig(offset2, v)).toBe(true);
    config.connectConfig(offset2, v);

    expect(gridEquals(config.toGrid(emptyCell), twoAnds)).toBe(true);
  });
});
