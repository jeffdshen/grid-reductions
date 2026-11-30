import { parseSAT } from '../../src/parser/sat/satParser';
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
