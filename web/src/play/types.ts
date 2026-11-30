import type { Grid } from '../types/grid';

export type CellAction = 'primary' | 'secondary';

export interface CellCoord {
  readonly x: number;
  readonly y: number;
}

/**
 * Visual state for rendering a single cell during interactive play.
 * `tileKey` overrides the base tile image when set; otherwise the original grid cell is drawn.
 */
export interface CellView {
  readonly tileKey?: string;
  readonly interactive: boolean;
  readonly mark?: 'mine' | 'safe' | 'bulb' | 'blocked';
  readonly lit?: boolean;
  readonly conflict?: boolean;
  readonly clue?: 'ok' | 'unsatisfied' | 'violated';
}

export interface PuzzleStatus {
  readonly solved: boolean;
  readonly violations: number;
  readonly unsatisfied: number;
  readonly remaining: number;
  readonly totalInteractive: number;
  readonly summary: string;
}

export interface ActionResult<S> {
  readonly state: S;
  readonly changed: boolean;
  /** Cells whose rendered appearance may have changed (enables partial canvas redraws). */
  readonly dirty: readonly CellCoord[];
}

/**
 * Pure, DOM-free interactive puzzle contract. Each playable game implements this interface so the
 * canvas player, undo/reset controls, and status HUD stay game-agnostic.
 */
export interface PuzzleEngine<S = unknown> {
  readonly id: string;
  readonly helpText: string;
  init(grid: Grid<string>): S;
  act(state: S, x: number, y: number, action: CellAction): ActionResult<S>;
  canUndo(state: S): boolean;
  undo(state: S): ActionResult<S>;
  reset(state: S): ActionResult<S>;
  getCellView(state: S, x: number, y: number): CellView;
  getStatus(state: S): PuzzleStatus;
  getViolations(state: S): readonly CellCoord[];
}
