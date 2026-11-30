import { GadgetConfiguration } from '../types/configuration/gadgetConfiguration';
import { Direction } from '../types/direction';
import type { Gadget } from '../types/gadget';
import { Location } from '../types/location';
import { Side } from '../types/side';
import { checkState } from '../utils/preconditions';
import { wireThickness } from './gadgetUtils';
import type { GadgetPlacement } from './lpGadgetPlacer';
import type { GadgetSet } from './planar/gadgetSet';
import { FrobeniusWirer } from './wiring/frobeniusWirer';

/** A gadget that keeps its shape: a node, turn or crossover (anything but a wire piece). */
interface Rigid {
  id: number;
  gadget: Gadget;
  pos: [number, number];
}

interface WireSpec {
  thick: number;
  minLength: number;
  band: [number, number];
}

interface WirePiece {
  gadget: Gadget;
  /** Offset of this piece relative to the start rigid gadget `from`. */
  rel: [number, number];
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
  /** Initial length (cells strictly between ports) in the input placement. */
  initialLength: number;
  /** Actual [below, above] band occupied by `pieces` in the input placement. */
  actualBand: [number, number];
  /** Exact wire pieces from the input placement (reused if `specIndex === -1`). */
  pieces: WirePiece[];
  /** Feasible flexible wire specs for this run in priority order. */
  candidates: WireSpec[];
  /** Index into `candidates` currently active, or -1 if kept fixed to `pieces`. */
  specIndex: number;
}

/** An axis-aligned box of cells whose lower and upper bounds along each axis are offsets from rigid gadgets. */
interface Box {
  // per axis (0 = x, 1 = y): [low var, low offset, high var, high offset], bounds inclusive
  bounds: [[number, number, number, number], [number, number, number, number]];
}

type Rect = [number, number, number, number];

function rectsOverlap(a: Rect, b: Rect): boolean {
  return !(a[1] < b[0] || b[1] < a[0] || a[3] < b[2] || b[3] < a[2]);
}

function wireBand(wires: readonly Gadget[], dir: Direction): [number, number] {
  let lo = 0;
  let hi = 0;
  for (const g of wires) {
    const input = g.getInput(0).location;
    const perp = dir.isX() ? input.y : input.x;
    const size = dir.isX() ? g.sizeY : g.sizeX;
    lo = Math.max(lo, perp);
    hi = Math.max(hi, size - 1 - perp);
  }
  return [lo, hi];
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
  /** Per flow direction ordinal: candidate wire specs in priority order (default thickness first). */
  private readonly wireSpecs: (WireSpec[] | undefined)[] = [];

  constructor(
    private readonly gadgets: GadgetSet,
    private readonly maxPasses = 16,
  ) {
    for (const [, list] of gadgets.wires) for (const g of list) this.wireGadgets.add(g);
    for (const d of Direction.values()) {
      if (!gadgets.wirer.canWire(d)) continue;
      const minT = gadgets.wirer.minThickness(d);
      const defaultT = minT * 2;
      const thicknesses = new Set<number>([defaultT, minT]);
      for (const g of gadgets.wires.get(d) ?? []) {
        const t = wireThickness(g);
        if (t >= minT) thicknesses.add(t);
      }
      const makeSpec = (thick: number): WireSpec => {
        const minLength = gadgets.wirer.minLength(d, thick);
        const used =
          gadgets.wirer instanceof FrobeniusWirer
            ? gadgets.wirer.usedWires(d, thick)
            : (gadgets.wires.get(d) ?? []).filter((g) => wireThickness(g) <= thick);
        return { thick, minLength, band: wireBand(used, d) };
      };
      const all = [...thicknesses].map(makeSpec);
      all.sort((a, b) => {
        if (a.thick === defaultT) return -1;
        if (b.thick === defaultT) return 1;
        return a.band[0] + a.band[1] - (b.band[0] + b.band[1]) || a.minLength - b.minLength || a.thick - b.thick;
      });
      const seen = new Set<string>();
      const specs: WireSpec[] = [];
      for (const s of all) {
        const key = `${s.minLength},${s.band[0]},${s.band[1]}`;
        if (seen.has(key)) continue;
        seen.add(key);
        specs.push(s);
      }
      this.wireSpecs[d.ordinal] = specs;
    }
  }

  compact(placement: GadgetPlacement): GadgetPlacement {
    const { rigids, runs } = this.decompose(placement);
    this.resolveInitialOverlaps(rigids, runs);
    let anyMoved = false;
    // positions never increase, so neither does the size
    for (let pass = 0; pass < this.maxPasses; pass++) {
      const movedX = this.compactAxis(rigids, runs, 0);
      const movedY = this.compactAxis(rigids, runs, 1);
      if (movedX || movedY) anyMoved = true;
      else break;
    }
    if (!anyMoved) return placement;
    const rebuilt = this.rebuild(placement, rigids, runs);
    if (rebuilt.width * rebuilt.height >= placement.width * placement.height) return placement;
    return rebuilt;
  }

  /** Splits the placement into rigid gadgets and the wire runs between their ports. */
  private decompose(placement: GadgetPlacement): { rigids: Rigid[]; runs: Run[] } {
    const config = placement.config;
    const nodeIds = new Set(placement.nodeGadgets.values());
    const isWire = (id: number, g: Gadget) => this.wireGadgets.has(g) && !nodeIds.has(id);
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
      if (isWire(id, gadget)) continue;
      index.set(id, rigids.length);
      rigids.push({ id, gadget, pos: [offset.x, offset.y] });
    }
    const runs: Run[] = [];
    for (const r of rigids) {
      for (const out of r.gadget.getOutputs()) {
        // follow wire pieces from the output port until the next rigid gadget
        let side = out.add(r.pos[0], r.pos[1]);
        const pieces: WirePiece[] = [];
        for (let steps = 0; ; steps++) {
          checkState(steps <= all.size, 'Wire loop in placement');
          const next = side.opposite();
          const id = occupant.get(`${next.x},${next.y}`);
          checkState(id !== undefined, () => `Dangling output at ${side}`);
          const { gadget, offset } = all.get(id) as { gadget: Gadget; offset: Location };
          const input = gadget.getInputs().find((s) => s.add(offset).equals(next));
          checkState(input !== undefined, () => `Output at ${side} does not meet an input`);
          if (isWire(id, gadget)) {
            pieces.push({ gadget, rel: [offset.x - r.pos[0], offset.y - r.pos[1]] });
            side = gadget.getOutput(0).add(offset);
            checkState(side.direction === out.direction, 'Wire changes direction');
            continue;
          }
          const to = index.get(id) as number;
          const adjacent = pieces.length === 0;
          const dir = out.direction;
          const a = dir.isX() ? 0 : 1;
          const p = 1 - a;
          const outAbs = r.pos[a] + (a === 0 ? out.x : out.y);
          const inAbs = offset[a === 0 ? 'x' : 'y'] + (a === 0 ? input.x : input.y);
          const initialLength = Math.abs(inAbs - outAbs) - 1;
          const perpPos = r.pos[p] + (p === 0 ? out.x : out.y);
          const actualBand = wireBand(
            pieces.map((wp) => wp.gadget),
            dir,
          );
          const candidates = adjacent
            ? []
            : (this.wireSpecs[dir.ordinal] ?? []).filter(
                (spec) => spec.minLength <= initialLength && perpPos - spec.band[0] >= 0,
              );
          runs.push({
            from: index.get(r.id) as number,
            out: out.location,
            to,
            in: input.location,
            dir,
            adjacent,
            initialLength,
            actualBand,
            pieces,
            candidates,
            specIndex: -1,
          });
          break;
        }
      }
    }
    return { rigids, runs };
  }

  /**
   * Picks a wire spec for each non-adjacent run (or keeps its exact input pieces when no flexible
   * band fits) so that no two boxes overlap in the initial placement.
   */
  private resolveInitialOverlaps(rigids: readonly Rigid[], runs: Run[]): void {
    const rigidBoxes: Rect[] = rigids.map((r) => [
      r.pos[0],
      r.pos[0] + r.gadget.sizeX - 1,
      r.pos[1],
      r.pos[1] + r.gadget.sizeY - 1,
    ]);
    const flexBox = (run: Run): Rect => {
      const spec = run.candidates[run.specIndex];
      const from = rigids[run.from];
      const to = rigids[run.to];
      const a = run.dir.isX() ? 0 : 1;
      const p = 1 - a;
      const outA = from.pos[a] + (a === 0 ? run.out.x : run.out.y);
      const inA = to.pos[a] + (a === 0 ? run.in.x : run.in.y);
      const alongLo = run.dir.isPositive() ? outA + 1 : inA + 1;
      const alongHi = run.dir.isPositive() ? inA - 1 : outA - 1;
      const perp = from.pos[p] + (p === 0 ? run.out.x : run.out.y);
      const perpLo = perp - spec.band[0];
      const perpHi = perp + spec.band[1];
      return a === 0 ? [alongLo, alongHi, perpLo, perpHi] : [perpLo, perpHi, alongLo, alongHi];
    };
    const fixedBoxes = (run: Run): Rect[] => {
      const from = rigids[run.from];
      return run.pieces.map((piece) => [
        from.pos[0] + piece.rel[0],
        from.pos[0] + piece.rel[0] + piece.gadget.sizeX - 1,
        from.pos[1] + piece.rel[1],
        from.pos[1] + piece.rel[1] + piece.gadget.sizeY - 1,
      ]);
    };
    const advance = (run: Run): void => {
      while (++run.specIndex < run.candidates.length) {
        const box = flexBox(run);
        if (!rigidBoxes.some((rb) => rectsOverlap(box, rb))) return;
      }
      run.specIndex = -1;
    };
    for (const run of runs) {
      if (!run.adjacent) advance(run);
    }
    const excess = (run: Run): number => {
      const spec = run.candidates[run.specIndex];
      return spec.band[0] - run.actualBand[0] + (spec.band[1] - run.actualBand[1]);
    };
    let changed = true;
    while (changed) {
      changed = false;
      for (const u of runs) {
        if (u.adjacent || u.specIndex < 0) continue;
        const uBox = flexBox(u);
        for (const v of runs) {
          if (v === u || v.adjacent || v.specIndex >= 0) continue;
          if (fixedBoxes(v).some((fb) => rectsOverlap(uBox, fb))) {
            advance(u);
            changed = true;
            break;
          }
        }
      }
      if (changed) continue;
      for (let i = 0; i < runs.length && !changed; i++) {
        const u = runs[i];
        if (u.adjacent || u.specIndex < 0) continue;
        const uBox = flexBox(u);
        for (let j = i + 1; j < runs.length; j++) {
          const v = runs[j];
          if (v.adjacent || v.specIndex < 0) continue;
          if (!rectsOverlap(uBox, flexBox(v))) continue;
          const uHasNext = u.specIndex + 1 < u.candidates.length;
          const vHasNext = v.specIndex + 1 < v.candidates.length;
          let target: Run;
          if (uHasNext !== vHasNext) target = uHasNext ? u : v;
          else if (excess(u) !== excess(v)) target = excess(u) > excess(v) ? u : v;
          else target = u.initialLength <= v.initialLength ? u : v;
          advance(target);
          changed = true;
          break;
        }
      }
    }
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
      if (run.specIndex < 0) {
        for (const piece of run.pieces) {
          boxes.push({
            bounds: [
              [run.from, piece.rel[0], run.from, piece.rel[0] + piece.gadget.sizeX - 1],
              [run.from, piece.rel[1], run.from, piece.rel[1] + piece.gadget.sizeY - 1],
            ],
          });
        }
        continue;
      }
      const spec = run.candidates[run.specIndex];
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
  private compactAxis(rigids: Rigid[], runs: Run[], axis: number): boolean {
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
      if (run.adjacent) {
        // directly connected ports stay adjacent
        const s = run.dir.isPositive() ? 1 : -1;
        atLeast(run.to, run.from, outOff[axis] + s - inOff[axis]);
        atLeast(run.from, run.to, inOff[axis] - s - outOff[axis]);
      } else if (run.specIndex < 0) {
        // fixed-length run keeps its exact original wire pieces
        const delta = (run.dir.isPositive() ? 1 : -1) * (run.initialLength + 1);
        atLeast(run.to, run.from, outOff[axis] + delta - inOff[axis]);
        atLeast(run.from, run.to, inOff[axis] - delta - outOff[axis]);
      } else {
        const spec = run.candidates[run.specIndex];
        if (run.dir.isPositive()) {
          // in - out - 1 >= minLength
          atLeast(run.to, run.from, outOff[axis] + 1 + spec.minLength - inOff[axis]);
        } else {
          atLeast(run.from, run.to, inOff[axis] + 1 + spec.minLength - outOff[axis]);
        }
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
    // if a minLength=0 run shrank to length 0, lock it adjacent so it never emits an inverted box
    for (const run of runs) {
      if (run.adjacent || run.specIndex < 0) continue;
      if ((run.dir.isX() ? 0 : 1) !== axis) continue;
      const outP = rigids[run.from].pos[axis] + (axis === 0 ? run.out.x : run.out.y);
      const inP = rigids[run.to].pos[axis] + (axis === 0 ? run.in.x : run.in.y);
      if (Math.abs(inP - outP) - 1 === 0) {
        run.adjacent = true;
        run.specIndex = -1;
        run.pieces = [];
      }
    }
    return moved;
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
      if (run.adjacent) continue;
      const a = rigids[run.from];
      if (run.specIndex < 0) {
        for (const piece of run.pieces) {
          const offset = new Location(a.pos[0] + piece.rel[0], a.pos[1] + piece.rel[1]);
          checkState(config.canConnect(offset, piece.gadget), () => `Could not place wire ${piece.gadget.name} at ${offset}`);
          config.connect(offset, piece.gadget);
        }
        continue;
      }
      const b = rigids[run.to];
      const out = new Side(run.out.add(a.pos[0], a.pos[1]), run.dir);
      const input = run.in.add(b.pos[0], b.pos[1]);
      const length = Math.abs(input.x - out.x) + Math.abs(input.y - out.y) - 1;
      if (length === 0) continue;
      const spec = run.candidates[run.specIndex];
      const wire = this.gadgets.wirer.wire(out.opposite(), length, spec.thick);
      checkState(config.canConnectConfig(origin, wire), () => `Could not connect wire from ${out}`);
      config.connectConfig(origin, wire);
    }
    const nodeGadgets = new Map<string, number>();
    for (const [key, id] of placement.nodeGadgets) nodeGadgets.set(key, ids.get(id) as number);
    let width = 0;
    let height = 0;
    for (const { gadget, offset } of config.getPlacements()) {
      width = Math.max(width, offset.x + gadget.sizeX);
      height = Math.max(height, offset.y + gadget.sizeY);
    }
    return { config, nodeGadgets, width, height };
  }
}
