import type { Direction } from './direction';
import { Location } from './location';

export class Side {
  readonly location: Location;
  readonly direction: Direction;

  constructor(loc: Location, d: Direction);
  constructor(x: number, y: number, d: Direction);
  constructor(a: Location | number, b: Direction | number, c?: Direction) {
    if (a instanceof Location) {
      this.location = a;
      this.direction = b as Direction;
    } else {
      this.location = new Location(a, b as number);
      this.direction = c as Direction;
    }
  }

  get x(): number {
    return this.location.x;
  }

  get y(): number {
    return this.location.y;
  }

  opposite(): Side {
    return new Side(this.location.add(this.direction), this.direction.opposite());
  }

  add(x: number, y: number): Side;
  add(loc: Location): Side;
  add(d: Direction, multiple?: number): Side;
  add(a: number | Location | Direction, b?: number): Side {
    return new Side(this.location.add(a as never, b as never), this.direction);
  }

  subtract(x: number, y: number): Side;
  subtract(loc: Location): Side;
  subtract(d: Direction, multiple?: number): Side;
  subtract(a: number | Location | Direction, b?: number): Side {
    return new Side(this.location.subtract(a as never, b as never), this.direction);
  }

  clockwise(): Side {
    return new Side(this.location, this.direction.clockwise());
  }

  anticlockwise(): Side {
    return new Side(this.location, this.direction.anticlockwise());
  }

  dot(d: Direction): number {
    return this.location.dot(d);
  }

  equals(o: unknown): boolean {
    return o instanceof Side && this.location.equals(o.location) && this.direction === o.direction;
  }

  key(): string {
    return `${this.location.x},${this.location.y},${this.direction.ordinal}`;
  }

  toString(): string {
    return `Side[loc=${this.location},d=${this.direction}]`;
  }
}
