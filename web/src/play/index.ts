import type { PlayableGame, ReductionSpec } from '../reduction/spec';
import { minesweeperEngine } from './minesweeper';
import type { PuzzleEngine } from './types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ENGINES: Record<PlayableGame, PuzzleEngine<any>> = {
  minesweeper: minesweeperEngine,
};

export function getPuzzleEngine(spec: ReductionSpec): PuzzleEngine<unknown> | undefined {
  return spec.playable !== undefined ? ENGINES[spec.playable] : undefined;
}

export { minesweeperEngine, MinesweeperMark, type MinesweeperState } from './minesweeper';
export type { ActionResult, CellAction, CellCoord, CellView, PuzzleEngine, PuzzleStatus } from './types';
