import { Configuration } from '../../types/configuration/configuration';
import { type ConnectedNode, Node, NodeType, Port } from '../../types/configuration/nodes';
import { javaHashMapOrder } from '../../utils/javaHash';
import { SATNode, SATNodeType } from './satNode';
import { SATParseError, tokenizeSAT } from './satTokenizer';

/**
 * Parses a boolean formula into an expression tree. Binary operators are left-associative with
 * no precedence, so "a || b && c" is "(a || b) && c".
 */
export function parseSATExpression(expr: string): SATNode {
  const tokens = tokenizeSAT(expr);
  let pos = 0;
  const hasMore = () => pos < tokens.length;
  const next = () => tokens[pos++];

  const parseExpression = (): SATNode => {
    if (!hasMore()) throw new SATParseError('Expecting more tokens when parsing expression');
    return parseGate(parseSingleExpression());
  };
  const parseSingleExpression = (): SATNode => {
    if (!hasMore()) throw new SATParseError('Expecting more tokens when parsing single expression');
    const token = next();
    switch (token) {
      case '(':
        return parseExpression();
      case ')':
      case '&&':
      case '||':
        throw new SATParseError(`Invalid token ${token} when parsing expression`);
      case '!': {
        const child = parseSingleExpression();
        const notNode = new SATNode(SATNodeType.NOT);
        notNode.leftChild = child;
        child.parent = notNode;
        return notNode;
      }
      default:
        return SATNode.variable(token);
    }
  };
  const parseGate = (current: SATNode): SATNode => {
    if (!hasMore()) return current;
    const token = next();
    if (token === ')') return current;
    if (token !== '&&' && token !== '||') {
      throw new SATParseError(`Expecting && or || or ), got ${token}`);
    }
    const gate = new SATNode(token === '&&' ? SATNodeType.AND : SATNodeType.OR);
    gate.leftChild = current;
    current.parent = gate;
    const right = parseSingleExpression();
    right.parent = gate;
    gate.rightChild = right;
    return parseGate(gate);
  };
  const root = parseExpression();
  if (hasMore()) throw new SATParseError(`Unexpected token ${tokens[pos]}`);
  return root;
}

/**
 * Converts a formula to a configuration with VARIABLE, SPLIT, AND, OR, NOT and END nodes.
 * Node ids match the Java implementation (including its HashMap iteration order over variables).
 */
export function parseSAT(expr: string): Configuration {
  const root = parseSATExpression(expr);
  let id = 0;

  const counts = new Map<string, number>();
  const countVariables = (node: SATNode) => {
    switch (node.type) {
      case SATNodeType.AND:
      case SATNodeType.OR:
        countVariables(node.left);
        countVariables(node.right);
        break;
      case SATNodeType.NOT:
        countVariables(node.left);
        break;
      case SATNodeType.VAR:
        counts.set(node.varID, (counts.get(node.varID) ?? 0) + 1);
        break;
    }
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
    switch (node.type) {
      case SATNodeType.AND:
      case SATNodeType.OR:
        makeNodes(node.left);
        makeNodes(node.right);
        nodes.set(node, new Node(NodeType.LABELLED, node.type, id++, 2, 1));
        break;
      case SATNodeType.NOT:
        makeNodes(node.left);
        nodes.set(node, new Node(NodeType.LABELLED, 'NOT', id++, 1, 1));
        break;
      case SATNodeType.VAR: {
        const list = variableNodes.get(node.varID) as Node[];
        const idx = labelCount.get(node.varID) as number;
        nodes.set(node, list[Math.min(idx + 1, list.length - 1)]);
        labelCount.set(node.varID, idx + 1);
        break;
      }
    }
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
    switch (node.type) {
      case SATNodeType.AND:
      case SATNodeType.OR:
        getVarNodePorts(node.left, true);
        getVarNodePorts(node.right, false);
        break;
      case SATNodeType.NOT:
        getVarNodePorts(node.left, true);
        break;
      case SATNodeType.VAR: {
        const parent = nodeOf(node.parent as SATNode);
        (varOutPorts.get(node.varID) as Port[]).push(parent.getInputPort(isLeft ? 0 : 1));
        break;
      }
    }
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
    const inPorts: Port[] = [];
    switch (node.type) {
      case SATNodeType.AND:
      case SATNodeType.OR:
        build(node.left, true);
        inPorts.push(childPort(node.left));
        build(node.right, false);
        inPorts.push(childPort(node.right));
        break;
      case SATNodeType.NOT:
        build(node.left, true);
        inPorts.push(childPort(node.left));
        break;
      case SATNodeType.VAR:
        labelCount.set(node.varID, (labelCount.get(node.varID) as number) - 1);
        return;
    }
    connected.push({ node: nodeOf(node), inputs: inPorts, outputs: [parentPort(node, isLeft)] });
  };
  build(root, true);

  connected.push({ node: endNode, inputs: [nodeOf(root).getOutputPort(0)], outputs: [] });
  connected.push({ node: outputNode, inputs: [], outputs: [] });
  return new Configuration('problem', connected);
}
