import type { CellConfiguration } from '../types/configuration/cellConfiguration';
import { Direction } from '../types/direction';
import type { Grid } from '../types/grid';
import { Location } from '../types/location';
import type { Side } from '../types/side';
import { IllegalArgumentError } from '../utils/preconditions';

export function getSize<E>(g: Grid<E>, dir: Direction): number {
  return dir.isX() ? g.sizeX : g.sizeY;
}

/** Number of cells from loc to the edge of the grid in direction dir, not counting loc itself. */
export function countCellsInDir<E>(g: Grid<E>, loc: Location, dir: Direction): number {
  const locX = dir.isX() ? loc.x : loc.y;
  const gX = dir.isPositive() ? (dir.isX() ? g.sizeX - 1 : g.sizeY - 1) : 0;
  return Math.abs(gX - locX);
}

export function sliceX<E>(g: Grid<E>, x: number): E[] {
  const list: E[] = [];
  for (let y = 0; y < g.sizeY; y++) list.push(g.getCellXY(x, y));
  return list;
}

export function sliceY<E>(g: Grid<E>, y: number): E[] {
  const list: E[] = [];
  for (let x = 0; x < g.sizeX; x++) list.push(g.getCellXY(x, y));
  return list;
}

/** The bottom-right corner (sizeX - 1, sizeY - 1). */
export function getFarCorner<E>(g: Grid<E>): Location {
  return new Location(g.sizeX - 1, g.sizeY - 1);
}

/** The corner whose neighbours in directions d1 and d2 are both outside the grid. */
export function getCorner<E>(g: Grid<E>, d1: Direction, d2: Direction): Location {
  const corners = [
    new Location(0, 0),
    new Location(0, g.sizeY - 1),
    new Location(g.sizeX - 1, g.sizeY - 1),
    new Location(g.sizeX - 1, 0),
  ];
  for (const loc of corners) {
    if (!g.isValid(loc.add(d1)) && !g.isValid(loc.add(d2))) return loc;
  }
  throw new IllegalArgumentError();
}

/** The sides on the boundary of the rectangle [start, opp], clockwise starting from start. */
export function getBoundary(start: Side, opp: Location): Side[] {
  const list: Side[] = [];
  let d = start.direction.clockwise();
  let current = start;
  for (; opp.subtract(current.location).dot(d) >= 0; current = current.add(d)) list.push(current);
  current = current.subtract(d).clockwise();
  d = d.clockwise();
  for (; opp.subtract(current.location).dot(d) >= 0; current = current.add(d)) list.push(current);
  current = current.subtract(d).clockwise();
  d = d.clockwise();
  for (; start.location.subtract(current.location).dot(d) >= 0; current = current.add(d)) list.push(current);
  current = current.subtract(d).clockwise();
  d = d.clockwise();
  for (; start.location.subtract(current.location).dot(d) >= 0; current = current.add(d)) list.push(current);
  return list;
}

export function emptyDirectionMap<V>(f: () => V): Map<Direction, V> {
  return new Map(Direction.values().map((d) => [d, f()]));
}

export function getBoundaryAsMap(start: Side, opp: Location): Map<Direction, Side[]> {
  const sides = emptyDirectionMap<Side[]>(() => []);
  for (const s of getBoundary(start, opp)) (sides.get(s.direction) as Side[]).push(s);
  return sides;
}

/** Boundary sides of the rectangle that are cell ports, grouped by direction, in clockwise order. */
export function getPorts(config: CellConfiguration, start: Side, end: Location): Map<Direction, Side[]> {
  const ports = emptyDirectionMap<Side[]>(() => []);
  for (const s of getBoundary(start, end)) {
    const cell = config.getCell(s.location);
    if (cell.isInput(s.direction) || cell.isOutput(s.direction)) (ports.get(s.direction) as Side[]).push(s);
  }
  return ports;
}

export function gridEquals<E>(a: Grid<E>, b: Grid<E>): boolean {
  if (a.sizeX !== b.sizeX || a.sizeY !== b.sizeY) return false;
  for (let i = 0; i < a.sizeX; i++) {
    for (let j = 0; j < a.sizeY; j++) {
      if (a.getCellXY(i, j) !== b.getCellXY(i, j)) return false;
    }
  }
  return true;
}
