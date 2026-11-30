export enum SATNodeType {
  AND = 'AND',
  NOT = 'NOT',
  OR = 'OR',
  VAR = 'VAR',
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

  get left(): SATNode {
    if (this.leftChild === null) throw new Error(`${this.type} node has no left child`);
    return this.leftChild;
  }

  get right(): SATNode {
    if (this.rightChild === null) throw new Error(`${this.type} node has no right child`);
    return this.rightChild;
  }

  isVariable(): boolean {
    return this.type === SATNodeType.VAR;
  }

  isRoot(): boolean {
    return this.parent === null;
  }

  toString(): string {
    switch (this.type) {
      case SATNodeType.AND:
        return `(${this.left} && ${this.right})`;
      case SATNodeType.OR:
        return `(${this.left} || ${this.right})`;
      case SATNodeType.NOT:
        return `!(${this.left})`;
      case SATNodeType.VAR:
        return this.varID;
    }
  }
}
