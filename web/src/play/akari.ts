import type { Grid } from '../types/grid';
import type { ActionResult, CellAction, CellCoord, CellView, PuzzleEngine, PuzzleStatus } from './types';

export const AkariMark = {
  Empty: 0,
  Bulb: 1,
  Blocked: 2,
} as const;

export type AkariMark = (typeof AkariMark)[keyof typeof AkariMark];

interface MarkChange {
  readonly idx: number;
  readonly prev: AkariMark;
  readonly next: AkariMark;
}

export interface AkariState {
  readonly grid: Grid<string>;
  readonly sizeX: number;
  readonly sizeY: number;
  /** -1 for non-clues or static walls with no orthogonal '.' neighbors; 0..4 for active clue walls. */
  readonly clueTarget: Int8Array;
  /** 1 for interactive white '.' cells, 0 for walls. */
  readonly interactive: Uint8Array;
  /** Current player mark per cell (only meaningful where interactive[idx] === 1). */
  readonly marks: Uint8Array;
  /** Number of OTHER bulbs illuminating each white cell along unobstructed orthogonal rays. */
  readonly beamCount: Uint16Array;
  /** Number of bulbs placed on orthogonal neighbors of each cell. */
  readonly adjBulbs: Uint8Array;
  /** Number of empty, unlit orthogonal '.' neighbors of each cell (eligible for a legal bulb). */
  readonly adjAvailable: Uint8Array;
  readonly bulbConflicts: number;
  readonly clueViolations: number;
  readonly unsatisfiedClues: number;
  readonly unlitCount: number;
  readonly bulbsPlaced: number;
  readonly totalInteractive: number;
  readonly history: readonly (readonly MarkChange[])[];
}

const ORTHO: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

function parseClueTarget(cell: string): number {
  if (cell.length === 1 && cell >= '0' && cell <= '4') return Number(cell);
  return -1;
}

function classifyClue(target: number, bulbs: number, available: number): 'violated' | 'ok' | 'unsatisfied' {
  if (bulbs > target || bulbs + available < target) return 'violated';
  if (bulbs === target) return 'ok';
  return 'unsatisfied';
}

function isAvailableForBulb(mark: number, beams: number): boolean {
  return mark === AkariMark.Empty && beams === 0;
}

function isLit(mark: number, beams: number): boolean {
  return mark === AkariMark.Bulb || beams > 0;
}

function applyChanges(
  state: AkariState,
  changes: readonly MarkChange[],
  recordHistory: boolean,
): ActionResult<AkariState> {
  if (changes.length === 0) return { state, changed: false, dirty: [] };

  const { sizeX, sizeY, clueTarget, interactive } = state;
  const marks = state.marks.slice();
  const beamCount = state.beamCount.slice();
  const adjBulbs = state.adjBulbs.slice();
  const adjAvailable = state.adjAvailable.slice();
  let { bulbConflicts, clueViolations, unsatisfiedClues, unlitCount, bulbsPlaced } = state;

  const dirtySet = new Set<number>();

  const updateAdjacentClues = (cellIdx: number, bulbDelta: number, availDelta: number): void => {
    if (bulbDelta === 0 && availDelta === 0) return;
    const cx = cellIdx % sizeX;
    const cy = (cellIdx - cx) / sizeX;
    for (const [dx, dy] of ORTHO) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= sizeX || ny < 0 || ny >= sizeY) continue;
      const nIdx = ny * sizeX + nx;
      const target = clueTarget[nIdx];
      if (target >= 0) {
        const before = classifyClue(target, adjBulbs[nIdx], adjAvailable[nIdx]);
        adjBulbs[nIdx] += bulbDelta;
        adjAvailable[nIdx] += availDelta;
        const after = classifyClue(target, adjBulbs[nIdx], adjAvailable[nIdx]);
        if (before === 'violated') clueViolations--;
        else if (before === 'unsatisfied') unsatisfiedClues--;
        if (after === 'violated') clueViolations++;
        else if (after === 'unsatisfied') unsatisfiedClues++;
        dirtySet.add(nIdx);
      }
    }
  };

  for (const { idx, prev, next } of changes) {
    if (prev === next) continue;
    const x = idx % sizeX;
    const y = (idx - x) / sizeX;

    const wasBulb = prev === AkariMark.Bulb;
    const nowBulb = next === AkariMark.Bulb;
    const bulbDelta = (nowBulb ? 1 : 0) - (wasBulb ? 1 : 0);

    const beamsHere = beamCount[idx];
    const wasLit = isLit(prev, beamsHere);
    const nowLit = isLit(next, beamsHere);
    if (wasLit !== nowLit) unlitCount += nowLit ? -1 : 1;

    const wasAvail = isAvailableForBulb(prev, beamsHere);
    const nowAvail = isAvailableForBulb(next, beamsHere);
    const availDelta = (nowAvail ? 1 : 0) - (wasAvail ? 1 : 0);

    if (wasBulb && beamsHere > 0) bulbConflicts--;
    if (nowBulb && beamsHere > 0) bulbConflicts++;
    bulbsPlaced += bulbDelta;
    marks[idx] = next;
    dirtySet.add(idx);

    updateAdjacentClues(idx, bulbDelta, availDelta);

    // Cast or remove orthogonal light rays when a bulb is added or removed.
    if (bulbDelta !== 0) {
      for (const [dx, dy] of ORTHO) {
        let rx = x + dx;
        let ry = y + dy;
        while (rx >= 0 && rx < sizeX && ry >= 0 && ry < sizeY) {
          const rIdx = ry * sizeX + rx;
          if (interactive[rIdx] === 0) break;

          const rMark = marks[rIdx];
          const oldBeams = beamCount[rIdx];
          const newBeams = oldBeams + bulbDelta;
          beamCount[rIdx] = newBeams;
          dirtySet.add(rIdx);

          if (rMark === AkariMark.Bulb) {
            if (oldBeams === 0 && newBeams > 0) bulbConflicts++;
            else if (oldBeams > 0 && newBeams === 0) bulbConflicts--;
          } else {
            const oldLit = oldBeams > 0;
            const newLit = newBeams > 0;
            if (oldLit !== newLit) unlitCount += newLit ? -1 : 1;
            const oldAvail = isAvailableForBulb(rMark, oldBeams);
            const newAvail = isAvailableForBulb(rMark, newBeams);
            if (oldAvail !== newAvail) updateAdjacentClues(rIdx, 0, newAvail ? 1 : -1);
          }

          rx += dx;
          ry += dy;
        }
      }
    }
  }

  const dirty: CellCoord[] = [];
  for (const idx of dirtySet) {
    const x = idx % sizeX;
    dirty.push({ x, y: (idx - x) / sizeX });
  }

  const history = recordHistory ? [...state.history, changes] : state.history;
  return {
    state: {
      ...state,
      marks,
      beamCount,
      adjBulbs,
      adjAvailable,
      bulbConflicts,
      clueViolations,
      unsatisfiedClues,
      unlitCount,
      bulbsPlaced,
      history,
    },
    changed: dirty.length > 0,
    dirty,
  };
}

/**
 * Interactive Akari (Light Up) puzzle engine:
 * - White '.' cells cycle Empty -> Bulb -> No-bulb -> Empty on left-click/tap (reverse on right-click)
 * - Bulbs illuminate along unobstructed orthogonal rays until hitting a wall ('x' or '0'..'4')
 * - Two bulbs seeing each other conflict; numbered walls validate orthogonal bulb counts live
 * - Left-clicking/tapping a numbered wall chords logically forced orthogonal neighbors
 * - Solved when every white cell is illuminated, all numbered walls are satisfied, and no bulbs conflict
 */
export const akariEngine: PuzzleEngine<AkariState> = {
  id: 'akari',
  helpText: 'Click/tap: cycle Bulb → No-bulb → Empty (or chord clue) · Right-click: reverse',

  init(grid: Grid<string>): AkariState {
    const { sizeX, sizeY } = grid;
    const total = sizeX * sizeY;
    const clueTarget = new Int8Array(total).fill(-1);
    const interactive = new Uint8Array(total);
    const marks = new Uint8Array(total);
    const beamCount = new Uint16Array(total);
    const adjBulbs = new Uint8Array(total);
    const adjAvailable = new Uint8Array(total);
    let totalInteractive = 0;

    for (let y = 0; y < sizeY; y++) {
      for (let x = 0; x < sizeX; x++) {
        if (grid.getCellXY(x, y) === '.') {
          interactive[y * sizeX + x] = 1;
          totalInteractive++;
        }
      }
    }

    let clueViolations = 0;
    let unsatisfiedClues = 0;
    for (let y = 0; y < sizeY; y++) {
      for (let x = 0; x < sizeX; x++) {
        const idx = y * sizeX + x;
        const target = parseClueTarget(grid.getCellXY(x, y));
        if (target < 0) continue;
        let available = 0;
        for (const [dx, dy] of ORTHO) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < sizeX && ny >= 0 && ny < sizeY && interactive[ny * sizeX + nx] === 1) {
            available++;
          }
        }
        adjAvailable[idx] = available;
        if (available > 0) {
          clueTarget[idx] = target;
          const cls = classifyClue(target, 0, available);
          if (cls === 'violated') clueViolations++;
          else if (cls === 'unsatisfied') unsatisfiedClues++;
        }
      }
    }

    return {
      grid,
      sizeX,
      sizeY,
      clueTarget,
      interactive,
      marks,
      beamCount,
      adjBulbs,
      adjAvailable,
      bulbConflicts: 0,
      clueViolations,
      unsatisfiedClues,
      unlitCount: totalInteractive,
      bulbsPlaced: 0,
      totalInteractive,
      history: [],
    };
  },

  act(state: AkariState, x: number, y: number, action: CellAction): ActionResult<AkariState> {
    if (x < 0 || x >= state.sizeX || y < 0 || y >= state.sizeY) {
      return { state, changed: false, dirty: [] };
    }
    const idx = y * state.sizeX + x;

    // White cell: primary cycles Empty -> Bulb -> Blocked -> Empty; secondary cycles in reverse.
    if (state.interactive[idx] === 1) {
      const prev = state.marks[idx] as AkariMark;
      let next: AkariMark;
      if (action === 'primary') {
        next =
          prev === AkariMark.Empty
            ? AkariMark.Bulb
            : prev === AkariMark.Bulb
              ? AkariMark.Blocked
              : AkariMark.Empty;
      } else {
        next =
          prev === AkariMark.Empty
            ? AkariMark.Blocked
            : prev === AkariMark.Blocked
              ? AkariMark.Bulb
              : AkariMark.Empty;
      }
      return applyChanges(state, [{ idx, prev, next }], true);
    }

    // Left-clicking a numbered wall chords logically forced orthogonal neighbors.
    const target = state.clueTarget[idx];
    if (action === 'primary' && target >= 0 && state.adjAvailable[idx] > 0) {
      const bulbs = state.adjBulbs[idx];
      const available = state.adjAvailable[idx];
      let fill: AkariMark | undefined;
      if (bulbs === target) fill = AkariMark.Blocked;
      else if (bulbs + available === target) fill = AkariMark.Bulb;
      if (fill !== undefined) {
        const changes: MarkChange[] = [];
        for (const [dx, dy] of ORTHO) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= state.sizeX || ny < 0 || ny >= state.sizeY) continue;
          const nIdx = ny * state.sizeX + nx;
          if (state.interactive[nIdx] === 1 && isAvailableForBulb(state.marks[nIdx], state.beamCount[nIdx])) {
            changes.push({ idx: nIdx, prev: AkariMark.Empty, next: fill });
          }
        }
        return applyChanges(state, changes, true);
      }
    }

    return { state, changed: false, dirty: [] };
  },

  canUndo(state: AkariState): boolean {
    return state.history.length > 0;
  },

  undo(state: AkariState): ActionResult<AkariState> {
    if (state.history.length === 0) return { state, changed: false, dirty: [] };
    const last = state.history[state.history.length - 1];
    const reversed: MarkChange[] = last.map(({ idx, prev, next }) => ({ idx, prev: next, next: prev }));
    const res = applyChanges(state, reversed, false);
    return {
      ...res,
      state: { ...res.state, history: state.history.slice(0, -1) },
    };
  },

  reset(state: AkariState): ActionResult<AkariState> {
    const changes: MarkChange[] = [];
    for (let idx = 0; idx < state.marks.length; idx++) {
      if (state.interactive[idx] === 1 && state.marks[idx] !== AkariMark.Empty) {
        changes.push({ idx, prev: state.marks[idx] as AkariMark, next: AkariMark.Empty });
      }
    }
    if (changes.length === 0 && state.history.length === 0) {
      return { state, changed: false, dirty: [] };
    }
    const res = applyChanges(state, changes, false);
    return {
      ...res,
      state: { ...res.state, history: [] },
    };
  },

  getCellView(state: AkariState, x: number, y: number): CellView {
    const idx = y * state.sizeX + x;
    if (state.interactive[idx] === 1) {
      const m = state.marks[idx] as AkariMark;
      const lit = isLit(m, state.beamCount[idx]);
      if (m === AkariMark.Bulb) {
        return { interactive: true, mark: 'bulb', lit: true, conflict: state.beamCount[idx] > 0 };
      }
      if (m === AkariMark.Blocked) {
        return { interactive: true, mark: 'blocked', lit };
      }
      return { interactive: true, lit };
    }
    const target = state.clueTarget[idx];
    if (target >= 0) {
      return { interactive: false, clue: classifyClue(target, state.adjBulbs[idx], state.adjAvailable[idx]) };
    }
    return { interactive: false };
  },

  getStatus(state: AkariState): PuzzleStatus {
    const violations = state.bulbConflicts + state.clueViolations;
    const solved = violations === 0 && state.unsatisfiedClues === 0 && state.unlitCount === 0;
    const bulbsLabel = state.bulbsPlaced === 1 ? '1 bulb' : `${state.bulbsPlaced} bulbs`;
    let summary: string;
    if (solved) {
      summary = `Solved! Every cell lit and all clues satisfied (${bulbsLabel} placed).`;
    } else if (violations > 0) {
      const errLabel = violations === 1 ? '1 conflict' : `${violations} conflicts`;
      summary = `${errLabel} · ${bulbsLabel} · ${state.unlitCount}/${state.totalInteractive} unlit`;
    } else {
      const clueLabel = state.unsatisfiedClues === 1 ? '1 clue left' : `${state.unsatisfiedClues} clues left`;
      summary = `${bulbsLabel} · ${state.unlitCount}/${state.totalInteractive} unlit · ${clueLabel}`;
    }
    return {
      solved,
      violations,
      unsatisfied: state.unsatisfiedClues,
      remaining: state.unlitCount,
      totalInteractive: state.totalInteractive,
      summary,
    };
  },

  getViolations(state: AkariState): readonly CellCoord[] {
    if (state.bulbConflicts === 0 && state.clueViolations === 0) return [];
    const coords: CellCoord[] = [];
    for (let y = 0; y < state.sizeY; y++) {
      for (let x = 0; x < state.sizeX; x++) {
        const idx = y * state.sizeX + x;
        if (state.interactive[idx] === 1 && state.marks[idx] === AkariMark.Bulb && state.beamCount[idx] > 0) {
          coords.push({ x, y });
        } else {
          const target = state.clueTarget[idx];
          if (target >= 0 && classifyClue(target, state.adjBulbs[idx], state.adjAvailable[idx]) === 'violated') {
            coords.push({ x, y });
          }
        }
      }
    }
    return coords;
  },
};
