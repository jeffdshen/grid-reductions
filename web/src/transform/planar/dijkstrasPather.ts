import { CellType } from '../../types/configuration/cells';
import type { CellConfiguration } from '../../types/configuration/cellConfiguration';
import { Direction } from '../../types/direction';
import { Side } from '../../types/side';
import { IllegalArgumentError } from '../../utils/preconditions';
import { type CostFunction, crossoverCellIndex, routingCell, turnCellIndex, wireCellIndex } from './costFunction';

// indexed by direction ordinal
const DIRS = Direction.values();
const DX = Int8Array.from(DIRS, (d) => d.x);
const DY = Int8Array.from(DIRS, (d) => d.y);
const OPP = Int8Array.from(DIRS, (d) => d.opposite().ordinal);
const CW = Int8Array.from(DIRS, (d) => d.clockwise().ordinal);
const ACW = Int8Array.from(DIRS, (d) => d.anticlockwise().ordinal);

const EMPTY = 0;
const WIRE = 1;
const BLOCKED = 2;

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
    /** If given, the search stops once a path to this side is final (other sides may be unreachable). */
    target?: Side,
  ) {
    this.sizeY = grid.sizeY;
    const n = grid.sizeX * grid.sizeY * 4;
    this.dist = new Float64Array(n).fill(Infinity);
    this.prev = new Int32Array(n).fill(-1);
    this.seen = new Uint8Array(n);
    if (!grid.isValid(start.location)) throw new IllegalArgumentError(`Start ${start} is outside the grid`);
    this.startKey = this.key(start);
    const targetOpp = target?.opposite();
    this.run(targetOpp !== undefined && grid.isValid(targetOpp.location) ? this.key(targetOpp) : -1);
  }

  private key(s: Side): number {
    return (s.x * this.sizeY + s.y) * 4 + s.direction.ordinal;
  }

  private side(key: number): Side {
    const cell = key >> 2;
    return new Side(Math.floor(cell / this.sizeY), cell % this.sizeY, DIRS[key & 3]);
  }

  /**
   * Dijkstra with a binary heap that sifts exactly like java.util.PriorityQueue (comparing distances
   * only), so ties are broken as in the original implementation.
   */
  private run(targetKey: number): void {
    const grid = this.grid;
    const sx = grid.sizeX;
    const sy = this.sizeY;
    // cell kind and, for wires, the output direction ordinal
    const kind = new Uint8Array(sx * sy);
    const wireOut = new Uint8Array(sx * sy);
    for (let i = 0; i < sx; i++) {
      for (let j = 0; j < sy; j++) {
        const c = grid.getCellXY(i, j);
        const k = i * sy + j;
        if (c.cellType === CellType.EMPTY) kind[k] = EMPTY;
        else if (c.cellType === CellType.WIRE) {
          kind[k] = WIRE;
          wireOut[k] = c.getOutputDirection(0).ordinal;
        } else kind[k] = BLOCKED;
      }
    }
    const { dist, prev, seen, cost, isInput } = this;
    // each visited side pushes at most 3 entries
    const cap = 3 * dist.length + 1;
    const heapDist = new Float64Array(cap);
    const heapV = new Int32Array(cap);
    let size = 0;

    const push = (v: number, d: number) => {
      let k = size++;
      while (k > 0) {
        const parent = (k - 1) >>> 1;
        const pd = heapDist[parent];
        if (d >= pd) break;
        heapDist[k] = pd;
        heapV[k] = heapV[parent];
        k = parent;
      }
      heapDist[k] = d;
      heapV[k] = v;
    };
    const relax = (u: number, du: number, v: number, w: number) => {
      if (seen[v]) return;
      const alt = du + w;
      if (alt < dist[v]) {
        dist[v] = alt;
        prev[v] = u;
        push(v, alt);
      }
    };

    dist[this.startKey] = 0;
    push(this.startKey, 0);
    while (size > 0) {
      const u = heapV[0];
      const du = heapDist[0];
      // poll: move the last element to the root and sift it down
      size--;
      if (size > 0) {
        const xd = heapDist[size];
        const xv = heapV[size];
        let k = 0;
        const half = size >>> 1;
        while (k < half) {
          let child = 2 * k + 1;
          let cd = heapDist[child];
          const right = child + 1;
          if (right < size && cd > heapDist[right]) cd = heapDist[(child = right)];
          if (xd <= cd) break;
          heapDist[k] = cd;
          heapV[k] = heapV[child];
          k = child;
        }
        heapDist[k] = xd;
        heapV[k] = xv;
      }
      if (seen[u]) continue;
      seen[u] = 1;
      if (u === targetKey) return;

      // neighbors of side u: moving through the cell on the other side of u
      const sdir = u & 3;
      const cell = u >> 2;
      const x = Math.floor(cell / sy) + DX[sdir];
      const y = (cell % sy) + DY[sdir];
      if (x < 0 || y < 0 || x >= sx || y >= sy) continue;
      const ck = x * sy + y;
      const base = ck * 4;
      const kd = kind[ck];
      const d = OPP[sdir];
      if (kd === WIRE) {
        const index = crossoverCellIndex(wireOut[ck], isInput ? sdir : d);
        relax(u, du, base + sdir, cost.getCost(routingCell(index), x, y));
      } else if (kd === EMPTY) {
        relax(u, du, base + sdir, cost.getCost(routingCell(wireCellIndex(isInput ? sdir : d)), x, y));
        const cw = CW[d];
        relax(u, du, base + cw, cost.getCost(routingCell(isInput ? turnCellIndex(cw, d) : turnCellIndex(d, cw)), x, y));
        const acw = ACW[d];
        relax(u, du, base + acw, cost.getCost(routingCell(isInput ? turnCellIndex(acw, d) : turnCellIndex(d, acw)), x, y));
      }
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
