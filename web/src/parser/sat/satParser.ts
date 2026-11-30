import { Configuration } from '../../types/configuration/configuration';
import { type ConnectedNode, Node, NodeType, Port } from '../../types/configuration/nodes';
import { javaHashMapOrder } from '../../utils/javaHash';
import { arity, SATNode, SATNodeType } from './satNode';
import { SATParseError, tokenizeSAT } from './satTokenizer';

const T = SATNodeType;

/** Binary operators by token (keywords are matched case-insensitively). */
const BINARY = new Map<string, SATNodeType>([
  ['||', T.OR],
  ['or', T.OR],
  ['!|', T.NOR],
  ['nor', T.NOR],
  ['&&', T.AND],
  ['and', T.AND],
  ['!&', T.NAND],
  ['nand', T.NAND],
  ['!=', T.XOR],
  ['xor', T.XOR],
  ['==', T.XNOR],
  ['xnor', T.XNOR],
]);

/** Binary precedence levels, loosest first; ! / not binds tightest. */
const LEVELS: readonly (readonly SATNodeType[])[] = [
  [T.OR, T.NOR],
  [T.AND, T.NAND],
  [T.XOR, T.XNOR],
];

/** Operators that may not be chained without parentheses, since grouping changes their meaning. */
const NON_ASSOCIATIVE: ReadonlySet<SATNodeType> = new Set([T.NAND, T.NOR]);

const KEYWORDS = new Set([...[...BINARY.keys()].filter((k) => /^[a-z]+$/.test(k)), 'not', 'true', 'false']);

const keyword = (token: string) => token.toLowerCase();
const binaryType = (token: string) => BINARY.get(keyword(token));

/**
 * Parses a boolean formula into an expression tree.
 *
 * Operators, tightest first: ! (not); == (xnor) and != (xor); && (and) and !& (nand); || (or) and
 * !| (nor). Keywords and the constants true/false are case-insensitive and cannot be variable names.
 * Operators of the same level are left-associative, except that chains containing !& or !| must be
 * parenthesized, e.g. "(a !& b) !& c".
 */
export function parseSATExpression(expr: string): SATNode {
  const tokens = tokenizeSAT(expr);
  let pos = 0;
  const hasMore = () => pos < tokens.length;
  const peek = () => tokens[pos];
  const next = () => {
    if (!hasMore()) throw new SATParseError('Unexpected end of formula');
    return tokens[pos++];
  };

  const parseLevel = (level: number): SATNode => {
    if (level === LEVELS.length) return parseUnary();
    let left = parseLevel(level + 1);
    const ops: SATNodeType[] = [];
    while (hasMore()) {
      const type = binaryType(peek());
      if (type === undefined || !LEVELS[level].includes(type)) break;
      const token = next();
      ops.push(type);
      if (ops.length > 1 && ops.some((t) => NON_ASSOCIATIVE.has(t))) {
        throw new SATParseError(`Ambiguous chain at ${token}: add parentheses around operands of !& / !| (nand / nor)`);
      }
      left = SATNode.gate(type, left, parseLevel(level + 1));
    }
    return left;
  };

  const parseUnary = (): SATNode => {
    const token = next();
    const kw = keyword(token);
    if (token === '!' || kw === 'not') return SATNode.gate(T.NOT, parseUnary());
    if (token === '(') {
      const node = parseLevel(0);
      if (!hasMore() || next() !== ')') throw new SATParseError('Expected )');
      return node;
    }
    if (kw === 'true') return SATNode.gate(T.TRUE);
    if (kw === 'false') return SATNode.gate(T.FALSE);
    if (token === ')' || KEYWORDS.has(kw) || binaryType(token) !== undefined) {
      throw new SATParseError(`Invalid token ${token} when parsing expression`);
    }
    return SATNode.variable(token);
  };

  const root = parseLevel(0);
  if (hasMore()) throw new SATParseError(`Unexpected token ${peek()}`);
  return root;
}

/**
 * Converts a formula to a configuration with VARIABLE, SPLIT and END nodes plus one node per gate,
 * labelled by its type (AND, OR, NOT, NAND, NOR, XOR, XNOR, TRUE, FALSE). For formulas using only
 * &&, || and !, node ids match the Java implementation (including its HashMap iteration order over
 * variables).
 */
export function parseSAT(expr: string): Configuration {
  const root = parseSATExpression(expr);
  let id = 0;

  const counts = new Map<string, number>();
  const countVariables = (node: SATNode) => {
    if (node.isVariable()) counts.set(node.varID, (counts.get(node.varID) ?? 0) + 1);
    else node.children().forEach(countVariables);
  };
  countVariables(root);
  const varKeys = javaHashMapOrder([...counts.keys()]);

  const variableNodes = new Map<string, Node[]>();
  for (const key of varKeys) {
    const num = counts.get(key) as number;
    const list = [new Node(NodeType.LABELLED, 'VARIABLE', id++, 0, 1)];
    for (let i = 1; i < num; i++) list.push(new Node(NodeType.LABELLED, 'SPLIT', id++, 1, 2));
    variableNodes.set(key, list);
  }
  const labelCount = new Map<string, number>(varKeys.map((k) => [k, 0]));

  const nodes = new Map<SATNode, Node>();
  const makeNodes = (node: SATNode) => {
    if (node.isVariable()) {
      const list = variableNodes.get(node.varID) as Node[];
      const idx = labelCount.get(node.varID) as number;
      nodes.set(node, list[Math.min(idx + 1, list.length - 1)]);
      labelCount.set(node.varID, idx + 1);
      return;
    }
    node.children().forEach(makeNodes);
    nodes.set(node, new Node(NodeType.LABELLED, node.type, id++, arity(node.type), 1));
  };
  makeNodes(root);
  const nodeOf = (n: SATNode) => nodes.get(n) as Node;

  const inputNode = new Node(NodeType.INPUT, '', id++, 0, 0);
  const outputNode = new Node(NodeType.OUTPUT, '', id++, 0, 0);
  const endNode = new Node(NodeType.LABELLED, 'END', id++, 1, 0);

  const connected: ConnectedNode[] = [{ node: inputNode, inputs: [], outputs: [] }];
  if (root.type === SATNodeType.VAR) {
    connected.push({ node: nodeOf(root), inputs: [], outputs: [endNode.getInputPort(0)] });
    connected.push({ node: endNode, inputs: [nodeOf(root).getOutputPort(0)], outputs: [] });
    connected.push({ node: outputNode, inputs: [], outputs: [] });
    return new Configuration('problem', connected);
  }

  const varOutPorts = new Map<string, Port[]>(varKeys.map((k) => [k, []]));
  const getVarNodePorts = (node: SATNode, isLeft: boolean) => {
    if (node.isVariable()) {
      const parent = nodeOf(node.parent as SATNode);
      (varOutPorts.get(node.varID) as Port[]).push(parent.getInputPort(isLeft ? 0 : 1));
      return;
    }
    node.children().forEach((c, i) => getVarNodePorts(c, i === 0));
  };
  getVarNodePorts(root, true);

  for (const key of varKeys) {
    const outPorts = varOutPorts.get(key) as Port[];
    const list = variableNodes.get(key) as Node[];
    if (list.length === 1) {
      connected.push({ node: list[0], inputs: [], outputs: outPorts });
      continue;
    }
    connected.push({ node: list[0], inputs: [], outputs: [list[1].getInputPort(0)] });
    const n = list.length;
    for (let i = 1; i < n; i++) {
      const inputs = [list[i - 1].getOutputPort(0)];
      const outputs = i < n - 1 ? [list[i + 1].getInputPort(0), outPorts[i - 1]] : [outPorts[i], outPorts[i - 1]];
      connected.push({ node: list[i], inputs, outputs });
    }
  }

  const childPort = (child: SATNode): Port => {
    if (child.isVariable() && labelCount.get(child.varID) !== 0) {
      return nodeOf(child).getOutputPort(1);
    }
    return nodeOf(child).getOutputPort(0);
  };
  const parentPort = (node: SATNode, isLeft: boolean): Port => {
    if (node.isRoot()) return endNode.getInputPort(0);
    return nodeOf(node.parent as SATNode).getInputPort(isLeft ? 0 : 1);
  };
  const build = (node: SATNode, isLeft: boolean) => {
    if (node.isVariable()) {
      labelCount.set(node.varID, (labelCount.get(node.varID) as number) - 1);
      return;
    }
    const inPorts: Port[] = [];
    node.children().forEach((c, i) => {
      build(c, i === 0);
      inPorts.push(childPort(c));
    });
    connected.push({ node: nodeOf(node), inputs: inPorts, outputs: [parentPort(node, isLeft)] });
  };
  build(root, true);

  connected.push({ node: endNode, inputs: [nodeOf(root).getOutputPort(0)], outputs: [] });
  connected.push({ node: outputNode, inputs: [], outputs: [] });
  return new Configuration('problem', connected);
}
