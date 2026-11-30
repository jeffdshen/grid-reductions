import { parseConfiguration } from '../../src/parser/configurationParser';
import { DEFAULT_RESOURCES } from '../../src/resources/defaultConfigs';
import type { Configuration } from '../../src/types/configuration/configuration';
import { type Node, NodeType, type Port } from '../../src/types/configuration/nodes';

const GATES: Record<string, (x: boolean[]) => boolean> = {
  TRUE: () => true,
  FALSE: () => false,
  NOT: ([a]) => !a,
  AND: ([a, b]) => a && b,
  OR: ([a, b]) => a || b,
  NAND: ([a, b]) => !(a && b),
  NOR: ([a, b]) => !(a || b),
  XOR: ([a, b]) => a !== b,
  XNOR: ([a, b]) => a === b,
};

const assignments = (n: number): boolean[][] =>
  Array.from({ length: 1 << n }, (_, m) => Array.from({ length: n }, (_, i) => ((m >> i) & 1) === 1));

/** Evaluates the configuration's output for the given inputs and values of its free VARIABLE nodes. */
function evaluate(config: Configuration, inputs: boolean[], freeVars: Map<number, boolean>): boolean[] {
  const source = (p: Port): boolean => {
    const from = config.getPort(p);
    const node = config.getNode(from.id);
    if (node.type === NodeType.INPUT) return inputs[from.portNumber];
    if (node.name === 'VARIABLE') return freeVars.get(node.id) as boolean;
    const ins = node.inputPorts.map(source);
    if (node.name === 'SPLIT') return ins[0];
    return GATES[node.name](ins);
  };
  return config.output.inputPorts.map(source);
}

describe('default substitution configurations', () => {
  it.each(Object.keys(DEFAULT_RESOURCES))('%s computes its gate', (path) => {
    const config = parseConfiguration(DEFAULT_RESOURCES[path], path);
    const variables = [...config.getNodes()].filter((n: Node) => n.name === 'VARIABLE');
    const numInputs = config.input.outputSize();
    for (const ins of assignments(numInputs)) {
      for (const vals of assignments(variables.length)) {
        const free = new Map(variables.map((v, i) => [v.id, vals[i]]));
        expect(evaluate(config, ins, free), `${ins} ${vals}`).toEqual([GATES[config.name](ins)]);
      }
    }
  });
});
