import { checkState } from '../../utils/preconditions';
import type { Constraint } from './constraint';

/** A linear program over named variables: minimize `objective . x` subject to constraints. */
export class LinearProgram {
  readonly constraints: Constraint[] = [];
  readonly vars = new Set<string>();
  private objective: Map<string, number> | null = null;

  setObjective(objective: ReadonlyMap<string, number> | Readonly<Record<string, number>>): void {
    checkState(this.objective === null, 'Objective already set');
    this.objective = objective instanceof Map ? new Map(objective) : new Map(Object.entries(objective));
    for (const k of this.objective.keys()) this.vars.add(k);
  }

  getObjective(): ReadonlyMap<string, number> {
    return this.objective ?? new Map();
  }

  addConstraint(c: Constraint): void {
    this.constraints.push(c);
    for (const k of c.a.keys()) this.vars.add(k);
  }
}

export interface LPSolver {
  /** Returns an optimal assignment of every variable, or throws if infeasible/unsupported. */
  solve(lp: LinearProgram): Map<string, number>;
}
