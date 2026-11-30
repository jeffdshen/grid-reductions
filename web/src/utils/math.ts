export function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b !== 0) [a, b] = [b, a % b];
  return a;
}

/** Whether the running gcd of the numbers reaches 1. */
export function relativelyPrime(nums: readonly number[]): boolean {
  let current = nums[0];
  for (const n of nums) {
    current = gcd(current, n);
    if (current === 1) return true;
  }
  return false;
}

/** Index of the first minimum element. */
export function indexMin(values: readonly number[]): number {
  let min = values[0];
  let minIndex = 0;
  values.forEach((v, i) => {
    if (v < min) {
      min = v;
      minIndex = i;
    }
  });
  return minIndex;
}
