import type { Gadget } from '../types/gadget';
import { checkArgument } from '../utils/preconditions';
import { type CellTransforms, getNamedSymmetries, type SymmetryMode } from './gadgetUtils';

/**
 * One concrete gadget implementing a label (the gadget name used by configurations). A label may have
 * several variants, e.g. rotations or hand-drawn alternatives; downstream code only sees variant keys.
 */
export interface GadgetVariant {
  /** Unique within the label, e.g. "r0", "t90" or "compact/r180". */
  readonly key: string;
  readonly gadget: Gadget;
  /** Other keys that produced an identical gadget (e.g. "r180" for a symmetric gadget). */
  readonly aliases: readonly string[];
}

export interface VariantOptions {
  /** Name distinguishing hand-drawn alternatives of the same label; prefixes the symmetry name. */
  variant?: string;
  symmetries?: SymmetryMode;
  cellTransforms?: CellTransforms;
}

const VARIANT_NAME = /^[A-Za-z_][\w-]*$/;

/** Named (but not yet deduplicated) variants of a gadget, keyed like "r90" or "<variant>/r90". */
export function expandGadget(g: Gadget, options: VariantOptions = {}): [string, Gadget][] {
  const { variant } = options;
  checkArgument(
    variant === undefined || VARIANT_NAME.test(variant),
    () => `Invalid variant name "${variant}" (use letters, digits, _ or -, not starting with a digit)`,
  );
  const prefix = variant === undefined ? '' : `${variant}/`;
  return getNamedSymmetries(g, options.symmetries ?? 'none', options.cellTransforms).map(([k, r]) => [prefix + k, r]);
}

/**
 * Groups named gadgets by label. Identical gadgets of a label are merged into the first one, keeping
 * the other keys as aliases; a key used twice for different gadgets is an error.
 */
export class VariantCollector {
  private readonly labels = new Map<string, { key: string; gadget: Gadget; aliases: string[] }[]>();
  private readonly keys = new Map<string, Set<string>>();

  add(key: string, g: Gadget): void {
    let variants = this.labels.get(g.name);
    let keys = this.keys.get(g.name);
    if (variants === undefined || keys === undefined) {
      variants = [];
      keys = new Set();
      this.labels.set(g.name, variants);
      this.keys.set(g.name, keys);
    }
    checkArgument(
      !keys.has(key),
      () => `Duplicate variant ${g.name} ${key}; give alternative gadgets distinct "variant" names`,
    );
    keys.add(key);
    const same = variants.find((v) => v.gadget.key() === g.key());
    if (same !== undefined) same.aliases.push(key);
    else variants.push({ key, gadget: g, aliases: [] });
  }

  addAll(entries: Iterable<[string, Gadget]>): void {
    for (const [key, g] of entries) this.add(key, g);
  }

  variants(): GadgetVariant[] {
    return [...this.labels.values()].flat();
  }
}

/** Wraps plain gadgets as single variants ("r0"); duplicate names are an error. */
export function toVariants(gadgets: Iterable<Gadget | GadgetVariant>): GadgetVariant[] {
  const collector = new VariantCollector();
  for (const g of gadgets) {
    if ('gadget' in g) {
      collector.add(g.key, g.gadget);
      for (const a of g.aliases) collector.add(a, g.gadget);
    } else {
      collector.add('r0', g);
    }
  }
  return collector.variants();
}
