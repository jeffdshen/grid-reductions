import type { Direction } from './direction';

export class Location {
  constructor(
    readonly x: number,
    readonly y: number,
  ) {}

  add(x: number, y: number): Location;
  add(loc: Location): Location;
  add(d: Direction, multiple?: number): Location;
  add(a: number | Location | Direction, b?: number): Location {
    if (typeof a === 'number') return new Location(this.x + a, this.y + (b as number));
    if (a instanceof Location) return new Location(this.x + a.x, this.y + a.y);
    const m = b ?? 1;
    return new Location(this.x + a.x * m, this.y + a.y * m);
  }

  subtract(x: number, y: number): Location;
  subtract(loc: Location): Location;
  subtract(d: Direction, multiple?: number): Location;
  subtract(a: number | Location | Direction, b?: number): Location {
    if (typeof a === 'number') return new Location(this.x - a, this.y - (b as number));
    if (a instanceof Location) return new Location(this.x - a.x, this.y - a.y);
    const m = b ?? 1;
    return new Location(this.x - a.x * m, this.y - a.y * m);
  }

  dot(d: Direction): number {
    return this.x * d.x + this.y * d.y;
  }

  equals(o: unknown): boolean {
    return o instanceof Location && o.x === this.x && o.y === this.y;
  }

  key(): string {
    return `${this.x},${this.y}`;
  }

  toString(): string {
    return `Location[x=${this.x},y=${this.y}]`;
  }
}
