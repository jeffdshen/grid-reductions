import { FrobeniusSolver } from '../../../src/transform/wiring/frobeniusSolver';

const dot = (c: number[] | null) => {
  if (c === null) throw new Error('no solution');
  return c[0] * 30 + c[1] * 105 + c[2] * 70 + c[3] * 42;
};

describe('FrobeniusSolver', () => {
  it('finds the Frobenius number and coefficients', () => {
    const solver = new FrobeniusSolver([30, 105, 70, 42]);
    expect(solver.getLargestUnsolvable()).toBe(383);

    expect(dot(solver.getCoefficients(4673))).toBe(4673);
    expect(dot(solver.getCoefficients(134652))).toBe(134652);
    for (let i = 129845; i < 129845 + 200; i++) expect(dot(solver.getCoefficients(i))).toBe(i);
    for (let i = 384; i < 384 + 200; i++) expect(dot(solver.getCoefficients(i))).toBe(i);
  });

  it('rejects a single wire length that is not 1', () => {
    expect(() => new FrobeniusSolver([2])).toThrow();
  });

  it('rejects wire lengths that are not relatively prime', () => {
    expect(() => new FrobeniusSolver([6, 3, 24])).toThrow();
  });

  it('handles a single coefficient of 1', () => {
    const solver = new FrobeniusSolver([1]);
    expect(solver.getLargestUnsolvable()).toBe(-1);
    expect(solver.getCoefficients(3)).toEqual([3]);
  });
});
