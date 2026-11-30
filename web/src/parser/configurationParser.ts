import { Configuration } from '../types/configuration/configuration';
import { type ConnectedNode, Node, NodeType, Port } from '../types/configuration/nodes';
import { ParseError, parseIntStrict, splitLines, splitWhitespace } from './text';

/**
 * Parses the configuration text format:
 *   name
 *   node <id> <NAME> <#inputs> <#outputs>
 *   input <id> <#ports>
 *   output <id> <#ports>
 *   <id> (<toId>,<toPort>) ...     (the i-th tuple is output port i; lines must be in topological order)
 * Node order in the resulting configuration is the order of the connection lines, then the output node.
 */
export function parseConfiguration(text: string, id = 'configuration'): Configuration {
  const fail = (m: string): never => {
    throw new ParseError(id, m);
  };
  const lines = splitLines(text);
  if (lines.length === 0) fail('Empty configuration');
  const cfgName = lines[0].trim();
  let hasInput = false;
  let hasOutput = false;
  let outputId = 0;
  const nodes = new Map<number, Node>();
  const inputs = new Map<number, (Port | null)[]>();
  const visited = new Set<number>();
  const connected: { node: Node; inputs: (Port | null)[]; outputs: Port[] }[] = [];
  const getNode = (n: number): Node => nodes.get(n) ?? fail(`Unknown node ${n}`);

  for (const line of lines.slice(1)) {
    if (line.trim().length === 0) continue;
    const tokens = splitWhitespace(line);
    if (tokens[0] === 'node') {
      if (tokens.length !== 5) fail(`Malformed node line: "${line}"`);
      const nodeId = parseIntStrict(tokens[1]);
      const numInputs = parseIntStrict(tokens[3]);
      nodes.set(nodeId, new Node(NodeType.LABELLED, tokens[2], nodeId, numInputs, parseIntStrict(tokens[4])));
      inputs.set(nodeId, new Array<Port | null>(numInputs).fill(null));
    } else if (tokens[0] === 'input') {
      if (hasInput) fail('Found more than one input node');
      const nodeId = parseIntStrict(tokens[1]);
      nodes.set(nodeId, new Node(NodeType.INPUT, '', nodeId, 0, parseIntStrict(tokens[2])));
      inputs.set(nodeId, []);
      hasInput = true;
    } else if (tokens[0] === 'output') {
      if (hasOutput) fail('Found more than one output node');
      const nodeId = parseIntStrict(tokens[1]);
      const numPorts = parseIntStrict(tokens[2]);
      nodes.set(nodeId, new Node(NodeType.OUTPUT, '', nodeId, numPorts, 0));
      inputs.set(nodeId, new Array<Port | null>(numPorts).fill(null));
      outputId = nodeId;
      hasOutput = true;
    } else {
      const nodeId = parseIntStrict(tokens[0], 'node id');
      const node = getNode(nodeId);
      const outputPorts: Port[] = [];
      for (let i = 1; i < tokens.length; i++) {
        const info = tokens[i].replace(/[()]/g, '').split(',');
        if (info.length !== 2) fail(`Malformed connection "${tokens[i]}"`);
        const outId = parseIntStrict(info[0]);
        const portNum = parseIntStrict(info[1]);
        if (visited.has(outId)) fail(`Connection lines are not in topological order (node ${outId})`);
        outputPorts.push(getNode(outId).getInputPort(portNum));
        (inputs.get(outId) as (Port | null)[])[portNum] = node.getOutputPort(i - 1);
      }
      if (outputPorts.length !== node.outputSize()) {
        fail(`Node ${nodeId} has ${node.outputSize()} outputs but ${outputPorts.length} connections`);
      }
      connected.push({ node, inputs: inputs.get(nodeId) as (Port | null)[], outputs: outputPorts });
      visited.add(nodeId);
    }
  }
  if (!hasOutput && !hasInput) fail('No input or output node');
  if (!visited.has(outputId)) {
    connected.push({ node: getNode(outputId), inputs: inputs.get(outputId) as (Port | null)[], outputs: [] });
  }
  for (const c of connected) {
    c.inputs.forEach((p, i) => {
      if (p === null) fail(`Input port ${i} of node ${c.node.id} is not connected`);
    });
  }
  return new Configuration(cfgName, connected as ConnectedNode[]);
}

export function writeConfiguration(config: Configuration): string {
  const lines = [config.name];
  for (const node of config.getNodes()) {
    if (node.type === NodeType.INPUT) lines.push(`input ${node.id} ${node.outputSize()}`);
    else if (node.type === NodeType.OUTPUT) lines.push(`output ${node.id} ${node.inputSize()}`);
    else lines.push(`node ${node.id} ${node.name} ${node.inputSize()} ${node.outputSize()}`);
  }
  for (const node of config.getNodes()) {
    if (node.type === NodeType.OUTPUT) continue;
    const outs = node.outputPorts.map((p) => {
      const to = config.getPort(p);
      return `(${to.id},${to.portNumber})`;
    });
    lines.push([String(node.id), ...outs].join(' '));
  }
  return lines.join('\n') + '\n';
}
