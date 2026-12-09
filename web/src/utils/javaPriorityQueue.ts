/**
 * A binary heap of values keyed by number priorities. It reproduces java.util.PriorityQueue's sift
 * operations exactly, so that ties are broken in the same order as the original Java implementation.
 */
export class JavaPriorityQueue {
  private readonly values: number[] = [];
  private readonly priorities: number[] = [];

  get size(): number {
    return this.values.length;
  }

  isEmpty(): boolean {
    return this.values.length === 0;
  }

  /** The smallest priority. The queue must not be empty. */
  peekPriority(): number {
    return this.priorities[0];
  }

  add(value: number, priority: number): void {
    const vs = this.values;
    const ps = this.priorities;
    let k = vs.length;
    vs.push(value);
    ps.push(priority);
    while (k > 0) {
      const parent = (k - 1) >>> 1;
      if (priority >= ps[parent]) break;
      vs[k] = vs[parent];
      ps[k] = ps[parent];
      k = parent;
    }
    vs[k] = value;
    ps[k] = priority;
  }

  poll(): number | undefined {
    const vs = this.values;
    const ps = this.priorities;
    if (vs.length === 0) return undefined;
    const result = vs[0];
    const x = vs.pop() as number;
    const xp = ps.pop() as number;
    const n = vs.length;
    if (n > 0) {
      let k = 0;
      const half = n >>> 1;
      while (k < half) {
        let child = 2 * k + 1;
        const right = child + 1;
        if (right < n && ps[child] > ps[right]) child = right;
        if (xp <= ps[child]) break;
        vs[k] = vs[child];
        ps[k] = ps[child];
        k = child;
      }
      vs[k] = x;
      ps[k] = xp;
    }
    return result;
  }
}
