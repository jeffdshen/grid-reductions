import { Direction } from '../direction';
import { checkArgument } from '../../utils/preconditions';

export enum CellType {
  EMPTY = 'EMPTY',
  WIRE = 'WIRE',
  TURN = 'TURN',
  CROSSOVER = 'CROSSOVER',
  NODE = 'NODE',
  PORT = 'PORT',
}

export interface Cell {
  readonly cellType: CellType;
  inputSize(): number;
  outputSize(): number;
  getInputDirections(): readonly Direction[];
  getOutputDirections(): readonly Direction[];
  getInputDirection(i: number): Direction;
  getOutputDirection(i: number): Direction;
  getName(): string;
  getId(): readonly number[];
  /** Key of the gadget variant implementing a node/port cell; undefined means the default variant. */
  getVariant(): string | undefined;
  isOutput(d: Direction): boolean;
  isInput(d: Direction): boolean;
  getPortNumber(d: Direction): number;
}

function unsupported(): never {
  throw new Error('Unsupported operation');
}

function outOfBounds(i: number): never {
  throw new RangeError(`Index ${i} out of bounds`);
}

/** Compares node ids (Java List<Integer>.equals). */
export function idEquals(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function idKey(id: readonly number[]): string {
  return id.join(',');
}

abstract class AbstractCell implements Cell {
  abstract readonly cellType: CellType;
  private readonly inputs: readonly Direction[];
  private readonly outputs: readonly Direction[];

  constructor(inputs: readonly Direction[], outputs: readonly Direction[]) {
    checkArgument(new Set(inputs).size === inputs.length, 'Duplicate input directions');
    checkArgument(new Set(outputs).size === outputs.length, 'Duplicate output directions');
    this.inputs = [...inputs];
    this.outputs = [...outputs];
  }

  inputSize(): number {
    return this.inputs.length;
  }

  outputSize(): number {
    return this.outputs.length;
  }

  getInputDirections(): readonly Direction[] {
    return this.inputs;
  }

  getOutputDirections(): readonly Direction[] {
    return this.outputs;
  }

  getInputDirection(i: number): Direction {
    if (i < 0 || i >= this.inputs.length) outOfBounds(i);
    return this.inputs[i];
  }

  getOutputDirection(i: number): Direction {
    if (i < 0 || i >= this.outputs.length) outOfBounds(i);
    return this.outputs[i];
  }

  getName(): string {
    return unsupported();
  }

  getId(): readonly number[] {
    return unsupported();
  }

  getVariant(): string | undefined {
    return unsupported();
  }

  isOutput(d: Direction): boolean {
    return this.outputs.includes(d);
  }

  isInput(d: Direction): boolean {
    return this.inputs.includes(d);
  }

  getPortNumber(_d: Direction): number {
    return unsupported();
  }
}

export class EmptyCell implements Cell {
  static readonly INSTANCE = new EmptyCell();
  readonly cellType = CellType.EMPTY;

  private constructor() {}

  static getInstance(): EmptyCell {
    return EmptyCell.INSTANCE;
  }

  inputSize(): number {
    return 0;
  }

  outputSize(): number {
    return 0;
  }

  getInputDirections(): readonly Direction[] {
    return [];
  }

  getOutputDirections(): readonly Direction[] {
    return [];
  }

  getInputDirection(i: number): Direction {
    return outOfBounds(i);
  }

  getOutputDirection(i: number): Direction {
    return outOfBounds(i);
  }

  getName(): string {
    return unsupported();
  }

  getId(): readonly number[] {
    return unsupported();
  }

  getVariant(): string | undefined {
    return unsupported();
  }

  isOutput(): boolean {
    return false;
  }

  isInput(): boolean {
    return false;
  }

  getPortNumber(): number {
    return unsupported();
  }
}

export class WireCell extends AbstractCell {
  readonly cellType = CellType.WIRE;
  private static readonly WIRES = Direction.values().map((d) => new WireCell(d));

  private constructor(d: Direction) {
    super([d.opposite()], [d]);
  }

  static getWire(d: Direction): WireCell {
    return WireCell.WIRES[d.ordinal];
  }
}

export class TurnCell extends AbstractCell {
  readonly cellType = CellType.TURN;

  constructor(input: Direction, output: Direction) {
    super([input], [output]);
    checkArgument(input !== output);
    checkArgument(input.opposite() !== output);
  }
}

/** A crossover whose outputs point in d1 and d2 (inputs are their opposites). */
export class CrossoverCell extends AbstractCell {
  readonly cellType = CellType.CROSSOVER;

  constructor(d1: Direction, d2: Direction) {
    super([d1.opposite(), d2.opposite()], [d1, d2]);
    checkArgument(d1 !== d2);
    checkArgument(d1.opposite() !== d2);
  }
}

export class NodeCell implements Cell {
  readonly cellType = CellType.NODE;
  private readonly id: readonly number[];

  constructor(
    private readonly name: string,
    id: readonly number[],
    private readonly variant?: string,
  ) {
    this.id = [...id];
  }

  inputSize(): number {
    return 0;
  }

  outputSize(): number {
    return 0;
  }

  getInputDirections(): readonly Direction[] {
    return [];
  }

  getOutputDirections(): readonly Direction[] {
    return [];
  }

  getInputDirection(i: number): Direction {
    return outOfBounds(i);
  }

  getOutputDirection(i: number): Direction {
    return outOfBounds(i);
  }

  getName(): string {
    return this.name;
  }

  getId(): readonly number[] {
    return this.id;
  }

  getVariant(): string | undefined {
    return this.variant;
  }

  isOutput(): boolean {
    return false;
  }

  isInput(): boolean {
    return false;
  }

  getPortNumber(): number {
    return unsupported();
  }
}

export class PortCell extends AbstractCell {
  readonly cellType = CellType.PORT;
  private readonly id: readonly number[];
  private readonly ports: Map<Direction, number>;

  constructor(
    private readonly name: string,
    id: readonly number[],
    inputs: readonly Direction[],
    outputs: readonly Direction[],
    ports: Map<Direction, number>,
    private readonly variant?: string,
  ) {
    super(inputs, outputs);
    this.id = [...id];
    this.ports = new Map(ports);
  }

  getName(): string {
    return this.name;
  }

  getId(): readonly number[] {
    return this.id;
  }

  getVariant(): string | undefined {
    return this.variant;
  }

  getPortNumber(d: Direction): number {
    const n = this.ports.get(d);
    if (n === undefined) throw new Error(`No port in direction ${d}`);
    return n;
  }
}
