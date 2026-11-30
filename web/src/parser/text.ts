/** Splits text into lines the way java.io.BufferedReader.readLine does (\n, \r or \r\n). */
export function splitLines(text: string): string[] {
  const lines = text.split(/\r\n|\r|\n/);
  // readLine does not return a trailing empty line after a final terminator
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** Splits on whitespace, omitting empty strings (Guava Splitter on BREAKING_WHITESPACE). */
export function splitWhitespace(line: string): string[] {
  return line.split(/[\s]+/).filter((s) => s.length > 0);
}

export function parseIntStrict(s: string, what = 'integer'): number {
  if (!/^[+-]?\d+$/.test(s.trim())) throw new Error(`Expected ${what} but found "${s}"`);
  return Number.parseInt(s, 10);
}

export class ParseError extends Error {
  constructor(id: string, message: string) {
    super(`While reading ${id}: ${message}`);
    this.name = 'ParseError';
  }
}
