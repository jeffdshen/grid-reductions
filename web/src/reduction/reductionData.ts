import { parseConfiguration } from '../parser/configurationParser';
import { parseGadget } from '../parser/gadgetParser';
import { DEFAULT_RESOURCES } from '../resources/defaultConfigs';
import { getNamedSymmetries } from '../transform/gadgetUtils';
import { expandGadget, type GadgetVariant, VariantCollector } from '../transform/gadgetVariants';
import { GadgetSet } from '../transform/planar/gadgetSet';
import type { Configuration } from '../types/configuration/configuration';
import type { Gadget } from '../types/gadget';
import { KeySet } from '../utils/keyed';
import type { GadgetType, InputSpec, ReductionSpec } from './spec';

/** Reads a text file given a path relative to the reduction's base directory. */
export type TextReader = (path: string) => Promise<string> | string;

export interface ReductionData {
  /** Variants of the untyped gadgets, i.e. the gadgets that atomic configuration nodes are made of. */
  gadgets: GadgetVariant[];
  typedGadgets: Map<GadgetType, Gadget[]>;
  configs: Configuration[];
}

export async function readInput(input: InputSpec, read: TextReader): Promise<{ text: string; id: string }> {
  if ('file' in input) return { text: await read(input.file), id: input.file };
  if ('string' in input) return { text: input.string, id: 'string' };
  const text = DEFAULT_RESOURCES[input.default];
  if (text === undefined) throw new Error(`Unknown default resource: ${input.default}`);
  return { text, id: `/default/${input.default}` };
}

export async function loadReductionData(spec: ReductionSpec, read: TextReader): Promise<ReductionData> {
  const gadgets = new VariantCollector();
  const typedGadgets = new Map<GadgetType, Gadget[]>();
  const transforms = spec.cellTransforms;
  for (const g of spec.gadgets) {
    const { text, id } = await readInput(g.input, read);
    const gadget = parseGadget(text, id);
    const symmetries = g.symmetries ?? 'none';
    if (g.type !== undefined) {
      // typed gadgets are looked up by their port directions, so their variants need no names
      const seen = new KeySet<Gadget>(getNamedSymmetries(gadget, symmetries, transforms).map(([, r]) => r));
      if (!typedGadgets.has(g.type)) typedGadgets.set(g.type, []);
      (typedGadgets.get(g.type) as Gadget[]).push(...seen);
    } else {
      gadgets.addAll(expandGadget(gadget, { variant: g.variant, symmetries, cellTransforms: transforms }));
    }
  }
  const configs: Configuration[] = [];
  for (const c of spec.configs) {
    const { text, id } = await readInput(c, read);
    configs.push(parseConfiguration(text, id));
  }
  return { gadgets: gadgets.variants(), typedGadgets, configs };
}

export function getAtomNames(data: ReductionData): Set<string> {
  return new Set(data.gadgets.map((v) => v.gadget.name));
}

export function createGadgetSet(data: ReductionData): GadgetSet {
  const typed = (t: GadgetType) => data.typedGadgets.get(t) ?? [];
  const empty = typed('empty')[0];
  if (empty === undefined) throw new Error('No empty gadget provided');
  return new GadgetSet(typed('wire'), typed('turn'), typed('crossover'), empty, data.gadgets);
}
