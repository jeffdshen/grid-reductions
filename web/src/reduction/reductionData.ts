import { parseConfiguration } from '../parser/configurationParser';
import { parseGadget } from '../parser/gadgetParser';
import { DEFAULT_RESOURCES } from '../resources/defaultConfigs';
import { getNames, getRotations, getSymmetries } from '../transform/gadgetUtils';
import { GadgetSet } from '../transform/planar/gadgetSet';
import type { Configuration } from '../types/configuration/configuration';
import type { Gadget } from '../types/gadget';
import type { GadgetType, InputSpec, ReductionSpec } from './spec';

/** Reads a text file given a path relative to the reduction's base directory. */
export type TextReader = (path: string) => Promise<string> | string;

export interface ReductionData {
  /** Untyped gadgets, i.e. the gadgets that atomic configuration nodes are made of. */
  gadgets: Gadget[];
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
  const gadgets: Gadget[] = [];
  const typedGadgets = new Map<GadgetType, Gadget[]>();
  for (const g of spec.gadgets) {
    const { text, id } = await readInput(g.input, read);
    const gadget = parseGadget(text, id);
    const all =
      g.symmetries === 'all' ? getSymmetries(gadget) : g.symmetries === 'rotation' ? getRotations(gadget) : [gadget];
    if (g.type !== undefined) {
      if (!typedGadgets.has(g.type)) typedGadgets.set(g.type, []);
      (typedGadgets.get(g.type) as Gadget[]).push(...all);
    } else {
      gadgets.push(...all);
    }
  }
  const configs: Configuration[] = [];
  for (const c of spec.configs) {
    const { text, id } = await readInput(c, read);
    configs.push(parseConfiguration(text, id));
  }
  return { gadgets, typedGadgets, configs };
}

export function getAtomNames(data: ReductionData): Set<string> {
  return getNames(data.gadgets);
}

export function createGadgetSet(data: ReductionData): GadgetSet {
  const typed = (t: GadgetType) => data.typedGadgets.get(t) ?? [];
  const empty = typed('empty')[0];
  if (empty === undefined) throw new Error('No empty gadget provided');
  return new GadgetSet(typed('wire'), typed('turn'), typed('crossover'), empty, data.gadgets);
}
