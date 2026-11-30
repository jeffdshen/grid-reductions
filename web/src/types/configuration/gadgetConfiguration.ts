import { KeySet } from '../../utils/keyed';
import type { Gadget } from '../gadget';
import { type Grid, MutableGrid } from '../grid';
import { Location } from '../location';
import type { Side } from '../side';

const OFFSET = 1 << 21;
const SCALE = 1 << 22;

function packLocation(x: number, y: number): number {
  return (x + OFFSET) * SCALE + (y + OFFSET);
}

/**
 * A set of gadgets placed at offsets. Tracks occupied cells and dangling inputs/outputs so that
 * gadgets can only be connected where ports match up.
 */
export class GadgetConfiguration {
  private readonly occupied = new Map<number, number>();
  private readonly offsets = new Map<number, Location>();
  private readonly gadgets = new Map<number, Gadget>();
  private readonly inputs = new KeySet<Side>();
  private readonly outputs = new KeySet<Side>();
  private maxId = 0;

  private isOccupied(loc: Location): boolean {
    return this.occupied.has(packLocation(loc.x, loc.y));
  }

  connectConfig(offset: Location, configuration: GadgetConfiguration): Map<number, number> {
    const ids = new Map<number, number>();
    for (const [i, gadget] of configuration.gadgets) {
      const loc = configuration.offsets.get(i) as Location;
      ids.set(i, this.connect(loc.add(offset), gadget));
    }
    return ids;
  }

  canConnectConfig(offset: Location, configuration: GadgetConfiguration): boolean {
    for (const [i, gadget] of configuration.gadgets) {
      const loc = configuration.offsets.get(i) as Location;
      if (!this.canConnect(loc.add(offset), gadget)) return false;
    }
    return true;
  }

  connectOutputPort(input: Side, newGadget: Gadget, outputPort: number): number {
    return this.connect(GadgetConfiguration.calcOutputOffset(input, newGadget, outputPort), newGadget);
  }

  connectInputPort(output: Side, newGadget: Gadget, inputPort: number): number {
    return this.connect(GadgetConfiguration.calcInputOffset(output, newGadget, inputPort), newGadget);
  }

  /** Connects input port inputPort of newGadget to output port outputPort of an already placed gadget. */
  connectInputPortTo(fromGadgetId: number, outputPort: number, newGadget: Gadget, inputPort: number): number {
    return this.connectInputPort(this.getOutputSide(fromGadgetId, outputPort), newGadget, inputPort);
  }

  canConnectOutputPort(input: Side, newGadget: Gadget, outputPort: number): boolean {
    return this.canConnect(GadgetConfiguration.calcOutputOffset(input, newGadget, outputPort), newGadget);
  }

  canConnectInputPort(output: Side, newGadget: Gadget, inputPort: number): boolean {
    return this.canConnect(GadgetConfiguration.calcInputOffset(output, newGadget, inputPort), newGadget);
  }

  connect(offset: Location, gadget: Gadget): number {
    const id = this.maxId++;
    for (let i = 0; i < gadget.sizeX; i++) {
      for (let j = 0; j < gadget.sizeY; j++) {
        this.occupied.set(packLocation(offset.x + i, offset.y + j), id);
      }
    }
    for (const side of gadget.getInputs()) {
      const input = side.add(offset);
      const output = input.opposite();
      if (this.outputs.has(output)) this.outputs.delete(output);
      else this.inputs.add(input);
    }
    for (const side of gadget.getOutputs()) {
      const output = side.add(offset);
      const input = output.opposite();
      if (this.inputs.has(input)) this.inputs.delete(input);
      else this.outputs.add(output);
    }
    this.gadgets.set(id, gadget);
    this.offsets.set(id, offset);
    return id;
  }

  canConnect(offset: Location, gadget: Gadget): boolean {
    for (let i = 0; i < gadget.sizeX; i++) {
      for (let j = 0; j < gadget.sizeY; j++) {
        if (this.occupied.has(packLocation(offset.x + i, offset.y + j))) return false;
      }
    }
    for (const side of gadget.getInputs()) {
      const output = side.add(offset).opposite();
      if (!this.outputs.has(output) && this.isOccupied(output.location)) return false;
    }
    for (const side of gadget.getOutputs()) {
      const input = side.add(offset).opposite();
      if (!this.inputs.has(input) && this.isOccupied(input.location)) return false;
    }
    return true;
  }

  getOutputSide(id: number, port: number): Side {
    return (this.gadgets.get(id) as Gadget).getOutput(port).add(this.offsets.get(id) as Location);
  }

  getInputSide(id: number, port: number): Side {
    return (this.gadgets.get(id) as Gadget).getInput(port).add(this.offsets.get(id) as Location);
  }

  /** Dangling (unconnected) input sides. */
  getInputs(): Iterable<Side> {
    return this.inputs;
  }

  /** Dangling (unconnected) output sides. */
  getOutputs(): Iterable<Side> {
    return this.outputs;
  }

  /** All placed gadgets with their offsets, in placement order. */
  *getPlacements(): Generator<{ id: number; gadget: Gadget; offset: Location }> {
    for (const [id, gadget] of this.gadgets) {
      yield { id, gadget, offset: this.offsets.get(id) as Location };
    }
  }

  getGadgetCount(): number {
    return this.gadgets.size;
  }

  toGrid(empty: string | Gadget): Grid<string> {
    const emptyCell = typeof empty === 'string' ? empty : empty.getCellXY(0, 0);
    let maxX = 0;
    let maxY = 0;
    for (const [id, gadget] of this.gadgets) {
      const offset = this.offsets.get(id) as Location;
      maxX = Math.max(maxX, offset.x + gadget.sizeX - 1);
      maxY = Math.max(maxY, offset.y + gadget.sizeY - 1);
    }
    const grid = new MutableGrid<string>(emptyCell, maxX + 1, maxY + 1);
    for (const [id, gadget] of this.gadgets) {
      grid.putGrid(gadget, this.offsets.get(id) as Location);
    }
    return grid;
  }

  private static calcInputOffset(output: Side, newGadget: Gadget, inputPort: number): Location {
    const input = newGadget.getInput(inputPort);
    return output.opposite().subtract(input.location).location;
  }

  private static calcOutputOffset(input: Side, newGadget: Gadget, outputPort: number): Location {
    const output = newGadget.getOutput(outputPort);
    return input.opposite().subtract(output.location).location;
  }
}
