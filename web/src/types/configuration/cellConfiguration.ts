import { Direction } from '../direction';
import { MutableGrid } from '../grid';
import type { Location } from '../location';
import type { Side } from '../side';
import { type Cell, CellType, EmptyCell, PortCell } from './cells';

export class CellConfiguration extends MutableGrid<Cell> {
  constructor(sizeX: number, sizeY: number);
  constructor(background: Cell, sizeX: number, sizeY: number);
  constructor(a: Cell | number, b: number, c?: number) {
    if (typeof a === 'number') super(EmptyCell.getInstance(), a, b);
    else super(a, b, c as number);
  }

  isEmpty(x: number, y: number, loc: Location): boolean {
    for (let i = 0; i < x; i++) {
      for (let j = 0; j < y; j++) {
        if (this.getCellXY(loc.x + i, loc.y + j).cellType !== CellType.EMPTY) {
          return false;
        }
      }
    }
    return true;
  }

  /** Turns the node/port cell at s into a port cell with an additional port on side s. */
  putPort(s: Side, isInput: boolean, port: number): void {
    const c = this.getCell(s.location);
    let inputs = c.getInputDirections();
    let outputs = c.getOutputDirections();
    const ports = new Map<Direction, number>();
    for (const d of inputs) ports.set(d, c.getPortNumber(d));
    for (const d of outputs) ports.set(d, c.getPortNumber(d));
    if (ports.has(s.direction)) throw new Error(`Duplicate port at ${s}`);
    if (isInput) inputs = [...inputs, s.direction];
    else outputs = [...outputs, s.direction];
    ports.set(s.direction, port);
    this.put(new PortCell(c.getName(), c.getId(), inputs, outputs, ports, c.getVariant()), s.location);
  }

  copy(): CellConfiguration {
    const c = new CellConfiguration(this.getBackground(), this.sizeX, this.sizeY);
    c.putGrid(this, 0, 0);
    return c;
  }

  toString(): string {
    const { sizeX, sizeY } = this;
    const grid: string[][] = Array.from({ length: sizeY * 3 }, () => new Array<string>(sizeX * 3).fill(' '));
    const arrows = new Map<Direction, string>([
      [Direction.NORTH, '^'],
      [Direction.SOUTH, 'V'],
      [Direction.EAST, '>'],
      [Direction.WEST, '<'],
    ]);
    for (let i = 0; i < sizeX; i++) {
      for (let j = 0; j < sizeY; j++) {
        const cell = this.getCellXY(i, j);
        const x = i * 3 + 1;
        const y = j * 3 + 1;
        grid[y][x] = cell.cellType.charAt(0);
        for (const dir of Direction.values()) {
          let flow: Direction | undefined;
          if (cell.isInput(dir)) flow = dir.opposite();
          if (cell.isOutput(dir)) flow = dir;
          grid[y + dir.y][x + dir.x] = flow ? (arrows.get(flow) as string) : ' ';
        }
      }
    }
    return grid.map((row) => row.join('')).join('\n');
  }
}
