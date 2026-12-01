import { GadgetConfiguration } from '../../types/configuration/gadgetConfiguration';
import { Direction } from '../../types/direction';
import type { Gadget } from '../../types/gadget';
import type { Side } from '../../types/side';
import { gcd } from '../../utils/math';
import { wireDirection, wireLength, wireThickness } from '../gadgetUtils';
import { FrobeniusSolver } from './frobeniusSolver';
import type { Wirer } from './wirer';

/** First index whose element is greater than num, or the list size. */
function search(list: readonly number[], num: number): number {
  const i = list.findIndex((v) => v > num);
  return i === -1 ? list.length : i;
}

/** Wirer for a single direction. "Width" here means thickness. */
class FrobeniusWirerHelper {
  constructor(
    private readonly wires: Map<number, Gadget>,
    private readonly byWidth: readonly Gadget[],
    private readonly widths: readonly number[],
    readonly minWidth: number,
    private readonly solvers: Map<number, FrobeniusSolver>,
  ) {}

  private getSolver(width: number): FrobeniusSolver {
    const solver = this.solvers.get(search(this.widths, width));
    if (solver === undefined) throw new Error(`No wires available with thickness at most ${width}`);
    return solver;
  }

  usedWires(width: number): readonly Gadget[] {
    this.getSolver(width);
    return this.byWidth.slice(0, search(this.widths, width));
  }

  wire(input: Side, length: number, width: number): GadgetConfiguration {
    const solver = this.getSolver(width);
    const coeff = solver.getCoefficients(length);
    if (coeff === null) throw new Error(`Cannot build a wire of length ${length} with thickness ${width}`);
    const config = new GadgetConfiguration();
    let lastId: number | null = null;
    coeff.forEach((count, i) => {
      const wire = this.wires.get(solver.getWireLength(i)) as Gadget;
      for (let j = 0; j < count; j++) {
        lastId =
          lastId !== null ? config.connectInputPortTo(lastId, 0, wire, 0) : config.connectInputPort(input.opposite(), wire, 0);
      }
    });
    return config;
  }

  minLength(width: number): number {
    return this.getSolver(width).getSolvableCutoff();
  }

  static create(allWires: readonly Gadget[]): FrobeniusWirerHelper | null {
    // for each length (in first-seen order), the first wire of minimum thickness
    const wires = new Map<number, Gadget>();
    for (const g of allWires) {
      const len = wireLength(g);
      const cur = wires.get(len);
      if (cur === undefined || wireThickness(g) < wireThickness(cur)) wires.set(len, g);
    }
    const byWidth = [...wires.values()]
      .map((g, i) => ({ g, i }))
      .sort((a, b) => wireThickness(a.g) - wireThickness(b.g) || a.i - b.i)
      .map((e) => e.g);
    const minWidth = FrobeniusWirerHelper.computeMinWidth(byWidth);
    if (minWidth < 0) return null;
    const widths = byWidth.map(wireThickness);
    const lengths = byWidth.map(wireLength);
    const solvers = new Map<number, FrobeniusSolver>();
    for (let i = search(widths, minWidth); i <= byWidth.length; i++) {
      solvers.set(i, new FrobeniusSolver(lengths.slice(0, i)));
      while (i + 1 < widths.length && widths[i + 1] === widths[i]) i++;
    }
    return new FrobeniusWirerHelper(wires, byWidth, widths, minWidth, solvers);
  }

  /** The thickness at which the running gcd of wire lengths (sorted by thickness) reaches 1, or -1. */
  private static computeMinWidth(byWidth: readonly Gadget[]): number {
    if (byWidth.length === 1) return -1;
    let g = wireLength(byWidth[0]);
    for (const gadget of byWidth) {
      g = gcd(g, wireLength(gadget));
      if (g === 1) return wireThickness(gadget);
    }
    return -1;
  }
}

/** Builds wires of exact lengths by combining wire gadgets of relatively prime lengths. */
export class FrobeniusWirer implements Wirer {
  private readonly wirers = new Map<Direction, FrobeniusWirerHelper>();

  constructor(wires: Iterable<Gadget>) {
    const byDir = new Map<Direction, Gadget[]>();
    for (const g of wires) {
      const d = wireDirection(g);
      if (!byDir.has(d)) byDir.set(d, []);
      (byDir.get(d) as Gadget[]).push(g);
    }
    for (const d of Direction.values()) {
      const list = byDir.get(d);
      if (list === undefined) continue;
      const helper = FrobeniusWirerHelper.create(list);
      if (helper !== null) this.wirers.set(d, helper);
    }
  }

  private helper(dir: Direction): FrobeniusWirerHelper {
    const h = this.wirers.get(dir);
    if (h === undefined) throw new Error(`Cannot build wires in direction ${dir}`);
    return h;
  }

  wire(input: Side, length: number, thickness: number): GadgetConfiguration {
    return this.helper(input.direction.opposite()).wire(input, length, thickness);
  }

  canWire(dir: Direction): boolean {
    return this.wirers.has(dir);
  }

  minThickness(dir: Direction): number {
    return this.helper(dir).minWidth;
  }

  minLength(dir: Direction, thickness: number): number {
    return this.helper(dir).minLength(thickness);
  }

  /** The wire gadgets this wirer can emit in `dir` at `thickness`. */
  usedWires(dir: Direction, thickness: number): readonly Gadget[] {
    return this.helper(dir).usedWires(thickness);
  }
}
