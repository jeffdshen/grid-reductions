import { checkArgument, IllegalStateError } from '../../utils/preconditions';
import { indexMin, relativelyPrime } from '../../utils/math';

/**
 * Solves a1*x1 + ... + an*xn = M with non-negative xi for relatively prime positive ai,
 * and computes the Frobenius number (largest unsolvable M).
 */
export class FrobeniusSolver {
  private readonly values: readonly number[];
  private readonly coefficients = new Map<number, number[]>();
  private readonly min: number;
  private readonly indexMin: number;
  private frobeniusNumber = 0;

  constructor(values: readonly number[]) {
    checkArgument(values.length > 0);
    for (const v of values) checkArgument(v > 0);
    checkArgument(relativelyPrime(values), () => `Provided wire lengths are not relatively prime: ${values}`);
    this.values = [...values];
    this.indexMin = indexMin(values);
    this.min = values[this.indexMin];
    this.findFrobeniusNumber();
  }

  getWireLength(index: number): number {
    return this.values[index];
  }

  /** Every total >= this value is solvable. */
  getSolvableCutoff(): number {
    return this.frobeniusNumber + 1;
  }

  getLargestUnsolvable(): number {
    return this.frobeniusNumber;
  }

  /** Coefficients summing to total, or null if there is no solution. */
  getCoefficients(total: number): number[] | null {
    const known = this.coefficients.get(total);
    if (known !== undefined) return [...known];
    if (total <= this.frobeniusNumber) return null;
    const base = this.frobeniusNumber + 1;
    const diff = Math.floor((total - base) / this.min);
    const answer = [...(this.coefficients.get(base + ((total - base) % this.min)) as number[])];
    answer[this.indexMin] += diff;
    return answer;
  }

  private findFrobeniusNumber(): void {
    const max = Math.max(...this.values);
    const min = Math.min(...this.values);
    let searchList = [0];
    this.coefficients.set(0, new Array<number>(this.values.length).fill(0));
    for (let i = 0; i < max; i++) {
      const newNums: number[] = [];
      for (const val of searchList) {
        this.values.forEach((value, j) => {
          if (!this.coefficients.has(value + val)) {
            const coeff = [...(this.coefficients.get(val) as number[])];
            coeff[j]++;
            this.coefficients.set(value + val, coeff);
            newNums.push(value + val);
          }
        });
      }
      searchList = newNums;
    }
    let found = 0;
    for (let i = 0; i < max * min; i++) {
      if (this.coefficients.has(i)) {
        found++;
        if (found === min) {
          this.frobeniusNumber = i - min;
          return;
        }
      } else {
        found = 0;
      }
    }
    throw new IllegalStateError('Did not find the Frobenius number');
  }
}
