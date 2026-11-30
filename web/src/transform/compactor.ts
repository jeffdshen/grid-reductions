import { GadgetConfiguration } from '../types/configuration/gadgetConfiguration';
import { Direction } from '../types/direction';
import type { Gadget } from '../types/gadget';
import { Location } from '../types/location';
import { Side } from '../types/side';
import { checkState } from '../utils/preconditions';
import { wireThickness } from './gadgetUtils';
import type { GadgetPlacement } from './lpGadgetPlacer';
import type { GadgetSet } from './planar/gadgetSet';

/** A gadget that keeps its shape: a node, turn or crossover (anything but a wire piece). */
interface Rigid {
  id: number;
  gadget: Gadget;
  pos: [number, number];
}

/**
 * A straight connection from an output port of rigid gadget `from` to an input port of rigid gadget
 * `to`. Positions are relative to the gadgets' offsets: `out` is the output port cell of `from` and
 * `in` the input port cell of `to`; the cells strictly between them hold wire pieces (none if
 * adjacent), flowing in direction `dir`.
 */
interface Run {
  from: number;
  out: Location;
  to: number;
  in: Location;
  dir: Direction;
  /** Whether the ports are adjacent (no wire between them); they stay adjacent. */
  adjacent: boolean;
}

/** An axis-aligned box of cells whose lower and upper bounds along each axis are offsets from rigid gadgets. */
interface Box {
  // per axis (0 = x, 1 = y): [low var, low offset, high var, high offset], bounds inclusive
  bounds: [[number, number, number, number], [number, number, number, number]];
}

/**
 * Compacts a placement: alternately slides gadgets left and up as far as possible (exactly, as longest
 * paths of difference constraints), keeping the order of every pair of objects that overlap along the
 * other axis and re-building wires to their new lengths. Unlike the slice-based alignment, gadgets in
 * different rows (columns) of the cell layout can slide past each other, so the result is never larger
 * and often smaller.
 */
export class GadgetCompactor {
  private readonly wireGadgets = new Set<Gadget>();
  /** Per flow direction ordinal: thickness used for wires, minimum length, and band [below, above] the port line. */
  private readonly wireSpec: ({ thick: number; minLength: number; band: [number, number] } | undefined)[] = [];

  constructor(
    private readonly gadgets: GadgetSet,
    private readonly maxPasses = 16,
  ) {
    for (const [, list] of gadgets.wires) for (const g of list) this.wireGadgets.add(g);
    for (const d of Direction.values()) {
      if (!gadgets.wirer.canWire(d)) continue;
      // same thickness as the alignment, so that every wire it placed can be rebuilt
      const thick = gadgets.wirer.minThickness(d) * 2;
      const minLength = gadgets.wirer.minLength(d, thick);
      let lo = 0;
      let hi = 0;
      for (const g of gadgets.wires.get(d) ?? []) {
        if (wireThickness(g) > thick) continue;
        const input = g.getInput(0).location;
        const perp = d.isX() ? input.y : input.x;
        const size = d.isX() ? g.sizeY : g.sizeX;
        lo = Math.max(lo, perp);
        hi = Math.max(hi, size - 1 - perp);
      }
      this.wireSpec[d.ordinal] = { thick, minLength, band: [lo, hi] };
    }
  }

  compact(placement: GadgetPlacement): GadgetPlacement {
    const { rigids, runs } = this.decompose(placement.config);
    // positions never increase, so neither does the size
    for (let pass = 0; pass < this.maxPasses; pass++) {
      const movedX = this.compactAxis(rigids, runs, 0);
      const movedY = this.compactAxis(rigids, runs, 1);
      if (!movedX && !movedY) break;
    }
    const [w, h] = this.extent(rigids, runs);
    if (w * h >= placement.width * placement.height) return placement;
    return this.rebuild(placement, rigids, runs);
  }

  /** Splits the placement into rigid gadgets and the wire runs between their ports. */
  private decompose(config: GadgetConfiguration): { rigids: Rigid[]; runs: Run[] } {
    const occupant = new Map<string, number>();
    const all = new Map<number, { gadget: Gadget; offset: Location }>();
    for (const { id, gadget, offset } of config.getPlacements()) {
      all.set(id, { gadget, offset });
      for (let i = 0; i < gadget.sizeX; i++) {
        for (let j = 0; j < gadget.sizeY; j++) occupant.set(`${offset.x + i},${offset.y + j}`, id);
      }
    }
    const rigids: Rigid[] = [];
    const index = new Map<number, number>();
    for (const [id, { gadget, offset }] of all) {
      if (this.wireGadgets.has(gadget)) continue;
      index.set(id, rigids.length);
      rigids.push({ id, gadget, pos: [offset.x, offset.y] });
    }
    const runs: Run[] = [];
    for (const r of rigids) {
      for (const out of r.gadget.getOutputs()) {
        // follow wire pieces from the output port until the next rigid gadget
        let side = out.add(r.pos[0], r.pos[1]);
        for (let steps = 0; ; steps++) {
          checkState(steps <= all.size, 'Wire loop in placement');
          const next = side.opposite();
          const id = occupant.get(`${next.x},${next.y}`);
          checkState(id !== undefined, () => `Dangling output at ${side}`);
          const { gadget, offset } = all.get(id) as { gadget: Gadget; offset: Location };
          const input = gadget.getInputs().find((s) => s.add(offset).equals(next));
          checkState(input !== undefined, () => `Output at ${side} does not meet an input`);
          if (this.wireGadgets.has(gadget)) {
            side = gadget.getOutput(0).add(offset);
            checkState(side.direction === out.direction, 'Wire changes direction');
            continue;
          }
          const to = index.get(id) as number;
          const adjacent = side.equals(out.add(r.pos[0], r.pos[1]));
          runs.push({ from: index.get(r.id) as number, out: out.location, to, in: input.location, dir: out.direction, adjacent });
          break;
        }
      }
    }
    return { rigids, runs };
  }

  /** Boxes occupied by rigid gadgets and by the wires of runs (as offsets from rigid gadgets). */
  private boxes(rigids: readonly Rigid[], runs: readonly Run[]): Box[] {
    const boxes: Box[] = rigids.map((r, i) => ({
      bounds: [
        [i, 0, i, r.gadget.sizeX - 1],
        [i, 0, i, r.gadget.sizeY - 1],
      ],
    }));
    for (const run of runs) {
      if (run.adjacent) continue;
      const spec = this.wireSpec[run.dir.ordinal];
      if (spec === undefined) throw new Error(`Cannot wire in direction ${run.dir}`);
      const a = run.dir.isX() ? 0 : 1; // axis of flow
      const p = 1 - a;
      const outOff = [run.out.x, run.out.y];
      const inOff = [run.in.x, run.in.y];
      const bounds: Box['bounds'] = [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ];
      // along the flow, the cells strictly between the ports
      if (run.dir.isPositive()) bounds[a] = [run.from, outOff[a] + 1, run.to, inOff[a] - 1];
      else bounds[a] = [run.to, inOff[a] + 1, run.from, outOff[a] - 1];
      // across the flow, the wire band around the port line
      bounds[p] = [run.from, outOff[p] - spec.band[0], run.from, outOff[p] + spec.band[1]];
      boxes.push({ bounds });
    }
    return boxes;
  }

  /** Least positions along axis (0 = x, 1 = y) keeping all overlapping pairs in order. */
  private compactAxis(rigids: Rigid[], runs: readonly Run[], axis: number): boolean {
    const n = rigids.length;
    const other = 1 - axis;
    // edges: pos[to] >= pos[from] + w
    const from: number[] = [];
    const to: number[] = [];
    const weight: number[] = [];
    const atLeast = (t: number, f: number, w: number) => {
      if (t === f) {
        checkState(w <= 0, 'Infeasible compaction constraint');
        return;
      }
      from.push(f);
      to.push(t);
      weight.push(w);
    };
    for (const run of runs) {
      const a = run.dir.isX() ? 0 : 1;
      const outOff = [run.out.x, run.out.y];
      const inOff = [run.in.x, run.in.y];
      if (a !== axis) {
        // the port line is shared: pos[to] + in = pos[from] + out
        atLeast(run.to, run.from, outOff[axis] - inOff[axis]);
        atLeast(run.from, run.to, inOff[axis] - outOff[axis]);
        continue;
      }
      const spec = this.wireSpec[run.dir.ordinal] as { minLength: number };
      if (run.adjacent) {
        // directly connected ports stay adjacent
        const s = run.dir.isPositive() ? 1 : -1;
        atLeast(run.to, run.from, outOff[axis] + s - inOff[axis]);
        atLeast(run.from, run.to, inOff[axis] - s - outOff[axis]);
      } else if (run.dir.isPositive()) {
        // in - out - 1 >= minLength
        atLeast(run.to, run.from, outOff[axis] + 1 + spec.minLength - inOff[axis]);
      } else {
        atLeast(run.from, run.to, inOff[axis] + 1 + spec.minLength - outOff[axis]);
      }
    }
    const boxes = this.boxes(rigids, runs);
    const span = (b: Box, ax: number): [number, number] => {
      const [lv, lo, hv, ho] = b.bounds[ax];
      return [rigids[lv].pos[ax] + lo, rigids[hv].pos[ax] + ho];
    };
    const spans = boxes.map((b) => [span(b, 0), span(b, 1)]);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const [ilo, ihi] = spans[i][other];
        const [jlo, jhi] = spans[j][other];
        if (ihi < jlo || jhi < ilo) continue;
        const [iLo, iHi] = spans[i][axis];
        const [jLo, jHi] = spans[j][axis];
        let left: Box;
        let right: Box;
        if (iHi < jLo) [left, right] = [boxes[i], boxes[j]];
        else if (jHi < iLo) [left, right] = [boxes[j], boxes[i]];
        else {
          checkState(false, () => `Overlapping objects ${i} and ${j} in placement`);
          continue;
        }
        // right.low >= left.high + 1
        const [, , hv, ho] = left.bounds[axis];
        const [lv, lo] = right.bounds[axis];
        atLeast(lv, hv, ho + 1 - lo);
      }
    }
    // longest paths from a virtual source at 0 (SPFA); the current positions are feasible
    const adj: number[][] = Array.from({ length: n }, () => []);
    for (let e = 0; e < from.length; e++) adj[from[e]].push(e);
    const pos = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      // lower bound: every gadget and wire stays at a non-negative position
      pos[i] = 0;
    }
    for (const b of boxes) {
      const [lv, lo] = b.bounds[axis];
      pos[lv] = Math.max(pos[lv], -lo);
    }
    const inQueue = new Uint8Array(n).fill(1);
    let queue = Array.from({ length: n }, (_, i) => i);
    let rounds = 0;
    while (queue.length > 0) {
      checkState(++rounds <= n + 2, 'Compaction constraints are infeasible');
      const next: number[] = [];
      for (const u of queue) {
        inQueue[u] = 0;
        for (const e of adj[u]) {
          const alt = pos[u] + weight[e];
          const v = to[e];
          if (alt > pos[v]) {
            pos[v] = alt;
            if (!inQueue[v]) {
              inQueue[v] = 1;
              next.push(v);
            }
          }
        }
      }
      queue = next;
    }
    let moved = false;
    for (let i = 0; i < n; i++) {
      checkState(pos[i] <= rigids[i].pos[axis], 'Compaction moved a gadget forwards');
      if (pos[i] !== rigids[i].pos[axis]) moved = true;
      rigids[i].pos[axis] = pos[i];
    }
    return moved;
  }

  /** Width and height of the bounding box of all gadgets and wires. */
  private extent(rigids: readonly Rigid[], runs: readonly Run[]): [number, number] {
    let w = 0;
    let h = 0;
    for (const b of this.boxes(rigids, runs)) {
      const [, , xv, xo] = b.bounds[0];
      const [, , yv, yo] = b.bounds[1];
      w = Math.max(w, rigids[xv].pos[0] + xo + 1);
      h = Math.max(h, rigids[yv].pos[1] + yo + 1);
    }
    return [w, h];
  }

  private rebuild(placement: GadgetPlacement, rigids: readonly Rigid[], runs: readonly Run[]): GadgetPlacement {
    const config = new GadgetConfiguration();
    const ids = new Map<number, number>();
    for (const r of rigids) {
      const offset = new Location(r.pos[0], r.pos[1]);
      checkState(config.canConnect(offset, r.gadget), () => `Could not place ${r.gadget.name} at ${offset}`);
      ids.set(r.id, config.connect(offset, r.gadget));
    }
    const origin = new Location(0, 0);
    for (const run of runs) {
      const a = rigids[run.from];
      const b = rigids[run.to];
      const out = new Side(run.out.add(a.pos[0], a.pos[1]), run.dir);
      const input = run.in.add(b.pos[0], b.pos[1]);
      const length = Math.abs(input.x - out.x) + Math.abs(input.y - out.y) - 1;
      if (length === 0) continue;
      const spec = this.wireSpec[run.dir.ordinal] as { thick: number };
      const wire = this.gadgets.wirer.wire(out.opposite(), length, spec.thick);
      checkState(config.canConnectConfig(origin, wire), () => `Could not connect wire from ${out}`);
      config.connectConfig(origin, wire);
    }
    const nodeGadgets = new Map<string, number>();
    for (const [key, id] of placement.nodeGadgets) nodeGadgets.set(key, ids.get(id) as number);
    const [width, height] = this.extent(rigids, runs);
    return { config, nodeGadgets, width, height };
  }
}
