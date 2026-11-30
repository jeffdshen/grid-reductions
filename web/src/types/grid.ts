import { checkArgument } from '../utils/preconditions';
import { Location } from './location';

export interface Grid<E> {
  isValid(loc: Location): boolean;
  isValidXY(x: number, y: number): boolean;
  getCell(loc: Location): E;
  getCellXY(x: number, y: number): E;
  readonly sizeX: number;
  readonly sizeY: number;
}

/** Column-major grid (cells[x][y]) matching the Java MutableGrid. */
export class MutableGrid<E> implements Grid<E> {
  private cells: E[][];
  private _sizeX: number;
  private _sizeY: number;

  constructor(
    private readonly background: E,
    initialSizeX: number,
    initialSizeY: number,
  ) {
    this.cells = MutableGrid.fill(background, initialSizeX, initialSizeY);
    this._sizeX = initialSizeX;
    this._sizeY = initialSizeY;
  }

  get sizeX(): number {
    return this._sizeX;
  }

  get sizeY(): number {
    return this._sizeY;
  }

  getBackground(): E {
    return this.background;
  }

  set(cells: E[][], sizeX: number, sizeY: number): void {
    this.cells = cells;
    this._sizeX = sizeX;
    this._sizeY = sizeY;
  }

  resize(x: number, y: number, background: E = this.background): void {
    checkArgument(x >= this._sizeX);
    checkArgument(y >= this._sizeY);
    const newCells = MutableGrid.fill(background, x, y);
    MutableGrid.putInto(newCells, this, 0, 0);
    this.set(newCells, x, y);
  }

  /** Grows the grid by 2x and 2y, placing the old grid at offset (x + 1, y + 1) as the Java code does. */
  expand(x: number, y: number): void {
    const newGrid = new MutableGrid<E>(this.background, this._sizeX + 2 * x, this._sizeY + 2 * y);
    newGrid.putGrid(this, x + 1, y + 1);
    this.set(newGrid.cells, newGrid.sizeX, newGrid.sizeY);
  }

  isValid(loc: Location): boolean {
    return this.isValidXY(loc.x, loc.y);
  }

  isValidXY(x: number, y: number): boolean {
    return x >= 0 && x < this._sizeX && y >= 0 && y < this._sizeY;
  }

  getCell(loc: Location): E {
    return this.getCellXY(loc.x, loc.y);
  }

  getCellXY(x: number, y: number): E {
    const col = this.cells[x];
    if (col === undefined || y < 0 || y >= this._sizeY) {
      throw new RangeError(`Index (${x}, ${y}) out of bounds for grid ${this._sizeX}x${this._sizeY}`);
    }
    return col[y];
  }

  putGrid(grid: Grid<E>, x: number, y: number): void;
  putGrid(grid: Grid<E>, loc: Location): void;
  putGrid(grid: Grid<E>, a: number | Location, b?: number): void {
    if (a instanceof Location) MutableGrid.putInto(this.cells, grid, a.x, a.y);
    else MutableGrid.putInto(this.cells, grid, a, b as number);
  }

  put(cell: E, x: number, y: number): void;
  put(cell: E, loc: Location): void;
  put(cell: E, a: number | Location, b?: number): void {
    const x = a instanceof Location ? a.x : a;
    const y = a instanceof Location ? a.y : (b as number);
    if (!this.isValidXY(x, y)) {
      throw new RangeError(`Index (${x}, ${y}) out of bounds for grid ${this._sizeX}x${this._sizeY}`);
    }
    this.cells[x][y] = cell;
  }

  private static fill<E>(original: E, x: number, y: number): E[][] {
    const cells: E[][] = new Array(x);
    for (let i = 0; i < x; i++) {
      cells[i] = new Array<E>(y).fill(original);
    }
    return cells;
  }

  private static putInto<E>(cells: E[][], grid: Grid<E>, x: number, y: number): void {
    for (let i = 0; i < grid.sizeX; i++) {
      for (let j = 0; j < grid.sizeY; j++) {
        cells[x + i][y + j] = grid.getCellXY(i, j);
      }
    }
  }
}

export class SubGrid<E> implements Grid<E> {
  constructor(
    private readonly grid: Grid<E>,
    private readonly start: Location,
    readonly sizeX: number,
    readonly sizeY: number,
  ) {}

  isValid(loc: Location): boolean {
    return this.isValidXY(loc.x, loc.y);
  }

  isValidXY(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.sizeX && y < this.sizeY;
  }

  getCell(loc: Location): E {
    return this.getCellXY(loc.x, loc.y);
  }

  getCellXY(x: number, y: number): E {
    return this.grid.getCellXY(x + this.start.x, y + this.start.y);
  }
}
