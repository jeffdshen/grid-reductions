/** Node types of a parsed formula. Gate types double as the configuration node labels they produce. */
export enum SATNodeType {
  AND = 'AND',
  NOT = 'NOT',
  OR = 'OR',
  NAND = 'NAND',
  NOR = 'NOR',
  XOR = 'XOR',
  XNOR = 'XNOR',
  TRUE = 'TRUE',
  FALSE = 'FALSE',
  VAR = 'VAR',
}

const SYMBOLS: Partial<Record<SATNodeType, string>> = {
  [SATNodeType.AND]: '&&',
  [SATNodeType.OR]: '||',
  [SATNodeType.NAND]: '!&',
  [SATNodeType.NOR]: '!|',
  [SATNodeType.XOR]: '!=',
  [SATNodeType.XNOR]: '==',
};

/** Number of inputs of a gate (variables and constants have none). */
export function arity(type: SATNodeType): number {
  switch (type) {
    case SATNodeType.VAR:
    case SATNodeType.TRUE:
    case SATNodeType.FALSE:
      return 0;
    case SATNodeType.NOT:
      return 1;
    default:
      return 2;
  }
}

export class SATNode {
  parent: SATNode | null = null;
  leftChild: SATNode | null = null;
  rightChild: SATNode | null = null;

  constructor(
    readonly type: SATNodeType,
    readonly varID: string = '',
  ) {}

  static variable(varID: string): SATNode {
    return new SATNode(SATNodeType.VAR, varID);
  }

  /** A gate with the given children, which become its left and right children in order. */
  static gate(type: SATNodeType, ...children: SATNode[]): SATNode {
    if (children.length !== arity(type)) throw new Error(`${type} takes ${arity(type)} inputs, got ${children.length}`);
    const node = new SATNode(type);
    node.leftChild = children[0] ?? null;
    node.rightChild = children[1] ?? null;
    for (const c of children) c.parent = node;
    return node;
  }

  get left(): SATNode {
    if (this.leftChild === null) throw new Error(`${this.type} node has no left child`);
    return this.leftChild;
  }

  get right(): SATNode {
    if (this.rightChild === null) throw new Error(`${this.type} node has no right child`);
    return this.rightChild;
  }

  /** The children, in input port order. */
  children(): SATNode[] {
    const n = arity(this.type);
    return n === 0 ? [] : n === 1 ? [this.left] : [this.left, this.right];
  }

  isVariable(): boolean {
    return this.type === SATNodeType.VAR;
  }

  isRoot(): boolean {
    return this.parent === null;
  }

  toString(): string {
    switch (this.type) {
      case SATNodeType.VAR:
        return this.varID;
      case SATNodeType.TRUE:
        return 'true';
      case SATNodeType.FALSE:
        return 'false';
      case SATNodeType.NOT:
        return `!(${this.left})`;
      default:
        return `(${this.left} ${SYMBOLS[this.type]} ${this.right})`;
    }
  }
}
