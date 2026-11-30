import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../../src/examples';
import { parseStringGrid } from '../../src/parser/stringGridParser';
import { akariEngine, getPuzzleEngine } from '../../src/play';
import { readExample } from '../helpers/examples';

function gridFromLines(lines: string[]) {
  return parseStringGrid(lines.join('\n'));
}

describe('akariEngine (Light Up)', () => {
  it('registers on the Akari spec', () => {
    const akari = EXAMPLES.find((e) => e.name === 'Akari')!;
    expect(getPuzzleEngine(akari)).toBe(akariEngine);
  });

  it('casts light rays stopped by walls and detects bulb-to-bulb conflicts', () => {
    // Row 0: . . x .  (wall at x=2 blocks light from reaching x=3)
    const grid = gridFromLines([
      '. . x .',
      '. x . .',
    ]);
    let s = akariEngine.init(grid);
    expect(akariEngine.getStatus(s)).toMatchObject({
      solved: false,
      violations: 0,
      remaining: 6,
      totalInteractive: 6,
    });

    // Place bulb at (0,0): lights (0,0), (1,0), and (0,1), blocked by x at (2,0) and (1,1).
    let res = akariEngine.act(s, 0, 0, 'primary');
    expect(res.changed).toBe(true);
    s = res.state;
    expect(akariEngine.getCellView(s, 0, 0)).toMatchObject({ mark: 'bulb', lit: true, conflict: false });
    expect(akariEngine.getCellView(s, 1, 0)).toMatchObject({ lit: true });
    expect(akariEngine.getCellView(s, 0, 1)).toMatchObject({ lit: true });
    expect(akariEngine.getCellView(s, 3, 0)).toMatchObject({ lit: false });
    expect(akariEngine.getStatus(s).remaining).toBe(3);

    // Placing a second bulb in the same corridor at (1,0) causes a mutual conflict on both bulbs.
    s = akariEngine.act(s, 1, 0, 'primary').state;
    expect(akariEngine.getCellView(s, 0, 0)).toMatchObject({ mark: 'bulb', conflict: true });
    expect(akariEngine.getCellView(s, 1, 0)).toMatchObject({ mark: 'bulb', conflict: true });
    expect(akariEngine.getStatus(s).violations).toBe(2);
    expect(akariEngine.getViolations(s)).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ]);

    // Cycling (1,0) off Bulb -> Blocked clears both conflicts while keeping (0,0) lighting the corridor.
    s = akariEngine.act(s, 1, 0, 'primary').state;
    expect(akariEngine.getStatus(s).violations).toBe(0);
    expect(akariEngine.getCellView(s, 0, 0).conflict).toBe(false);
    expect(akariEngine.getCellView(s, 1, 0)).toMatchObject({ mark: 'blocked', lit: true });
  });

  it('cycles forward on primary and backward on secondary so all states are reachable via tap', () => {
    const grid = gridFromLines(['. x']);
    let s = akariEngine.init(grid);

    // Primary cycle: Empty -> Bulb -> Blocked -> Empty
    s = akariEngine.act(s, 0, 0, 'primary').state;
    expect(akariEngine.getCellView(s, 0, 0).mark).toBe('bulb');
    s = akariEngine.act(s, 0, 0, 'primary').state;
    expect(akariEngine.getCellView(s, 0, 0).mark).toBe('blocked');
    s = akariEngine.act(s, 0, 0, 'primary').state;
    expect(akariEngine.getCellView(s, 0, 0).mark).toBeUndefined();

    // Secondary cycle: Empty -> Blocked -> Bulb -> Empty
    s = akariEngine.act(s, 0, 0, 'secondary').state;
    expect(akariEngine.getCellView(s, 0, 0).mark).toBe('blocked');
    s = akariEngine.act(s, 0, 0, 'secondary').state;
    expect(akariEngine.getCellView(s, 0, 0).mark).toBe('bulb');
    s = akariEngine.act(s, 0, 0, 'secondary').state;
    expect(akariEngine.getCellView(s, 0, 0).mark).toBeUndefined();
  });

  it('validates numbered walls including when distant light rays eliminate available neighbors', () => {
    // Wall '2' at (1,1) has orthogonal neighbors (1,0) and (0,1); (2,1) and (1,2) are walls.
    // A bulb at (0,0) illuminates BOTH (1,0) and (0,1), making '2' immediately impossible!
    const grid = gridFromLines([
      '. . x',
      '. 2 x',
      'x x x',
    ]);
    let s = akariEngine.init(grid);
    expect(akariEngine.getCellView(s, 1, 1).clue).toBe('unsatisfied');

    s = akariEngine.act(s, 0, 0, 'primary').state;
    expect(akariEngine.getCellView(s, 1, 1).clue).toBe('violated');
    expect(akariEngine.getStatus(s).violations).toBe(1);

    // Undo restores availability cleanly.
    s = akariEngine.undo(s).state;
    expect(akariEngine.getCellView(s, 1, 1).clue).toBe('unsatisfied');
    expect(akariEngine.getStatus(s).violations).toBe(0);
  });

  it('chords numbered walls and supports atomic undo and reset', () => {
    const grid = gridFromLines([
      'x . x',
      '. 2 x',
      'x 0 .',
    ]);
    let s = akariEngine.init(grid);

    // '0' at (1,2) has bulbs===0 === target -> chording marks (2,2) as blocked.
    s = akariEngine.act(s, 1, 2, 'primary').state;
    expect(akariEngine.getCellView(s, 2, 2).mark).toBe('blocked');

    // '2' at (1,1) has 2 available orthogonal neighbors (1,0) and (0,1) -> chording places both bulbs!
    s = akariEngine.act(s, 1, 1, 'primary').state;
    expect(akariEngine.getCellView(s, 1, 0).mark).toBe('bulb');
    expect(akariEngine.getCellView(s, 0, 1).mark).toBe('bulb');
    expect(akariEngine.getCellView(s, 1, 1).clue).toBe('ok');
    // Still unsolved because (2,2) is unlit!
    expect(akariEngine.getStatus(s).solved).toBe(false);
    expect(akariEngine.getStatus(s).remaining).toBe(1);

    // Undo reverts both chorded bulbs in one step; reset clears everything.
    s = akariEngine.undo(s).state;
    expect(akariEngine.getCellView(s, 1, 0).mark).toBeUndefined();
    expect(akariEngine.getCellView(s, 0, 1).mark).toBeUndefined();
    s = akariEngine.reset(s).state;
    expect(akariEngine.getCellView(s, 2, 2).mark).toBeUndefined();
    expect(akariEngine.canUndo(s)).toBe(false);
  });

  it('requires every white cell lit, all clues satisfied, and zero bulb conflicts to solve', () => {
    const grid = gridFromLines([
      '. 1 .',
      'x . x',
    ]);
    let s = akariEngine.init(grid);
    // Bulb at (1,1) satisfies '1' at (1,0), but (0,0) and (2,0) are still unlit.
    s = akariEngine.act(s, 1, 1, 'primary').state;
    expect(akariEngine.getCellView(s, 1, 0).clue).toBe('ok');
    expect(akariEngine.getStatus(s).solved).toBe(false);
    expect(akariEngine.getStatus(s).remaining).toBe(2);

    // Cycle (1,1) off Bulb -> Blocked and place bulbs at (0,0) and (2,0) -> (1,0)='1' is over-bulbed!
    s = akariEngine.act(s, 1, 1, 'primary').state;
    s = akariEngine.act(s, 0, 0, 'primary').state;
    s = akariEngine.act(s, 2, 0, 'primary').state;
    expect(akariEngine.getCellView(s, 1, 0).clue).toBe('violated');
    expect(akariEngine.getStatus(s).solved).toBe(false);

    // On a solvable 2x2 around '1':
    const solvable = gridFromLines([
      '. .',
      '1 .',
    ]);
    let t = akariEngine.init(solvable);
    // Bulb at (1,1) lights (1,1), (1,0), and satisfies '1' at (0,1), leaving (0,0) unlit.
    t = akariEngine.act(t, 1, 1, 'primary').state;
    expect(akariEngine.getStatus(t).solved).toBe(false);
    // Instead bulb at (0,0) lights (0,0), (1,0), and satisfies '1' at (0,1), leaving (1,1) unlit.
    // Wait: both bulbs at (0,0) and (1,1) satisfy '2' at (0,1)! Let's test '2' at (0,1):
    const solvable2 = gridFromLines([
      '. .',
      '2 .',
    ]);
    let u = akariEngine.init(solvable2);
    u = akariEngine.act(u, 0, 0, 'primary').state;
    u = akariEngine.act(u, 1, 1, 'primary').state;
    expect(akariEngine.getStatus(u)).toMatchObject({
      solved: true,
      violations: 0,
      unsatisfied: 0,
      remaining: 0,
    });
  });

  it('initializes cleanly on the golden Akari reduction grid', () => {
    const grid = parseStringGrid(readExample('Akari', 'akari.txt'));
    const s = akariEngine.init(grid);
    const status = akariEngine.getStatus(s);
    expect(status.solved).toBe(false);
    expect(status.violations).toBe(0);
    expect(status.totalInteractive).toBe(155);
    expect(status.remaining).toBe(155);
  });
});
