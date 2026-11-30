import { checkArgument } from '../utils/preconditions';

export class Direction {
  static readonly NORTH = new Direction('NORTH', 0, 0, -1);
  static readonly SOUTH = new Direction('SOUTH', 1, 0, 1);
  static readonly EAST = new Direction('EAST', 2, 1, 0);
  static readonly WEST = new Direction('WEST', 3, -1, 0);

  private static readonly VALUES: readonly Direction[] = [
    Direction.NORTH,
    Direction.SOUTH,
    Direction.EAST,
    Direction.WEST,
  ];

  private constructor(
    readonly name: string,
    readonly ordinal: number,
    readonly x: number,
    readonly y: number,
  ) {}

  /** Same order as the Java enum: NORTH, SOUTH, EAST, WEST. Iteration order matters in several algorithms. */
  static values(): readonly Direction[] {
    return Direction.VALUES;
  }

  static valueOf(name: string): Direction {
    const d = Direction.VALUES.find((v) => v.name === name);
    checkArgument(d !== undefined, () => `No direction ${name}`);
    return d;
  }

  static getClosestDirection(x: number, y: number): Direction {
    if (x >= y) {
      return x >= -y ? Direction.EAST : Direction.NORTH;
    }
    return x >= -y ? Direction.SOUTH : Direction.WEST;
  }

  static getScalarDirection(x: number, y: number): Direction {
    checkArgument(x === 0 || y === 0, () => `(${x}, ${y}) is not a scalar of a direction`);
    return Direction.getClosestDirection(x, y);
  }

  static getDirection(x: number, y: number): Direction {
    checkArgument(x * x + y * y === 1, () => `(${x}, ${y}) is not a direction`);
    return Direction.getClosestDirection(x, y);
  }

  transpose(): Direction {
    return TRANSPOSE[this.ordinal];
  }

  opposite(): Direction {
    return OPPOSITE[this.ordinal];
  }

  clockwise(): Direction {
    return CLOCKWISE[this.ordinal];
  }

  anticlockwise(): Direction {
    return ANTICLOCKWISE[this.ordinal];
  }

  perpendicular(d: Direction): boolean {
    return this.x * d.x + this.y * d.y === 0;
  }

  parallel(d: Direction): boolean {
    return !this.perpendicular(d);
  }

  isX(): boolean {
    return this.x !== 0;
  }

  isY(): boolean {
    return this.y !== 0;
  }

  isPositive(): boolean {
    return this.x > 0 || this.y > 0;
  }

  isNegative(): boolean {
    return this.x < 0 || this.y < 0;
  }

  dot(d: Direction): number {
    return this.x * d.x + this.y * d.y;
  }

  key(): string {
    return this.name;
  }

  toString(): string {
    return this.name;
  }
}

const { NORTH, SOUTH, EAST, WEST } = Direction;
// indexed by ordinal (N, S, E, W)
const OPPOSITE = [SOUTH, NORTH, WEST, EAST];
const CLOCKWISE = [EAST, WEST, SOUTH, NORTH];
const ANTICLOCKWISE = [WEST, EAST, NORTH, SOUTH];
const TRANSPOSE = [WEST, EAST, SOUTH, NORTH];
