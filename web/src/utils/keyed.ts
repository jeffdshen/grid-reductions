/** Objects usable as keys in KeyMap/KeySet, mirroring Java's equals/hashCode value semantics. */
export interface Keyed {
  key(): string;
}

/** A Map with value-equality keys (via key()). Iteration order is insertion order. */
export class KeyMap<K extends Keyed, V> implements Iterable<[K, V]> {
  private readonly map = new Map<string, [K, V]>();

  constructor(entries?: Iterable<[K, V]>) {
    if (entries) for (const [k, v] of entries) this.set(k, v);
  }

  get size(): number {
    return this.map.size;
  }

  get(k: K): V | undefined {
    return this.map.get(k.key())?.[1];
  }

  has(k: K): boolean {
    return this.map.has(k.key());
  }

  set(k: K, v: V): this {
    this.map.set(k.key(), [k, v]);
    return this;
  }

  delete(k: K): boolean {
    return this.map.delete(k.key());
  }

  clear(): void {
    this.map.clear();
  }

  *keys(): IterableIterator<K> {
    for (const [k] of this.map.values()) yield k;
  }

  *values(): IterableIterator<V> {
    for (const [, v] of this.map.values()) yield v;
  }

  entries(): IterableIterator<[K, V]> {
    return this.map.values();
  }

  [Symbol.iterator](): IterableIterator<[K, V]> {
    return this.map.values();
  }
}

export class KeySet<K extends Keyed> implements Iterable<K> {
  private readonly map = new Map<string, K>();

  constructor(items?: Iterable<K>) {
    if (items) for (const k of items) this.add(k);
  }

  get size(): number {
    return this.map.size;
  }

  has(k: K): boolean {
    return this.map.has(k.key());
  }

  add(k: K): this {
    if (!this.map.has(k.key())) this.map.set(k.key(), k);
    return this;
  }

  delete(k: K): boolean {
    return this.map.delete(k.key());
  }

  [Symbol.iterator](): IterableIterator<K> {
    return this.map.values();
  }
}
