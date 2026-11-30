export class SATParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SATParseError';
  }
}

const isLetterOrDigit = (c: string) => /[\p{L}\p{Nd}]/u.test(c);

/** Tokens: ( ) ! && || and alphanumeric identifiers. Whitespace is skipped. */
export function tokenizeSAT(expression: string): string[] {
  const tokens: string[] = [];
  let idx = 0;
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
      case '!':
        tokens.push(c);
        break;
      case '&':
      case '|':
        if (expression.charAt(idx) !== c) {
          throw new SATParseError(`Expected ${c} at input index ${idx}. Got ${expression.charAt(idx) || 'end of input'}`);
        }
        idx++;
        tokens.push(c + c);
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
