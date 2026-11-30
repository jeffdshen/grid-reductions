export enum NodeType {
  INPUT = 'INPUT',
  OUTPUT = 'OUTPUT',
  LABELLED = 'LABELLED',
}

export class Port {
  constructor(
    readonly id: number,
    readonly input: boolean,
    readonly portNumber: number,
  ) {}

  isInput(): boolean {
    return this.input;
  }

  equals(o: unknown): boolean {
    return o instanceof Port && o.id === this.id && o.input === this.input && o.portNumber === this.portNumber;
  }

  key(): string {
    return `${this.id},${this.input ? 1 : 0},${this.portNumber}`;
  }

  toString(): string {
    return `Port[id=${this.id},input=${this.input},port=${this.portNumber}]`;
  }
}

export class Node {
  readonly inputPorts: readonly Port[];
  readonly outputPorts: readonly Port[];

  constructor(
    readonly type: NodeType,
    readonly name: string,
    readonly id: number,
    inputs: number,
    outputs: number,
  ) {
    this.inputPorts = Array.from({ length: inputs }, (_, i) => new Port(id, true, i));
    this.outputPorts = Array.from({ length: outputs }, (_, i) => new Port(id, false, i));
  }

  getInputPort(i: number): Port {
    const p = this.inputPorts[i];
    if (p === undefined) throw new RangeError(`Node ${this.name} has no input port ${i}`);
    return p;
  }

  getOutputPort(i: number): Port {
    const p = this.outputPorts[i];
    if (p === undefined) throw new RangeError(`Node ${this.name} has no output port ${i}`);
    return p;
  }

  inputSize(): number {
    return this.inputPorts.length;
  }

  outputSize(): number {
    return this.outputPorts.length;
  }

  toString(): string {
    return `Node[name=${this.name},id=${this.id},type=${this.type}]`;
  }
}

export interface ConnectedNode {
  node: Node;
  inputs: Port[];
  outputs: Port[];
}

/** A node within nested substitutions; id = context + node id. */
export class AtomicNode {
  readonly context: readonly number[];
  readonly id: readonly number[];

  constructor(
    context: readonly number[],
    readonly node: Node,
  ) {
    this.context = [...context];
    this.id = [...context, node.id];
  }

  getInputPort(i: number): AtomicPort {
    return new AtomicPort(this.context, this.node.getInputPort(i));
  }

  getOutputPort(i: number): AtomicPort {
    return new AtomicPort(this.context, this.node.getOutputPort(i));
  }

  inputSize(): number {
    return this.node.inputSize();
  }

  outputSize(): number {
    return this.node.outputSize();
  }

  getName(): string {
    return this.node.name;
  }

  getType(): NodeType {
    return this.node.type;
  }

  toString(): string {
    return `AtomicNode[context=${this.context},node=${this.node}]`;
  }
}

export class AtomicPort {
  readonly context: readonly number[];
  readonly id: readonly number[];

  constructor(
    context: readonly number[],
    readonly port: Port,
  ) {
    this.context = [...context];
    this.id = [...context, port.id];
  }

  toString(): string {
    return `AtomicPort[context=${this.context},port=${this.port}]`;
  }
}
