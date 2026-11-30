/**
 * A binary heap that reproduces java.util.PriorityQueue's sift operations exactly, so that ties
 * are broken in the same order as the original Java implementation.
 */
export class JavaPriorityQueue<T> {
  private readonly queue: T[] = [];

  constructor(private readonly compare: (a: T, b: T) => number) {}

  get size(): number {
    return this.queue.length;
  }

  isEmpty(): boolean {
    return this.queue.length === 0;
  }

  add(e: T): void {
    const q = this.queue;
    let k = q.length;
    q.push(e);
    while (k > 0) {
      const parent = (k - 1) >>> 1;
      const p = q[parent];
      if (this.compare(e, p) >= 0) break;
      q[k] = p;
      k = parent;
    }
    q[k] = e;
  }

  poll(): T | undefined {
    const q = this.queue;
    if (q.length === 0) return undefined;
    const result = q[0];
    const x = q.pop() as T;
    const n = q.length;
    if (n > 0) {
      let k = 0;
      const half = n >>> 1;
      while (k < half) {
        let child = 2 * k + 1;
        let c = q[child];
        const right = child + 1;
        if (right < n && this.compare(c, q[right]) > 0) c = q[(child = right)];
        if (this.compare(x, c) <= 0) break;
        q[k] = c;
        k = child;
      }
      q[k] = x;
    }
    return result;
  }
}
