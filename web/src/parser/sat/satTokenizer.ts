export class SATParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SATParseError';
  }
}

const isLetterOrDigit = (c: string) => /[\p{L}\p{Nd}]/u.test(c);

/**
 * Tokens: ( ) ! && || !& !| == != and alphanumeric identifiers (variables and keywords). Whitespace is
 * skipped.
 */
export function tokenizeSAT(expression: string): string[] {
  const tokens: string[] = [];
  let idx = 0;
  const expectNext = (c: string, expected: string) => {
    if (expression.charAt(idx) !== expected) {
      throw new SATParseError(
        `Expected ${expected} after ${c} at input index ${idx}. Got ${expression.charAt(idx) || 'end of input'}`,
      );
    }
    idx++;
    tokens.push(c + expected);
  };
  while (idx < expression.length) {
    const c = expression.charAt(idx);
    idx++;
    switch (c) {
      case ' ':
      case '\n':
      case '\t':
      case '\r':
        break;
      case '(':
      case ')':
        tokens.push(c);
        break;
      case '!': {
        const next = expression.charAt(idx);
        if (next === '&' || next === '|' || next === '=') {
          idx++;
          tokens.push(c + next);
        } else {
          tokens.push(c);
        }
        break;
      }
      case '&':
      case '|':
      case '=':
        expectNext(c, c);
        break;
      default: {
        if (!isLetterOrDigit(c)) {
          throw new SATParseError(`Encountered illegal char ${c} at index ${idx}`);
        }
        let str = c;
        while (idx < expression.length && isLetterOrDigit(expression.charAt(idx))) {
          str += expression.charAt(idx);
          idx++;
        }
        tokens.push(str);
      }
    }
  }
  return tokens;
}
