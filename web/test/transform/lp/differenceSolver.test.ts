import { atLeast, atMost, equalTo } from '../../../src/transform/lp/constraint';
import {
  DifferenceConstraintSolver,
  findViolations,
  UnsupportedConstraintError,
} from '../../../src/transform/lp/differenceSolver';
import { LinearProgram } from '../../../src/transform/lp/linearProgram';

function objectiveValue(lp: LinearProgram, sol: ReadonlyMap<string, number>): number {
  let sum = 0;
  for (const [k, v] of lp.getObjective()) sum += v * (sol.get(k) as number);
  return sum;
}

// The Java LinearProgramTest and JOptimizerTest use general (non-difference) constraints such as
// -2x - y <= -55, which the difference constraint solver deliberately rejects.
describe('DifferenceConstraintSolver', () => {
  it('rejects the LinearProgramTest program', () => {
    const lp = new LinearProgram();
    lp.setObjective({ x: 20, y: 67 });
    lp.addConstraint(atMost({ x: -2, y: -1 }, -55));
    lp.addConstraint(atLeast({ y: -3 }, 29, { x: 1 }));
    lp.addConstraint(equalTo({ z: 1 }, 5, { x: 3, y: 5 }));
    expect(() => new DifferenceConstraintSolver().solve(lp)).toThrow(UnsupportedConstraintError);
  });

  it('rejects the JOptimizerTest program', () => {
    const lp = new LinearProgram();
    lp.setObjective({ x: 20, y: 67 });
    lp.addConstraint(atMost({ x: -2, y: -1 }, -55));
    lp.addConstraint(atMost({ x: 1, y: -3 }, 29));
    expect(() => new DifferenceConstraintSolver().solve(lp)).toThrow(UnsupportedConstraintError);
  });

  it('solves a difference constraint program optimally', () => {
    // minimize 20x + 67y + z, subject to x >= y + 5, y >= 3, z = x + 2, x <= z, x, y, z >= 0
    const lp = new LinearProgram();
    lp.setObjective({ x: 20, y: 67, z: 1 });
    lp.addConstraint(atLeast('x', 0, 'y', 5));
    lp.addConstraint(atLeast('y', 0, {}, 3));
    lp.addConstraint(equalTo('z', 0, 'x', 2));
    lp.addConstraint(atMost('x', 0, 'z'));
    const sol = new DifferenceConstraintSolver().solve(lp);
    expect(Object.fromEntries(sol)).toEqual({ x: 8, y: 3, z: 10 });
    expect(findViolations(lp, sol)).toEqual([]);
    expect(objectiveValue(lp, sol)).toBe(20 * 8 + 67 * 3 + 10);
  });
});
