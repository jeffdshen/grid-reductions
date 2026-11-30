import type { Direction } from '../../types/direction';
import type { Gadget } from '../../types/gadget';
import { checkArgument } from '../../utils/preconditions';
import { getCrossoverMap, getGadgetMap, getTurnMap, getWireMap } from '../gadgetUtils';
import { FrobeniusWirer } from '../wiring/frobeniusWirer';
import type { Shifter } from '../wiring/shifter';
import { TurnShifter } from '../wiring/turnShifter';
import type { Wirer } from '../wiring/wirer';

/** The gadgets available to a reduction, indexed for lookup. */
export class GadgetSet {
  readonly wires: Map<Direction, Gadget[]>;
  readonly turns: Map<string, Gadget>;
  readonly crossovers: Map<string, Gadget>;
  readonly gadgets: Map<string, Gadget>;
  readonly wirer: Wirer;
  readonly shifter: Shifter;

  constructor(
    wires: readonly Gadget[],
    turns: readonly Gadget[],
    crossovers: readonly Gadget[],
    readonly empty: Gadget,
    gadgets: readonly Gadget[],
  ) {
    checkArgument(empty.sizeX === 1 || empty.sizeY === 1, 'Non-1x1 empty gadgets are not supported yet');
    this.wires = getWireMap(wires);
    this.gadgets = getGadgetMap(gadgets);
    this.turns = getTurnMap(turns);
    this.crossovers = getCrossoverMap(crossovers);
    this.wirer = new FrobeniusWirer(wires);
    this.shifter = new TurnShifter(turns, this.wirer);
  }

  getGadget(name: string): Gadget {
    const g = this.gadgets.get(name);
    if (g === undefined) throw new Error(`No gadget named ${name}`);
    return g;
  }
}
