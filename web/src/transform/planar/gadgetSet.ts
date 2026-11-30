import type { Direction } from '../../types/direction';
import type { Gadget } from '../../types/gadget';
import { checkArgument } from '../../utils/preconditions';
import { getCrossoverMap, getTurnMap, getWireMap } from '../gadgetUtils';
import { type GadgetVariant, toVariants } from '../gadgetVariants';
import { FrobeniusWirer } from '../wiring/frobeniusWirer';
import type { Shifter } from '../wiring/shifter';
import { TurnShifter } from '../wiring/turnShifter';
import type { Wirer } from '../wiring/wirer';

/** The gadgets available to a reduction, indexed for lookup. */
export class GadgetSet {
  readonly wires: Map<Direction, Gadget[]>;
  readonly turns: Map<string, Gadget>;
  readonly crossovers: Map<string, Gadget>;
  /** Variants of each node gadget label, in priority order (the first is the default). */
  readonly variants: Map<string, readonly GadgetVariant[]>;
  private readonly byKey = new Map<string, Map<string, GadgetVariant>>();
  readonly wirer: Wirer;
  readonly shifter: Shifter;

  constructor(
    wires: readonly Gadget[],
    turns: readonly Gadget[],
    crossovers: readonly Gadget[],
    readonly empty: Gadget,
    gadgets: Iterable<Gadget | GadgetVariant>,
  ) {
    checkArgument(empty.sizeX === 1 || empty.sizeY === 1, 'Non-1x1 empty gadgets are not supported yet');
    this.wires = getWireMap(wires);
    this.variants = new Map();
    for (const v of toVariants(gadgets)) {
      const name = v.gadget.name;
      if (!this.variants.has(name)) {
        this.variants.set(name, []);
        this.byKey.set(name, new Map());
      }
      const first = (this.variants.get(name) as GadgetVariant[])[0];
      checkArgument(
        first === undefined ||
          (first.gadget.getInputSize() === v.gadget.getInputSize() &&
            first.gadget.getOutputSize() === v.gadget.getOutputSize()),
        () => `Variants ${first?.key} and ${v.key} of gadget ${name} have different numbers of ports`,
      );
      (this.variants.get(name) as GadgetVariant[]).push(v);
      const keys = this.byKey.get(name) as Map<string, GadgetVariant>;
      for (const k of [v.key, ...v.aliases]) keys.set(k, v);
    }
    this.turns = getTurnMap(turns);
    this.crossovers = getCrossoverMap(crossovers);
    this.wirer = new FrobeniusWirer(wires);
    this.shifter = new TurnShifter(turns, this.wirer);
  }

  /** The distinct variants of a node gadget label; the first is the default. */
  getVariants(name: string): readonly GadgetVariant[] {
    const v = this.variants.get(name);
    if (v === undefined) throw new Error(`No gadget named ${name}`);
    return v;
  }

  /** Looks up a variant by key or alias; an undefined key means the default (first) variant. */
  getVariant(name: string, key?: string): GadgetVariant {
    const variants = this.getVariants(name);
    if (key === undefined) return variants[0];
    const v = this.byKey.get(name)?.get(key);
    if (v === undefined) {
      throw new Error(`No variant ${key} of gadget ${name} (available: ${variants.map((x) => x.key).join(', ')})`);
    }
    return v;
  }

  getGadget(name: string, variant?: string): Gadget {
    return this.getVariant(name, variant).gadget;
  }
}
