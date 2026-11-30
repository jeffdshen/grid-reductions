export class IllegalArgumentError extends Error {
  constructor(message?: string) {
    super(message ?? 'Illegal argument');
    this.name = 'IllegalArgumentError';
  }
}

export class IllegalStateError extends Error {
  constructor(message?: string) {
    super(message ?? 'Illegal state');
    this.name = 'IllegalStateError';
  }
}

/** Message may be a thunk so that callers can avoid eagerly formatting strings on hot paths. */
type Message = string | (() => string);

function msg(m?: Message): string | undefined {
  return typeof m === 'function' ? m() : m;
}

export function checkArgument(cond: boolean, message?: Message): asserts cond {
  if (!cond) throw new IllegalArgumentError(msg(message));
}

export function checkState(cond: boolean, message?: Message): asserts cond {
  if (!cond) throw new IllegalStateError(msg(message));
}

export function checkNotNull<T>(v: T | null | undefined, message?: Message): T {
  if (v === null || v === undefined) throw new IllegalArgumentError(msg(message) ?? 'Null value');
  return v;
}
