import { Direction } from '../types/direction';
import { Gadget } from '../types/gadget';
import type { Location } from '../types/location';
import { Side } from '../types/side';
import { KeySet } from '../utils/keyed';
import { checkArgument } from '../utils/preconditions';
import { emptyDirectionMap, getBoundary } from './gridUtils';

/** Length of a wire gadget along its direction of flow. */
export function wireLength(g: Gadget): number {
  return g.getInput(0).direction.isY() ? g.sizeY : g.sizeX;
}

/** Width of a wire gadget perpendicular to its direction of flow. */
export function wireWidth(g: Gadget): number {
  return g.getInput(0).direction.isY() ? g.sizeX : g.sizeY;
}

/** Max distance from the wire's input port to either side of the gadget, perpendicular to flow. */
export function wireThickness(g: Gadget): number {
  const loc = g.getInput(0).location;
  if (g.getInput(0).direction.isY()) return Math.max(loc.x, g.sizeX - 1 - loc.x);
  return Math.max(loc.y, g.sizeY - 1 - loc.y);
}

export function wireDirection(g: Gadget): Direction {
  return g.getOutput(0).direction;
}

/** Maps cell strings when a gadget is transformed; cells without an entry are unchanged. */
export type CellMap = Readonly<Record<string, string>>;

function mapCell(map: CellMap | undefined, cell: string): string {
  return map !== undefined && Object.hasOwn(map, cell) ? map[cell] : cell;
}

/** Reflects g across its main diagonal, mapping each cell through cellMap. */
export function transpose(g: Gadget, cellMap?: CellMap): Gadget {
  const cells: string[][] = Array.from({ length: g.sizeY }, (_, x) =>
    Array.from({ length: g.sizeX }, (_, y) => mapCell(cellMap, g.getCellXY(y, x))),
  );
  const t = (s: Side) => new Side(s.y, s.x, s.direction.transpose());
  return new Gadget(g.name, cells, g.getInputs().map(t), g.getOutputs().map(t));
}

/** Rotates g a quarter turn clockwise, mapping each cell through cellMap. */
export function clockwise(g: Gadget, cellMap?: CellMap): Gadget {
  const sizeY = g.sizeY;
  const cells: string[][] = Array.from({ length: g.sizeY }, (_, x) =>
    Array.from({ length: g.sizeX }, (_, y) => mapCell(cellMap, g.getCellXY(y, sizeY - x - 1))),
  );
  const r = (s: Side) => new Side(sizeY - s.y - 1, s.x, s.direction.clockwise());
  return new Gadget(g.name, cells, g.getInputs().map(r), g.getOutputs().map(r));
}

/** How cell strings change under a quarter turn clockwise (rotate) or a transpose. Defaults to unchanged. */
export interface CellTransforms {
  rotate?: CellMap;
  transpose?: CellMap;
}

/** Which symmetries of a gadget to generate: none, the 4 rotations, or all 8 rotations and reflections. */
export type SymmetryMode = 'none' | 'rotation' | 'all';

/**
 * The symmetries of g, named rN (N degrees clockwise) or tN (transposed, then rotated N degrees
 * clockwise), in the order r0, r90, r180, r270[, t0, t90, t180, t270]. Not deduplicated.
 */
export function getNamedSymmetries(
  g: Gadget,
  mode: SymmetryMode = 'all',
  transforms: CellTransforms = {},
): [string, Gadget][] {
  const rotations = (prefix: string, start: Gadget): [string, Gadget][] => {
    const result: [string, Gadget][] = [[`${prefix}0`, start]];
    for (let k = 1; k < 4; k++) result.push([`${prefix}${90 * k}`, clockwise(result[k - 1][1], transforms.rotate)]);
    return result;
  };
  if (mode === 'none') return [['r0', g]];
  const result = rotations('r', g);
  if (mode === 'all') result.push(...rotations('t', transpose(g, transforms.transpose)));
  return result;
}

/** The 4 rotations of g, deduplicated by value, in order g, cw(g), cw^2(g), cw^3(g). */
export function getRotations(g: Gadget): Gadget[] {
  return [...new KeySet(getNamedSymmetries(g, 'rotation').map(([, r]) => r))];
}

/** Rotations of g followed by rotations of its transpose, deduplicated. */
export function getSymmetries(g: Gadget): Gadget[] {
  return [...new KeySet(getNamedSymmetries(g, 'all').map(([, r]) => r))];
}

export function getAllRotations(gadgets: Iterable<Gadget>): Gadget[] {
  const set = new KeySet<Gadget>();
  for (const g of gadgets) for (const r of getRotations(g)) set.add(r);
  return [...set];
}

export function getAllSymmetries(gadgets: Iterable<Gadget>): Gadget[] {
  const set = new KeySet<Gadget>();
  for (const g of gadgets) for (const r of getSymmetries(g)) set.add(r);
  return [...set];
}

export function getGadgetMap(gadgets: Iterable<Gadget>): Map<string, Gadget> {
  const map = new Map<string, Gadget>();
  for (const g of gadgets) {
    checkArgument(!map.has(g.name), () => `Duplicate gadget name ${g.name}`);
    map.set(g.name, g);
  }
  return map;
}

export function directionSetKey(dirs: Iterable<Direction>): string {
  return [...dirs]
    .map((d) => d.ordinal)
    .sort()
    .join(',');
}

export function directionListKey(dirs: readonly Direction[]): string {
  return dirs.map((d) => d.ordinal).join(',');
}

/** Crossovers keyed by the (unordered) set of their two input directions. */
export function getCrossoverMap(gadgets: Iterable<Gadget>): Map<string, Gadget> {
  const map = new Map<string, Gadget>();
  for (const g of gadgets) {
    checkArgument(g.getInputSize() === 2, 'Crossover input size must be 2');
    checkArgument(g.getOutputSize() === 2, 'Crossover output size must be 2');
    const i0 = g.getInput(0).direction;
    const i1 = g.getInput(1).direction;
    checkArgument(i0.opposite() === g.getOutput(0).direction, 'Crossover input and output must have opposite directions');
    checkArgument(i1.opposite() === g.getOutput(1).direction, 'Crossover input and output must have opposite directions');
    checkArgument(i0.perpendicular(i1), 'Crossover inputs must have perpendicular directions');
    const key = directionSetKey([i0, i1]);
    checkArgument(!map.has(key), () => `Duplicate crossover for inputs ${i0}, ${i1}`);
    map.set(key, g);
  }
  return map;
}

/** Wires grouped by output direction, preserving order. */
export function getWireMap(gadgets: Iterable<Gadget>): Map<Direction, Gadget[]> {
  const map = emptyDirectionMap<Gadget[]>(() => []);
  for (const g of gadgets) {
    checkArgument(g.getInputSize() === 1, 'Wire input size must be 1');
    checkArgument(g.getOutputSize() === 1, 'Wire output size must be 1');
    checkArgument(
      g.getInput(0).direction.opposite() === g.getOutput(0).direction,
      'Wire input and output must have opposite directions',
    );
    (map.get(g.getOutput(0).direction) as Gadget[]).push(g);
  }
  return map;
}

/** Turns keyed by [input direction, output direction]. */
export function getTurnMap(gadgets: Iterable<Gadget>): Map<string, Gadget> {
  const map = new Map<string, Gadget>();
  for (const g of gadgets) {
    checkArgument(g.getInputSize() === 1, 'Turn input size must be 1');
    checkArgument(g.getOutputSize() === 1, 'Turn output size must be 1');
    const i = g.getInput(0).direction;
    const o = g.getOutput(0).direction;
    checkArgument(i.perpendicular(o), 'Turn input and output must have perpendicular directions');
    const key = directionListKey([i, o]);
    checkArgument(!map.has(key), () => `Duplicate turn for ${i} -> ${o}`);
    map.set(key, g);
  }
  return map;
}

export function getNames(gadgets: Iterable<Gadget>): Set<string> {
  const set = new Set<string>();
  for (const g of gadgets) set.add(g.name);
  return set;
}

/** Gadget port sides on the boundary of [start, end], grouped by direction, in clockwise order. */
export function getGadgetPorts(g: Gadget, start: Side, end: Location): Map<Direction, Side[]> {
  const sides = emptyDirectionMap<Side[]>(() => []);
  for (const s of getBoundary(start, end)) {
    if (g.isInput(s) || g.isOutput(s)) (sides.get(s.direction) as Side[]).push(s);
  }
  return sides;
}

