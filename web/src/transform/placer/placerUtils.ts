import { Direction } from '../../types/direction';
import { Side } from '../../types/side';
import { checkArgument, checkState } from '../../utils/preconditions';
import { atLeast, type Constraint } from '../lp/constraint';

/** Names of the x and y LP variables for a location-like object. */
export class LocationID {
  readonly x: string;
  readonly y: string;

  constructor(s: string, ...objects: unknown[]) {
    this.x = `${s}x:${objects.join('-')}`;
    this.y = `${s}y:${objects.join('-')}`;
  }
}

export function roundAndCheck(d: number | undefined): number {
  checkState(d !== undefined, 'Missing LP variable');
  const num = Math.round(d as number);
  checkState(num < 5000 && num >= 0, 'Offset out of bounds');
  return num;
}

/** Compares the two sides along the direction, then by side direction. */
export function compareTo(a: Side, b: Side, d: Direction): number {
  if (a.dot(d) !== b.dot(d)) return a.dot(d) - b.dot(d);
  return a.direction.dot(d) - b.direction.dot(d);
}

export function getSide(side: Side): LocationID {
  return new LocationID('side', side.x, side.y, side.direction.ordinal);
}

export function getSlice(slice: number): LocationID {
  return new LocationID('slice', slice);
}

/** The slice variable of the grid line that the side lies on. */
export function getSliceOfSide(side: Side): string {
  const s = side.direction.isPositive() ? side.opposite() : side;
  return s.direction.isY() ? getSlice(s.y).y : getSlice(s.x).x;
}

export function getGadget(x: number, y: number): LocationID {
  return new LocationID('gadget', x, y);
}

/** The sides are separated by at least length along the axis of d. */
export function sidesLengthAtLeast(s1: Side, s2: Side, d: Direction, length: number): Constraint {
  const dir = d.isPositive() ? d : d.opposite();
  const compare = compareTo(s1, s2, dir);
  checkArgument(compare !== 0, "Can't constrain equivalent sides in this direction");
  const a = compare < 0 ? s1 : s2; // smaller
  const b = compare < 0 ? s2 : s1; // larger
  return dir.isX() ? atLeast(getSide(b).x, 0, getSide(a).x, length) : atLeast(getSide(b).y, 0, getSide(a).y, length);
}

/** The distance from a to b in direction d (sign matters) is at least length. */
export function idsLengthAtLeast(a: LocationID, b: LocationID, d: Direction, length: number): Constraint {
  if (d.isPositive()) return d.isY() ? atLeast(b.y, 0, a.y, length) : atLeast(b.x, 0, a.x, length);
  return d.isY() ? atLeast(a.y, 0, b.y, length) : atLeast(a.x, 0, b.x, length);
}

/** The direction to start walking the boundary of a large node so that the walk is clockwise from the top-left. */
export function getBoundaryStartDir(): Direction {
  const a = Direction.getDirection(0, -1);
  const b = Direction.getDirection(-1, 0);
  return a.clockwise() === b ? b : a;
}
