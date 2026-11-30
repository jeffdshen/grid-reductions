import { GAMES } from '../bench/corpus';
import { randomTree } from '../bench/randomFormula';
import { runCase } from '../bench/runCase';
import { type SATNode, SATNodeType } from '../src/parser/sat/satNode';
import { parseSAT, parseSATExpression } from '../src/parser/sat/satParser';
import { ReductionPipeline } from '../src/reduction/pipeline';
import { idKey } from '../src/types/configuration/cells';
import type { AtomicConfiguration } from '../src/types/configuration/atomicConfiguration';
import { NodeType } from '../src/types/configuration/nodes';
import { javaHashMapOrder } from '../src/utils/javaHash';
import { seededRandom } from '../src/utils/random';
import { loadExample, readExample } from './helpers/examples';

const OPS = ['&&', '||', '!&', '!|', '==', '!='];

/** Random formulas over 1-4 variables with 0-7 operators of every kind, and some constants. */
const FORMULAS = Array.from({ length: 150 }, (_, i) =>
  randomTree(seededRandom(i), { vars: 1 + (i % 4), operators: i % 8, ops: OPS, constants: 0.1 }),
);

const GATES: Record<string, (x: boolean[]) => boolean[]> = {
  TRUE: () => [true],
  FALSE: () => [false],
  NOT: ([a]) => [!a],
  AND: ([a, b]) => [a && b],
  OR: ([a, b]) => [a || b],
  NAND: ([a, b]) => [!(a && b)],
  NOR: ([a, b]) => [!(a || b)],
  XOR: ([a, b]) => [a !== b],
  XNOR: ([a, b]) => [a === b],
  SPLIT: ([a]) => [a, a],
  SPLITNOT: ([a]) => [a, !a, a],
};

function evaluateTree(node: SATNode, env: ReadonlyMap<string, boolean>): boolean {
  const [l, r] = node.children().map((c) => evaluateTree(c, env));
  switch (node.type) {
    case SATNodeType.VAR:
      return env.get(node.varID) as boolean;
    default:
      return GATES[node.type]([l, r])[0];
  }
}

function variablesOf(node: SATNode): Set<string> {
  return node.isVariable() ? new Set([node.varID]) : new Set(node.children().flatMap((c) => [...variablesOf(c)]));
}

/** The value reaching the END node, given values for the VARIABLE nodes keyed by idKey of their atomic ids. */
function evaluateCircuit(config: AtomicConfiguration, variables: ReadonlyMap<string, boolean>): boolean {
  const memo = new Map<string, boolean[]>();
  const outputs = (context: readonly number[], id: number): boolean[] => {
    const node = config.getNode(context, id);
    const key = idKey(node.id);
    let out = memo.get(key);
    if (out === undefined) {
      if (node.getName() === 'VARIABLE') {
        out = [variables.get(key) as boolean];
      } else {
        const gate = GATES[node.getName()];
        if (gate === undefined) throw new Error(`No semantics for gate ${node.getName()}`);
        const ins = Array.from({ length: node.inputSize() }, (_, i) => {
          const from = config.getConnectingPort(node.getInputPort(i));
          return outputs(from.context, from.port.id)[from.port.portNumber];
        });
        out = gate(ins);
      }
      memo.set(key, out);
    }
    return out;
  };
  const end = [...config.getNodes()].find((n) => n.getName() === 'END');
  if (end === undefined) throw new Error('No END node');
  const from = config.getConnectingPort(end.getInputPort(0));
  return outputs(from.context, from.port.id)[from.port.portNumber];
}

const assignments = (n: number): boolean[][] =>
  Array.from({ length: 1 << n }, (_, m) => Array.from({ length: n }, (_, i) => ((m >> i) & 1) === 1));

describe('random formulas', () => {
  it('print and reparse to the same tree', () => {
    for (const f of FORMULAS) {
      const printed = parseSATExpression(f).toString();
      expect(parseSATExpression(printed).toString(), f).toBe(printed);
    }
  });

  it.each(GAMES)('%s: the substituted circuit computes the formula for any value of its extra variables', async (game) => {
    const pipeline = new ReductionPipeline(await loadExample(game));
    for (const f of FORMULAS) {
      const tree = parseSATExpression(f);
      // parseSAT creates the formula's VARIABLE nodes first, in Java HashMap order of the names
      const names = javaHashMapOrder([...variablesOf(tree)]);
      const atomic = pipeline.substitute(parseSAT(f));
      const variableIds = [...atomic.getNodes()]
        .filter((n) => n.getType() === NodeType.LABELLED && n.getName() === 'VARIABLE')
        .map((n) => n.id);
      const formulaVars = variableIds.filter((id) => id.length === 1).sort((a, b) => a[0] - b[0]);
      const extraVars = variableIds.filter((id) => id.length > 1);
      expect(formulaVars.length, f).toBe(names.length);
      for (const values of assignments(names.length)) {
        const env = new Map(names.map((n, i) => [n, values[i]]));
        const expected = evaluateTree(tree, env);
        for (const extra of assignments(extraVars.length)) {
          const vars = new Map([
            ...formulaVars.map((id, i): [string, boolean] => [idKey(id), values[i]]),
            ...extraVars.map((id, i): [string, boolean] => [idKey(id), extra[i]]),
          ]);
          expect(evaluateCircuit(atomic, vars), `${f} at ${[...env]} ${extra}`).toBe(expected);
        }
      }
    }
  });

  // the planarizer is slow, so only tiny formulas with few iterations run end to end
  it.each(GAMES)('%s: tiny random formulas reduce to valid placements', async (game) => {
    for (let i = 0; i < 3; i++) {
      const formula = randomTree(seededRandom(100 + i), { vars: 2, operators: 1 + (i % 2), ops: OPS, constants: 0.2 });
      const record = await runCase({ case: { name: formula, formula }, game, symmetries: 'spec', seed: i, iterations: 4 }, readExample);
      expect(record.errors, formula).toEqual([]);
      expect(record.valid).toBe(true);
    }
  });
});
