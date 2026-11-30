import type { Grid } from '../types/grid';
import type { ActionResult, CellAction, CellCoord, CellView, PuzzleEngine, PuzzleStatus } from './types';

export const MinesweeperMark = {
  Unmarked: 0,
  Mine: 1,
  Safe: 2,
} as const;

export type MinesweeperMark = (typeof MinesweeperMark)[keyof typeof MinesweeperMark];

interface MarkChange {
  readonly idx: number;
  readonly prev: MinesweeperMark;
  readonly next: MinesweeperMark;
}

export interface MinesweeperState {
  readonly grid: Grid<string>;
  readonly sizeX: number;
  readonly sizeY: number;
  /** -1 for non-clues or static scaffolding clues with no '.' neighbors; 0..8 for active clues ('x' is 0). */
  readonly clueTarget: Int8Array;
  /** 1 for player-solvable '.' cells, 0 for fixed cells. */
  readonly interactive: Uint8Array;
  /** Current player mark per cell (only meaningful where interactive[idx] === 1). */
  readonly marks: Uint8Array;
  /** Adjacent mines (fixed 'F' + player-marked mines) per cell. */
  readonly adjMines: Uint8Array;
  /** Adjacent unmarked '.' cells per cell. */
  readonly adjUnmarked: Uint8Array;
  readonly violations: number;
  readonly unsatisfied: number;
  readonly remaining: number;
  readonly minesPlaced: number;
  readonly totalInteractive: number;
  readonly history: readonly (readonly MarkChange[])[];
}

const NEIGHBORS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];

function parseClueTarget(cell: string): number {
  if (cell === 'x' || cell === '0') return 0;
  if (cell.length === 1 && cell >= '1' && cell <= '8') return Number(cell);
  return -1;
}

function classifyClue(target: number, mines: number, unmarked: number): 'violated' | 'ok' | 'unsatisfied' {
  if (mines > target || mines + unmarked < target) return 'violated';
  if (mines === target) return 'ok';
  return 'unsatisfied';
}

function applyChanges(
  state: MinesweeperState,
  changes: readonly MarkChange[],
  recordHistory: boolean,
): ActionResult<MinesweeperState> {
  if (changes.length === 0) return { state, changed: false, dirty: [] };

  const { sizeX, sizeY, clueTarget } = state;
  const marks = state.marks.slice();
  const adjMines = state.adjMines.slice();
  const adjUnmarked = state.adjUnmarked.slice();
  let { violations, unsatisfied, remaining, minesPlaced } = state;

  const dirtySet = new Set<number>();

  for (const { idx, prev, next } of changes) {
    if (prev === next) continue;
    const x = idx % sizeX;
    const y = (idx - x) / sizeX;
    marks[idx] = next;
    dirtySet.add(idx);

    const mineDelta = (next === MinesweeperMark.Mine ? 1 : 0) - (prev === MinesweeperMark.Mine ? 1 : 0);
    const unmarkedDelta = (next === MinesweeperMark.Unmarked ? 1 : 0) - (prev === MinesweeperMark.Unmarked ? 1 : 0);
    minesPlaced += mineDelta;
    remaining += unmarkedDelta;

    for (const [dx, dy] of NEIGHBORS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= sizeX || ny < 0 || ny >= sizeY) continue;
      const nIdx = ny * sizeX + nx;
      const target = clueTarget[nIdx];
      if (target >= 0) {
        const before = classifyClue(target, adjMines[nIdx], adjUnmarked[nIdx]);
        adjMines[nIdx] += mineDelta;
        adjUnmarked[nIdx] += unmarkedDelta;
        const after = classifyClue(target, adjMines[nIdx], adjUnmarked[nIdx]);
        if (before === 'violated') violations--;
        else if (before === 'unsatisfied') unsatisfied--;
        if (after === 'violated') violations++;
        else if (after === 'unsatisfied') unsatisfied++;
        dirtySet.add(nIdx);
      } else {
        adjMines[nIdx] += mineDelta;
        adjUnmarked[nIdx] += unmarkedDelta;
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
      adjMines,
      adjUnmarked,
      violations,
      unsatisfied,
      remaining,
      minesPlaced,
      history,
    },
    changed: dirty.length > 0,
    dirty,
  };
}

/**
 * Constraint-solving Minesweeper engine for Minesweeper Consistency reductions:
 * - '.' cells cycle Empty -> Safe -> Mine -> Empty on left-click/tap (reverse on right-click)
 * - Pre-placed 'F' mines and clue numbers ('x', '1'..'8') are locked
 * - Left-clicking/tapping a clue chords any logically forced unmarked neighbors
 * - Solved when every clue on the board has its exact adjacent mine count with zero violations
 */
export const minesweeperEngine: PuzzleEngine<MinesweeperState> = {
  id: 'minesweeper',
  helpText: 'Click/tap: cycle Safe → Mine → Empty (or chord clue) · Right-click: reverse',

  init(grid: Grid<string>): MinesweeperState {
    const { sizeX, sizeY } = grid;
    const total = sizeX * sizeY;
    const clueTarget = new Int8Array(total).fill(-1);
    const interactive = new Uint8Array(total);
    const marks = new Uint8Array(total);
    const adjMines = new Uint8Array(total);
    const adjUnmarked = new Uint8Array(total);
    let totalInteractive = 0;

    for (let y = 0; y < sizeY; y++) {
      for (let x = 0; x < sizeX; x++) {
        const idx = y * sizeX + x;
        if (grid.getCellXY(x, y) === '.') {
          interactive[idx] = 1;
          totalInteractive++;
        }
      }
    }

    let violations = 0;
    let unsatisfied = 0;
    for (let y = 0; y < sizeY; y++) {
      for (let x = 0; x < sizeX; x++) {
        const idx = y * sizeX + x;
        let mines = 0;
        let unmarked = 0;
        for (const [dx, dy] of NEIGHBORS) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= sizeX || ny < 0 || ny >= sizeY) continue;
          const nCell = grid.getCellXY(nx, ny);
          if (nCell === 'F') mines++;
          else if (nCell === '.') unmarked++;
        }
        adjMines[idx] = mines;
        adjUnmarked[idx] = unmarked;
        // Only clues adjacent to at least one '.' constrain player moves; static scaffolding clues are ignored.
        const target = parseClueTarget(grid.getCellXY(x, y));
        if (target >= 0 && unmarked > 0) {
          clueTarget[idx] = target;
          const cls = classifyClue(target, mines, unmarked);
          if (cls === 'violated') violations++;
          else if (cls === 'unsatisfied') unsatisfied++;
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
      adjMines,
      adjUnmarked,
      violations,
      unsatisfied,
      remaining: totalInteractive,
      minesPlaced: 0,
      totalInteractive,
      history: [],
    };
  },

  act(state: MinesweeperState, x: number, y: number, action: CellAction): ActionResult<MinesweeperState> {
    if (x < 0 || x >= state.sizeX || y < 0 || y >= state.sizeY) {
      return { state, changed: false, dirty: [] };
    }
    const idx = y * state.sizeX + x;

    // Interactive unknown cell: primary cycles Unmarked -> Safe -> Mine -> Unmarked; secondary cycles in reverse.
    if (state.interactive[idx] === 1) {
      const prev = state.marks[idx] as MinesweeperMark;
      let next: MinesweeperMark;
      if (action === 'primary') {
        next =
          prev === MinesweeperMark.Unmarked
            ? MinesweeperMark.Safe
            : prev === MinesweeperMark.Safe
              ? MinesweeperMark.Mine
              : MinesweeperMark.Unmarked;
      } else {
        next =
          prev === MinesweeperMark.Unmarked
            ? MinesweeperMark.Mine
            : prev === MinesweeperMark.Mine
              ? MinesweeperMark.Safe
              : MinesweeperMark.Unmarked;
      }
      return applyChanges(state, [{ idx, prev, next }], true);
    }

    // Left-clicking a revealed clue chords logically forced unmarked neighbors.
    const target = state.clueTarget[idx];
    if (action === 'primary' && target >= 0 && state.adjUnmarked[idx] > 0) {
      const mines = state.adjMines[idx];
      const unmarked = state.adjUnmarked[idx];
      let fill: MinesweeperMark | undefined;
      if (mines === target) fill = MinesweeperMark.Safe;
      else if (mines + unmarked === target) fill = MinesweeperMark.Mine;
      if (fill !== undefined) {
        const changes: MarkChange[] = [];
        for (const [dx, dy] of NEIGHBORS) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= state.sizeX || ny < 0 || ny >= state.sizeY) continue;
          const nIdx = ny * state.sizeX + nx;
          if (state.interactive[nIdx] === 1 && state.marks[nIdx] === MinesweeperMark.Unmarked) {
            changes.push({ idx: nIdx, prev: MinesweeperMark.Unmarked, next: fill });
          }
        }
        return applyChanges(state, changes, true);
      }
    }

    return { state, changed: false, dirty: [] };
  },

  canUndo(state: MinesweeperState): boolean {
    return state.history.length > 0;
  },

  undo(state: MinesweeperState): ActionResult<MinesweeperState> {
    if (state.history.length === 0) return { state, changed: false, dirty: [] };
    const last = state.history[state.history.length - 1];
    const reversed: MarkChange[] = last.map(({ idx, prev, next }) => ({ idx, prev: next, next: prev }));
    const res = applyChanges(state, reversed, false);
    return {
      ...res,
      state: { ...res.state, history: state.history.slice(0, -1) },
    };
  },

  reset(state: MinesweeperState): ActionResult<MinesweeperState> {
    const changes: MarkChange[] = [];
    for (let idx = 0; idx < state.marks.length; idx++) {
      if (state.interactive[idx] === 1 && state.marks[idx] !== MinesweeperMark.Unmarked) {
        changes.push({ idx, prev: state.marks[idx] as MinesweeperMark, next: MinesweeperMark.Unmarked });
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

  getCellView(state: MinesweeperState, x: number, y: number): CellView {
    const idx = y * state.sizeX + x;
    if (state.interactive[idx] === 1) {
      const m = state.marks[idx] as MinesweeperMark;
      if (m === MinesweeperMark.Mine) return { tileKey: 'F', interactive: true, mark: 'mine' };
      if (m === MinesweeperMark.Safe) return { tileKey: '.', interactive: true, mark: 'safe' };
      return { interactive: true };
    }
    const target = state.clueTarget[idx];
    if (target >= 0) {
      return { interactive: false, clue: classifyClue(target, state.adjMines[idx], state.adjUnmarked[idx]) };
    }
    return { interactive: false };
  },

  getStatus(state: MinesweeperState): PuzzleStatus {
    const solved = state.violations === 0 && state.unsatisfied === 0;
    const minesLabel = state.minesPlaced === 1 ? '1 mine' : `${state.minesPlaced} mines`;
    let summary: string;
    if (solved) {
      summary = `Solved! All clues satisfied (${minesLabel} placed).`;
    } else if (state.violations > 0) {
      const errLabel = state.violations === 1 ? '1 clue conflict' : `${state.violations} clue conflicts`;
      summary = `${errLabel} · ${minesLabel} · ${state.remaining}/${state.totalInteractive} unmarked`;
    } else {
      const clueLabel = state.unsatisfied === 1 ? '1 clue left' : `${state.unsatisfied} clues left`;
      summary = `${minesLabel} · ${state.remaining}/${state.totalInteractive} unmarked · ${clueLabel}`;
    }
    return {
      solved,
      violations: state.violations,
      unsatisfied: state.unsatisfied,
      remaining: state.remaining,
      totalInteractive: state.totalInteractive,
      summary,
    };
  },

  getViolations(state: MinesweeperState): readonly CellCoord[] {
    if (state.violations === 0) return [];
    const coords: CellCoord[] = [];
    for (let y = 0; y < state.sizeY; y++) {
      for (let x = 0; x < state.sizeX; x++) {
        const idx = y * state.sizeX + x;
        const target = state.clueTarget[idx];
        if (target >= 0 && classifyClue(target, state.adjMines[idx], state.adjUnmarked[idx]) === 'violated') {
          coords.push({ x, y });
        }
      }
    }
    return coords;
  },
};
