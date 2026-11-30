import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../../src/examples';
import { parseStringGrid } from '../../src/parser/stringGridParser';
import { getPuzzleEngine, minesweeperEngine } from '../../src/play';
import { readExample } from '../helpers/examples';

function gridFromLines(lines: string[]) {
  return parseStringGrid(lines.join('\n'));
}

describe('minesweeperEngine (constraint-solving mode)', () => {
  it('registers on the Minesweeper spec and not on specs without playable configured', () => {
    const ms = EXAMPLES.find((e) => e.name === 'Minesweeper')!;
    expect(getPuzzleEngine(ms)).toBe(minesweeperEngine);
    expect(getPuzzleEngine({ ...ms, playable: undefined })).toBeUndefined();
  });

  it('tracks fixed F mines, locks non-unknown cells, and validates clues on mark/unmark', () => {
    // Fixed F at (0,0) satisfies 1 at (1,0)? No: (1,0)='2' sees F at (0,0) and two unknowns at (0,1),(1,1).
    const grid = gridFromLines([
      'F 2 x',
      '. . 1',
      '1 1 1',
    ]);
    let s = minesweeperEngine.init(grid);
    expect(minesweeperEngine.getStatus(s)).toMatchObject({
      solved: false,
      violations: 0,
      remaining: 2,
      totalInteractive: 2,
    });

    // Fixed 'F' cannot be toggled.
    expect(minesweeperEngine.act(s, 0, 0, 'secondary').changed).toBe(false);
    expect(minesweeperEngine.act(s, 0, 0, 'primary').changed).toBe(false);

    // Mark (1,1) as mine -> satisfies 2 at (1,0) (F + (1,1)) and all 1s, and leaves (0,1) unmarked (valid solution!).
    let res = minesweeperEngine.act(s, 1, 1, 'secondary');
    expect(res.changed).toBe(true);
    s = res.state;
    expect(minesweeperEngine.getCellView(s, 1, 1)).toEqual({ tileKey: 'F', interactive: true, mark: 'mine' });
    expect(minesweeperEngine.getCellView(s, 1, 0).clue).toBe('ok');
    expect(minesweeperEngine.getCellView(s, 2, 0).clue).toBe('violated'); // 'x' (0) touches mine at (1,1)!
    expect(minesweeperEngine.getStatus(s).violations).toBe(1);
    expect(minesweeperEngine.getViolations(s)).toEqual([{ x: 2, y: 0 }]);

    // Left-clicking a mine cycles forward back to unmarked; right-clicking from unmarked marks mine.
    s = minesweeperEngine.act(s, 1, 1, 'primary').state;
    expect(minesweeperEngine.getCellView(s, 1, 1).mark).toBeUndefined();
    s = minesweeperEngine.act(s, 0, 1, 'secondary').state;
    expect(minesweeperEngine.getCellView(s, 2, 0).clue).toBe('ok');
    expect(minesweeperEngine.getCellView(s, 1, 0).clue).toBe('ok');
    expect(minesweeperEngine.getCellView(s, 2, 1).clue).toBe('unsatisfied');
    expect(minesweeperEngine.getStatus(s).solved).toBe(false);
  });

  it('cycles forward on primary and backward on secondary so all states are reachable via tap', () => {
    const grid = gridFromLines(['1 .']);
    let s = minesweeperEngine.init(grid);

    // Primary cycle: Unmarked -> Safe -> Mine -> Unmarked
    s = minesweeperEngine.act(s, 1, 0, 'primary').state;
    expect(minesweeperEngine.getCellView(s, 1, 0).mark).toBe('safe');
    s = minesweeperEngine.act(s, 1, 0, 'primary').state;
    expect(minesweeperEngine.getCellView(s, 1, 0).mark).toBe('mine');
    s = minesweeperEngine.act(s, 1, 0, 'primary').state;
    expect(minesweeperEngine.getCellView(s, 1, 0).mark).toBeUndefined();

    // Secondary cycle: Unmarked -> Mine -> Safe -> Unmarked
    s = minesweeperEngine.act(s, 1, 0, 'secondary').state;
    expect(minesweeperEngine.getCellView(s, 1, 0).mark).toBe('mine');
    s = minesweeperEngine.act(s, 1, 0, 'secondary').state;
    expect(minesweeperEngine.getCellView(s, 1, 0).mark).toBe('safe');
    s = minesweeperEngine.act(s, 1, 0, 'secondary').state;
    expect(minesweeperEngine.getCellView(s, 1, 0).mark).toBeUndefined();
  });

  it('detects over-cleared clues when too few unmarked neighbors remain', () => {
    const grid = gridFromLines([
      '2 .',
      '. 2',
    ]);
    let s = minesweeperEngine.init(grid);
    // Marking (1,0) safe leaves only 1 unmarked neighbor for both '2' clues -> immediate conflict!
    s = minesweeperEngine.act(s, 1, 0, 'primary').state;
    expect(minesweeperEngine.getCellView(s, 1, 0)).toEqual({ tileKey: '.', interactive: true, mark: 'safe' });
    expect(minesweeperEngine.getCellView(s, 0, 0).clue).toBe('violated');
    expect(minesweeperEngine.getStatus(s).violations).toBe(2);

    // Advancing (1,0) forward from safe to mine resolves the conflicts.
    s = minesweeperEngine.act(s, 1, 0, 'primary').state;
    expect(minesweeperEngine.getCellView(s, 1, 0).mark).toBe('mine');
    expect(minesweeperEngine.getCellView(s, 0, 0).clue).toBe('unsatisfied');
    expect(minesweeperEngine.getStatus(s).violations).toBe(0);
  });

  it('chords satisfied and saturated clues and supports atomic undo and reset', () => {
    // 1 at (0,0) touches (1,0) and (0,1); 2 at (2,0) touches (1,0) and (2,1).
    const grid = gridFromLines([
      '1 . 2',
      '. x .',
    ]);
    let s = minesweeperEngine.init(grid);

    // Clue '2' at (2,0) has 0 mines and 2 unmarked neighbors -> left-click chords both to mines in 1 step!
    let res = minesweeperEngine.act(s, 2, 0, 'primary');
    expect(res.changed).toBe(true);
    s = res.state;
    expect(minesweeperEngine.getCellView(s, 1, 0).mark).toBe('mine');
    expect(minesweeperEngine.getCellView(s, 2, 1).mark).toBe('mine');
    expect(minesweeperEngine.getCellView(s, 0, 0).clue).toBe('ok');

    // Clue '1' at (0,0) now has 1 mine at (1,0) and 1 unmarked at (0,1) -> left-click chords (0,1) to safe!
    res = minesweeperEngine.act(s, 0, 0, 'primary');
    expect(res.changed).toBe(true);
    s = res.state;
    expect(minesweeperEngine.getCellView(s, 0, 1).mark).toBe('safe');

    // Note 'x' at (1,1) touches both (1,0) and (2,1) mines so it's violated here — undo both chords atomically.
    s = minesweeperEngine.undo(s).state;
    expect(minesweeperEngine.getCellView(s, 0, 1).mark).toBeUndefined();
    expect(minesweeperEngine.getCellView(s, 1, 0).mark).toBe('mine');

    s = minesweeperEngine.undo(s).state;
    expect(minesweeperEngine.getCellView(s, 1, 0).mark).toBeUndefined();
    expect(minesweeperEngine.getCellView(s, 2, 1).mark).toBeUndefined();
    expect(minesweeperEngine.canUndo(s)).toBe(false);

    // Reset clears marks and history.
    s = minesweeperEngine.act(s, 1, 0, 'secondary').state;
    const resetRes = minesweeperEngine.reset(s);
    expect(resetRes.changed).toBe(true);
    expect(minesweeperEngine.getStatus(resetRes.state).remaining).toBe(3);
    expect(minesweeperEngine.canUndo(resetRes.state)).toBe(false);
  });

  it('recognizes a valid Minesweeper Consistency solution even when safe cells remain unmarked or marked', () => {
    // Classic 1x3 snippet: [1, ., 1] has unique solution with a mine at (1,0).
    const grid = gridFromLines(['1 . 1']);
    let s = minesweeperEngine.init(grid);
    expect(minesweeperEngine.getStatus(s).solved).toBe(false);

    s = minesweeperEngine.act(s, 1, 0, 'secondary').state;
    expect(minesweeperEngine.getStatus(s)).toMatchObject({
      solved: true,
      violations: 0,
      unsatisfied: 0,
      remaining: 0,
    });
  });

  it('initializes cleanly on the golden Minesweeper reduction grid', () => {
    const grid = parseStringGrid(readExample('MineSweeper', 'minesweeper-opt.txt'));
    const s = minesweeperEngine.init(grid);
    const status = minesweeperEngine.getStatus(s);
    expect(status.solved).toBe(false);
    expect(status.violations).toBe(0);
    expect(status.totalInteractive).toBeGreaterThan(200);
    expect(status.unsatisfied).toBeGreaterThan(500);
  });
});
