import type { Random } from '../src/utils/random';

const pick = <T>(random: Random, items: readonly T[]): T => items[Math.floor(random() * items.length)];

const variable = (i: number) => `x${i + 1}`;

/** A random k-CNF formula over x1..xn: each clause has k distinct variables, each negated with probability 1/2. */
export function randomCNF(random: Random, vars: number, clauses: number, k = 3): string {
  if (k > vars) throw new Error(`Clauses of ${k} literals need at least ${k} variables`);
  const out: string[] = [];
  for (let c = 0; c < clauses; c++) {
    const chosen: number[] = [];
    while (chosen.length < k) {
      const v = Math.floor(random() * vars);
      if (!chosen.includes(v)) chosen.push(v);
    }
    const literals = chosen.map((v) => (random() < 0.5 ? '!' : '') + variable(v));
    out.push(k === 1 ? literals[0] : `(${literals.join(' || ')})`);
  }
  return out.join(' && ');
}

export interface RandomTreeOptions {
  /** Number of variables to draw leaves from (x1..xn). */
  vars: number;
  /** Number of binary operators. */
  operators: number;
  /** Binary operator symbols to choose from. */
  ops?: readonly string[];
  /** Probability of negating each subformula. */
  negation?: number;
  /** Probability of a leaf being the constant true or false instead of a variable. */
  constants?: number;
}

/** A random fully parenthesized formula tree with the given number of binary operators. */
export function randomTree(random: Random, options: RandomTreeOptions): string {
  const { vars, ops = ['&&', '||'], negation = 0.3, constants = 0 } = options;
  const build = (operators: number): string => {
    let s: string;
    if (operators === 0) {
      s = random() < constants ? pick(random, ['true', 'false']) : variable(Math.floor(random() * vars));
    } else {
      const left = Math.floor(random() * operators);
      s = `(${build(left)} ${pick(random, ops)} ${build(operators - 1 - left)})`;
    }
    return random() < negation ? `!${s}` : s;
  };
  return build(options.operators);
}
