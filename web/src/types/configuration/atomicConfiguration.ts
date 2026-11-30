import { IllegalStateError } from '../../utils/preconditions';
import type { Configuration } from './configuration';
import { AtomicNode, AtomicPort, Node, NodeType, Port } from './nodes';

/** A problem configuration plus the substitutions needed to expand it into atomic (gadget) nodes. */
export class AtomicConfiguration {
  private readonly subs = new Map<string, Configuration>();
  private readonly atoms: ReadonlySet<string>;

  constructor(
    private readonly config: Configuration,
    subs: Iterable<Configuration>,
    atoms: Iterable<string>,
  ) {
    for (const conf of subs) {
      if (this.subs.has(conf.name)) throw new Error(`Duplicate substitution ${conf.name}`);
      this.subs.set(conf.name, conf);
    }
    this.atoms = new Set(atoms);
  }

  get name(): string {
    return this.config.name;
  }

  private sub(name: string): Configuration {
    const c = this.subs.get(name);
    if (c === undefined) throw new IllegalStateError(`No substitution found for gadget: ${name}`);
    return c;
  }

  getNode(context: readonly number[], id: number): AtomicNode {
    let cur = this.config;
    for (const node of context) {
      cur = this.sub(cur.getNode(node).name);
    }
    return new AtomicNode(context, cur.getNode(id));
  }

  /** Atomic nodes in depth-first topological order. */
  *getNodes(): Generator<AtomicNode> {
    yield* this.iterate(this.config, []);
  }

  private *iterate(config: Configuration, context: number[]): Generator<AtomicNode> {
    for (const node of config.getNodes()) {
      // Like the Java iterator, nodes after the OUTPUT node are never visited.
      if (node.type === NodeType.OUTPUT) return;
      if (node.type !== NodeType.LABELLED) continue;
      if (this.atoms.has(node.name)) {
        yield new AtomicNode(context, node);
        continue;
      }
      context.push(node.id);
      yield* this.iterate(this.sub(node.name), context);
      context.pop();
    }
  }

  getConnectingPort(port: AtomicPort): AtomicPort {
    const configStack: Configuration[] = [this.config];
    const nodeStack: Node[] = [];
    const context: number[] = [];
    for (const node of port.context) {
      nodeStack.push(configStack[configStack.length - 1].getNode(node));
      configStack.push(this.sub(nodeStack[nodeStack.length - 1].name));
      context.push(node);
    }
    let curConfig = configStack[configStack.length - 1];
    let curPort: Port = curConfig.getPort(port.port);
    while (curConfig.getNode(curPort.id).type !== NodeType.LABELLED) {
      if (context.length === 0) {
        return new AtomicPort(context, curPort);
      }
      configStack.pop();
      curConfig = configStack[configStack.length - 1];
      const curNode = nodeStack[nodeStack.length - 1];
      curPort = curPort.isInput() ? curNode.getOutputPort(curPort.portNumber) : curNode.getInputPort(curPort.portNumber);
      curPort = curConfig.getPort(curPort);
      nodeStack.pop();
      context.pop();
    }
    while (this.subs.has(curConfig.getNode(curPort.id).name) && !this.atoms.has(curConfig.getNode(curPort.id).name)) {
      context.push(curPort.id);
      const subNode = curConfig.getNode(curPort.id);
      nodeStack.push(subNode);
      curConfig = this.sub(subNode.name);
      if (curPort.isInput()) {
        curPort = curConfig.input.getOutputPort(curPort.portNumber);
      } else {
        curPort = curConfig.output.getInputPort(curPort.portNumber);
      }
      curPort = curConfig.getPort(curPort);
      configStack.push(curConfig);
    }
    return new AtomicPort(context, curPort);
  }

  getInput(): AtomicNode {
    return new AtomicNode([], this.config.input);
  }

  getOutput(): AtomicNode {
    return new AtomicNode([], this.config.output);
  }
}
