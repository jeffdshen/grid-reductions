import { type Cell, CellType, CrossoverCell, TurnCell, WireCell } from '../../types/configuration/cells';
import type { CellConfiguration } from '../../types/configuration/cellConfiguration';
import { Direction } from '../../types/direction';
import { Side } from '../../types/side';
import { JavaPriorityQueue } from '../../utils/javaPriorityQueue';
import { IllegalArgumentError } from '../../utils/preconditions';
import type { CostFunction } from './costFunction';

function sharedPairs(create: (a: Direction, b: Direction) => Cell) {
  const cells: Cell[] = [];
  return (a: Direction, b: Direction) => cells[a.ordinal * 4 + b.ordinal] ??= create(a, b);
}

const turn = sharedPairs((input, output) => new TurnCell(input, output));
const crossover = sharedPairs((a, b) => new CrossoverCell(a, b));

/**
 * Shortest wire paths from a port side through the cell grid. Graph nodes are cell sides; a path can
 * go straight or turn through empty cells, and cross existing wires straight through.
 * If isInput, the path is built backwards (from an input port to the output it connects to).
 */
export class DijkstrasPather {
  private readonly sizeY: number;
  private readonly dist: Float64Array;
  private readonly prev: Int32Array;
  private readonly seen: Uint8Array;
  private readonly startKey: number;

  constructor(
    private readonly grid: CellConfiguration,
    private readonly start: Side,
    private readonly cost: CostFunction,
    private readonly isInput: boolean,
    /** Stop when this target is settled; other paths may not be available. */
    target?: Side,
  ) {
    this.sizeY = grid.sizeY;
    const n = grid.sizeX * grid.sizeY * 4;
    this.dist = new Float64Array(n).fill(Infinity);
    this.prev = new Int32Array(n).fill(-1);
    this.seen = new Uint8Array(n);
    if (!grid.isValid(start.location)) throw new IllegalArgumentError(`Start ${start} is outside the grid`);
    this.startKey = this.key(start);
    const end = target?.opposite();
    this.run(end && grid.isValid(end.location) ? this.key(end) : -1);
  }

  private key(s: Side): number {
    return (s.x * this.sizeY + s.y) * 4 + s.direction.ordinal;
  }

  private keyXY(x: number, y: number, d: Direction): number {
    return (x * this.sizeY + y) * 4 + d.ordinal;
  }

  private side(key: number): Side {
    const d = Direction.values()[key & 3];
    const cell = key >> 2;
    return new Side(Math.floor(cell / this.sizeY), cell % this.sizeY, d);
  }

  private run(targetKey: number): void {
    // local, so an early exit doesn't keep the unfinished queue alive with the pather
    const queue = new JavaPriorityQueue();
    this.dist[this.startKey] = 0;
    queue.add(this.startKey, 0);
    while (!queue.isEmpty()) {
      const du = queue.peekPriority();
      const u = queue.poll() as number;
      if (this.seen[u]) continue;
      this.seen[u] = 1;
      if (u === targetKey) return;
      this.relaxNeighbors(queue, u, du);
    }
  }

  private relax(queue: JavaPriorityQueue, u: number, du: number, v: number, w: number): void {
    if (this.seen[v]) return;
    const alt = du + w;
    if (alt < this.dist[v]) {
      this.dist[v] = alt;
      this.prev[v] = u;
      queue.add(v, alt);
    }
  }

  /** Relaxes the neighbors of the side u: moving through the cell on the other side of u. */
  private relaxNeighbors(queue: JavaPriorityQueue, u: number, du: number): void {
    const forward = Direction.values()[u & 3];
    const d = forward.opposite();
    const cell = u >> 2;
    const x = Math.floor(cell / this.sizeY) + forward.x;
    const y = cell % this.sizeY + forward.y;
    if (!this.grid.isValidXY(x, y)) return;
    const c = this.grid.getCellXY(x, y);
    const isInput = this.isInput;
    if (c.cellType === CellType.WIRE) {
      const next = crossover(c.getOutputDirection(0), isInput ? forward : d);
      this.relax(queue, u, du, this.keyXY(x, y, forward), this.cost.getCost(next, x, y));
    } else if (c.cellType === CellType.EMPTY) {
      this.relax(queue, u, du, this.keyXY(x, y, forward), this.cost.getCost(WireCell.getWire(isInput ? forward : d), x, y));
      const cw = d.clockwise();
      this.relax(queue, u, du, this.keyXY(x, y, cw), this.cost.getCost(isInput ? turn(cw, d) : turn(d, cw), x, y));
      const acw = d.anticlockwise();
      this.relax(queue, u, du, this.keyXY(x, y, acw), this.cost.getCost(isInput ? turn(acw, d) : turn(d, acw), x, y));
    }
  }

  isPathable(s: Side): boolean {
    return this.grid.isValid(s.location) && this.seen[this.key(s)] === 1;
  }

  /** Whether there is a path ending at side `end` (i.e. entering the cell through end). */
  canReach(end: Side): boolean {
    return this.isPathable(end.opposite());
  }

  distanceTo(end: Side): number {
    if (!this.canReach(end)) throw new IllegalArgumentError(`Illegal input, no path from ${this.start} to ${end}`);
    return this.dist[this.key(end.opposite())];
  }

  /** Path as a list of sides: start, then pairs of (entry, exit) sides of each traversed cell, then end. */
  getPath(end: Side): Side[] {
    if (!this.canReach(end)) throw new IllegalArgumentError(`Illegal input, no path from ${this.start} to ${end}`);
    const path: Side[] = [end];
    let cur = this.key(end.opposite());
    while (cur !== this.startKey) {
      path.push(this.side(cur));
      cur = this.prev[cur];
      path.push(this.side(cur).opposite());
    }
    path.push(this.side(cur));
    return path.reverse();
  }
}
