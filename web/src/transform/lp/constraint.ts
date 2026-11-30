/**
 * A linear constraint `sum(a[v] * v) (= | <=) b`.
 * Built as `lhs + lhsC (op) rhs + rhsC`, i.e. a = lhs - rhs, b = rhsC - lhsC.
 */
export interface Constraint {
  readonly isEquality: boolean;
  readonly a: ReadonlyMap<string, number>;
  readonly b: number;
}

export type Terms = string | ReadonlyMap<string, number> | Readonly<Record<string, number>>;

function toMap(t: Terms): Map<string, number> {
  if (typeof t === 'string') return new Map([[t, 1]]);
  if (t instanceof Map) return new Map(t);
  return new Map(Object.entries(t));
}

function make(isEquality: boolean, lhs: Terms, lhsC: number, rhs: Terms, rhsC: number): Constraint {
  const a = toMap(lhs);
  for (const [k, v] of toMap(rhs)) a.set(k, (a.get(k) ?? 0) - v);
  return { isEquality, a, b: rhsC - lhsC };
}

const NONE: Terms = new Map();

/** lhs + lhsC <= rhs + rhsC */
export function atMost(lhs: Terms, lhsC: number, rhs: Terms = NONE, rhsC = 0): Constraint {
  return make(false, lhs, lhsC, rhs, rhsC);
}

/** lhs + lhsC >= rhs + rhsC */
export function atLeast(lhs: Terms, lhsC: number, rhs: Terms = NONE, rhsC = 0): Constraint {
  return make(false, rhs, rhsC, lhs, lhsC);
}

/** lhs + lhsC = rhs + rhsC */
export function equalTo(lhs: Terms, lhsC: number, rhs: Terms = NONE, rhsC = 0): Constraint {
  return make(true, lhs, lhsC, rhs, rhsC);
}

export function constraintToString(c: Constraint): string {
  const terms = [...c.a].map(([k, v]) => `${v} * ${k}`).join(' + ');
  return `${terms} ${c.isEquality ? '=' : '<='} ${c.b}`;
}
