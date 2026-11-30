import { seededRandom } from '../src/utils/random';
import { randomCNF, randomTree } from './randomFormula';
import type { BenchCase } from './runCase';

export const GAMES: readonly string[] = ['Akari', 'Minesweeper'];

/**
 * The benchmark corpus. Random cases are generated from fixed seeds, so the corpus never changes
 * unless this file does; add new cases rather than editing existing ones, to keep baselines comparable.
 * Cases are small because the planarizer is slow (a 3-variable, 2-clause CNF takes over a minute; the full corpus with 3 seeds takes about half an hour on 2 cores).
 */
export const CORPUS: readonly BenchCase[] = [
  // the example specs' formulas (from the thesis)
  { name: 'akari-example', formula: '!x || ((x && y) || z)', tags: ['quick'] },
  { name: 'minesweeper-example', formula: '(x || y) && (z || !x)', tags: ['quick'] },
  // small structured shapes
  { name: 'reuse-5', formula: 'x && x && x && x && x' },
  { name: 'xor-3', formula: 'a != b != c' },
  { name: 'constants', formula: '(a !& true) !| (b && false)' },
  // random 3-CNF
  { name: 'cnf-3v-2c', formula: randomCNF(seededRandom(1), 3, 2) },
  // random formula trees
  { name: 'tree-3v-6', formula: randomTree(seededRandom(4), { vars: 3, operators: 6 }) },
];
