import { checkArgument } from '../../utils/preconditions';
import { KeyMap } from '../../utils/keyed';
import { type ConnectedNode, Node, NodeType, Port } from './nodes';

/** A named circuit of nodes with port-to-port edges. Nodes keep insertion (topological) order. */
export class Configuration {
  private readonly nodes = new Map<number, Node>();
  private readonly edges = new KeyMap<Port, Port>();
  readonly input: Node;
  readonly output: Node;

  constructor(
    readonly name: string,
    connectedNodes: readonly ConnectedNode[],
  ) {
    let input: Node | undefined;
    let output: Node | undefined;
    for (const { node, inputs, outputs } of connectedNodes) {
      switch (node.type) {
        case NodeType.INPUT:
          checkArgument(input === undefined, 'Found more than one input node');
          input = node;
          break;
        case NodeType.OUTPUT:
          checkArgument(output === undefined, 'Found more than one output node');
          output = node;
          break;
        case NodeType.LABELLED:
          break;
      }
      checkArgument(!this.nodes.has(node.id), () => `Duplicate node id ${node.id}`);
      this.nodes.set(node.id, node);
      inputs.forEach((port, i) => this.putEdge(node.getInputPort(i), port));
      outputs.forEach((port, i) => this.putEdge(node.getOutputPort(i), port));
    }
    checkArgument(input !== undefined, 'Found no input node');
    checkArgument(output !== undefined, 'Found no output node');
    this.input = input;
    this.output = output;
  }

  private putEdge(from: Port, to: Port): void {
    checkArgument(!this.edges.has(from), () => `Duplicate edge from ${from}`);
    this.edges.set(from, to);
  }

  getNode(id: number): Node {
    const node = this.nodes.get(id);
    if (node === undefined) throw new Error(`No node ${id} in configuration ${this.name}`);
    return node;
  }

  getNodes(): Iterable<Node> {
    return this.nodes.values();
  }

  getPort(port: Port): Port {
    const p = this.edges.get(port);
    if (p === undefined) throw new Error(`Port ${port} is not connected in configuration ${this.name}`);
    return p;
  }
}
