import { parseSAT, parseSATExpression } from '../../src/parser/sat/satParser';
import { NodeType } from '../../src/types/configuration/nodes';

describe('parseSAT', () => {
  it('builds a fully connected circuit', () => {
    const c = parseSAT('!(x1||!y &&z) || (!x2 || y) && y');
    const nodes = [...c.getNodes()];

    expect(c.input.type).toBe(NodeType.INPUT);
    expect(c.output.type).toBe(NodeType.OUTPUT);
    const labels = nodes.filter((n) => n.type === NodeType.LABELLED).map((n) => n.name);
    const count = (name: string) => labels.filter((l) => l === name).length;
    expect(count('VARIABLE')).toBe(4);
    expect(count('SPLIT')).toBe(2);
    expect(count('NOT')).toBe(3);
    expect(count('AND')).toBe(2);
    expect(count('OR')).toBe(3);
    expect(count('END')).toBe(1);
    expect(labels).toHaveLength(15);
    expect(new Set(nodes.map((n) => n.id)).size).toBe(nodes.length);

    for (const n of nodes) {
      if (n.type !== NodeType.LABELLED) continue;
      for (const p of n.inputPorts) {
        const from = c.getPort(p);
        expect(from.isInput()).toBe(false);
        expect(c.getPort(from)).toEqual(p);
      }
      for (const p of n.outputPorts) {
        const to = c.getPort(p);
        expect(to.isInput()).toBe(true);
        expect(c.getPort(to)).toEqual(p);
      }
    }
  });
});

describe('parseSATExpression', () => {
  const show = (expr: string) => parseSATExpression(expr).toString();

  it('uses standard precedence: ! then ==/!= then &&/!& then ||/!|', () => {
    expect(show('a || b && c')).toBe('(a || (b && c))');
    expect(show('!a && b')).toBe('(!(a) && b)');
    expect(show('a && b == c')).toBe('(a && (b == c))');
    expect(show('a !| b !& c')).toBe('(a !| (b !& c))');
    expect(show('a != b || c == !d')).toBe('((a != b) || (c == !(d)))');
    expect(show('a && b && c || d')).toBe('(((a && b) && c) || d)');
    expect(show('a != b == c')).toBe('((a != b) == c)');
  });

  it('accepts case-insensitive keywords and constants', () => {
    expect(show('NOT a and b Or c xor D nand e')).toBe(show('!a && b || (c != D !& e)'));
    expect(show('x XNOR y NOR True')).toBe('((x == y) !| true)');
    expect(show('!false')).toBe('!(false)');
  });

  it('requires parentheses when chaining nand or nor', () => {
    expect(() => show('a !& b !& c')).toThrow(/parentheses/);
    expect(() => show('a && b nand c')).toThrow(/parentheses/);
    expect(() => show('a nor b || c')).toThrow(/parentheses/);
    expect(show('(a !& b) !& c')).toBe('((a !& b) !& c)');
  });

  it('rejects malformed formulas', () => {
    for (const bad of ['a & b', 'a = b', 'a | b', 'and', 'a && or', 'a b', '(a', 'a)', '']) {
      expect(() => show(bad), bad).toThrow();
    }
  });
});

describe('parseSAT with extended operators', () => {
  it('labels nodes by gate type, with constants as source nodes', () => {
    const c = parseSAT('(a != b) == (a !& true) !| false');
    const labels = [...c.getNodes()].filter((n) => n.type === NodeType.LABELLED).map((n) => n.name);
    expect(labels.sort()).toEqual(['END', 'FALSE', 'NAND', 'NOR', 'SPLIT', 'TRUE', 'VARIABLE', 'VARIABLE', 'XNOR', 'XOR']);
    const t = [...c.getNodes()].find((n) => n.name === 'TRUE');
    expect([t?.inputSize(), t?.outputSize()]).toEqual([0, 1]);
  });

  it('accepts a lone constant', () => {
    const labels = [...parseSAT('TRUE').getNodes()].filter((n) => n.type === NodeType.LABELLED).map((n) => n.name);
    expect(labels).toEqual(['TRUE', 'END']);
  });
});
