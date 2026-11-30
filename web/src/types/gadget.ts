import { checkArgument } from '../utils/preconditions';
import { KeyMap } from '../utils/keyed';
import type { Direction } from './direction';
import type { Grid } from './grid';
import { Location } from './location';
import { Side } from './side';

/** An immutable gadget: a grid of strings plus ordered input/output sides. cells[x][y]. */
export class Gadget implements Grid<string> {
  readonly sizeX: number;
  readonly sizeY: number;
  private readonly inputMap: KeyMap<Side, number>;
  private readonly outputMap: KeyMap<Side, number>;
  private _key?: string;

  constructor(
    readonly name: string,
    private readonly cells: string[][],
    private readonly inputList: readonly Side[],
    private readonly outputList: readonly Side[],
  ) {
    checkArgument(cells.length > 0);
    checkArgument(cells[0].length > 0);
    this.sizeX = cells.length;
    this.sizeY = cells[0].length;
    this.inputMap = Gadget.indexMap(inputList);
    this.outputMap = Gadget.indexMap(outputList);
  }

  private static indexMap(sides: readonly Side[]): KeyMap<Side, number> {
    const map = new KeyMap<Side, number>();
    sides.forEach((s, i) => {
      checkArgument(!map.has(s), () => `Duplicate side ${s}`);
      map.set(s, i);
    });
    return map;
  }

  isValid(loc: Location): boolean {
    return this.isValidXY(loc.x, loc.y);
  }

  isValidXY(x: number, y: number): boolean {
    return x >= 0 && x < this.sizeX && y >= 0 && y < this.sizeY;
  }

  getCell(loc: Location): string {
    return this.cells[loc.x][loc.y];
  }

  getCellXY(x: number, y: number): string {
    return this.cells[x][y];
  }

  getInputSize(): number {
    return this.inputList.length;
  }

  getOutputSize(): number {
    return this.outputList.length;
  }

  isInput(side: Side): boolean;
  isInput(loc: Location, dir: Direction): boolean;
  isInput(a: Side | Location, dir?: Direction): boolean {
    return this.inputMap.has(a instanceof Side ? a : new Side(a, dir as Direction));
  }

  isOutput(side: Side): boolean;
  isOutput(loc: Location, dir: Direction): boolean;
  isOutput(a: Side | Location, dir?: Direction): boolean {
    return this.outputMap.has(a instanceof Side ? a : new Side(a, dir as Direction));
  }

  getInputNumber(side: Side): number {
    const n = this.inputMap.get(side);
    if (n === undefined) throw new Error(`Not an input: ${side}`);
    return n;
  }

  getOutputNumber(side: Side): number {
    const n = this.outputMap.get(side);
    if (n === undefined) throw new Error(`Not an output: ${side}`);
    return n;
  }

  getInputs(): readonly Side[] {
    return this.inputList;
  }

  getOutputs(): readonly Side[] {
    return this.outputList;
  }

  getInput(i: number): Side {
    return this.inputList[i];
  }

  getOutput(i: number): Side {
    return this.outputList[i];
  }

  /** Value-equality key (name, inputs, outputs and cells), like Gadget.equals in Java. */
  key(): string {
    if (this._key === undefined) {
      this._key = JSON.stringify([
        this.name,
        this.inputList.map((s) => s.key()),
        this.outputList.map((s) => s.key()),
        this.cells,
      ]);
    }
    return this._key;
  }

  equals(o: unknown): boolean {
    return o instanceof Gadget && o.key() === this.key();
  }

  toString(): string {
    const rows: string[] = [];
    for (let y = 0; y < this.sizeY; y++) {
      const row: string[] = [];
      for (let x = 0; x < this.sizeX; x++) row.push(this.cells[x][y]);
      rows.push(row.join(' '));
    }
    return `Gadget(${this.name}, ${this.sizeX}x${this.sizeY})\n${rows.join('\n')}`;
  }
}
