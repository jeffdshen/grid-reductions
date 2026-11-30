import type { Constraint } from './constraint';
import type { LinearProgram, LPSolver } from './linearProgram';

export class InfeasibleError extends Error {}
export class UnsupportedConstraintError extends Error {}

interface Edge {
  to: number;
  w: number;
}

/**
 * Exact solver for systems of difference constraints (each constraint has at most two variables
 * with coefficients +1/-1, or one variable with coefficient +-1), with all variables >= 0.
 *
 * Returns the least solution: the pointwise minimum over all feasible solutions, computed as
 * longest paths from a virtual source (x_v >= 0). Since every variable is simultaneously minimal,
 * this also minimizes any objective of the form `x_t - x_s` when x_s is fixed (e.g. slice0 = 0),
 * and it is integral whenever the constants are integers.
 */
export class DifferenceConstraintSolver implements LPSolver {
  solve(lp: LinearProgram): Map<string, number> {
    const names = [...lp.vars];
    const index = new Map(names.map((n, i) => [n, i]));
    const n = names.length;
    const source = n;
    const adj: Edge[][] = Array.from({ length: n + 1 }, () => []);
    // x_to >= x_from + w
    const addEdge = (from: number, to: number, w: number) => adj[from].push({ to, w });
    for (let i = 0; i < n; i++) addEdge(source, i, 0);

    const addLeq = (c: Constraint, a: Map<string, number>, b: number) => {
      // sum(a v) <= b
      const terms = [...a].filter(([, v]) => v !== 0);
      if (terms.length === 1) {
        const [[k, v]] = terms;
        const i = index.get(k) as number;
        if (v === 1) addEdge(i, source, -b); // x <= b  <=>  x_source >= x - b
        else if (v === -1) addEdge(source, i, -b); // -x <= b  <=>  x >= -b
        else throw new UnsupportedConstraintError(`Unsupported coefficient ${v} in constraint`);
      } else if (terms.length === 2) {
        const pos = terms.find(([, v]) => v === 1);
        const neg = terms.find(([, v]) => v === -1);
        if (pos === undefined || neg === undefined) throw new UnsupportedConstraintError('Not a difference constraint');
        // p - q <= b  <=>  q >= p - b
        addEdge(index.get(pos[0]) as number, index.get(neg[0]) as number, -b);
      } else if (terms.length === 0) {
        if (b < 0) throw new InfeasibleError(`Infeasible constant constraint: 0 <= ${b}`);
      } else {
        throw new UnsupportedConstraintError(`Constraint has ${terms.length} variables`);
      }
      void c;
    };

    for (const c of lp.constraints) {
      const a = new Map(c.a);
      addLeq(c, a, c.b);
      if (c.isEquality) addLeq(c, new Map([...a].map(([k, v]) => [k, -v])), -c.b);
    }

    // Longest paths with SPFA; a node relaxed more than n+1 times implies a positive cycle (infeasible).
    const dist = new Float64Array(n + 1).fill(-Infinity);
    const count = new Int32Array(n + 1);
    const inQueue = new Uint8Array(n + 1);
    dist[source] = 0;
    let queue = [source];
    inQueue[source] = 1;
    while (queue.length > 0) {
      const next: number[] = [];
      for (const u of queue) {
        inQueue[u] = 0;
        for (const { to, w } of adj[u]) {
          const alt = dist[u] + w;
          if (alt > dist[to]) {
            dist[to] = alt;
            if (!inQueue[to]) {
              if (++count[to] > n + 1) throw new InfeasibleError('Constraints are infeasible (positive cycle)');
              inQueue[to] = 1;
              next.push(to);
            }
          }
        }
      }
      queue = next;
    }
    if (dist[source] > 0) throw new InfeasibleError('Constraints are infeasible (upper bound violated)');
    const result = new Map<string, number>();
    names.forEach((name, i) => result.set(name, dist[i]));
    return result;
  }
}

/** Checks that an assignment satisfies every constraint exactly. Returns violated constraints. */
export function findViolations(lp: LinearProgram, sol: ReadonlyMap<string, number>): Constraint[] {
  return lp.constraints.filter((c) => {
    let sum = 0;
    for (const [k, v] of c.a) sum += v * (sol.get(k) ?? 0);
    return c.isEquality ? sum !== c.b : sum > c.b;
  });
}
