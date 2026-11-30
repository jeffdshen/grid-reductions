import type { Cell } from '../../types/configuration/cells';
import type { CellConfiguration } from '../../types/configuration/cellConfiguration';
import { Direction } from '../../types/direction';
import { AllCellExpander, AreaCellExpander, type CellExpander, WireCellExpander } from './expander/cellExpander';

/** Inserts rows/columns between conflicting adjacent cells. */
export class GridExpander {
  private readonly area = new AreaCellExpander();
  private readonly wire = new WireCellExpander();
  private readonly all = new AllCellExpander();

  /** Last step of expansion; only call after everything else is done. */
  expandLast(grid: CellConfiguration): void {
    this.expandAxis(this.wire, grid, true);
    this.expandAxis(this.wire, grid, false);
  }

  expand(grid: CellConfiguration): void {
    this.expandAxis(this.area, grid, true);
    this.expandAxis(this.area, grid, false);
  }

  expandDouble(grid: CellConfiguration): void {
    this.expandAxis(this.all, grid, true);
    this.expandAxis(this.all, grid, false);
  }

  private expandAxis(ex: CellExpander, grid: CellConfiguration, isX: boolean): void {
    // flip the meaning of x and y if not isX
    const sizeX = isX ? grid.sizeX : grid.sizeY;
    const sizeY = isX ? grid.sizeY : grid.sizeX;
    const dir = isX ? Direction.getDirection(1, 0) : Direction.getDirection(0, 1);
    const get = (i: number, j: number) => (isX ? grid.getCellXY(i, j) : grid.getCellXY(j, i));
    const conflicts: boolean[] = new Array(Math.max(0, sizeX - 1)).fill(false);
    let count = 0;
    for (let i = 0; i < sizeX - 1; i++) {
      for (let j = 0; j < sizeY; j++) {
        if (ex.conflict(dir, get(i, j), get(i + 1, j))) {
          conflicts[i] = true;
          count++;
          break;
        }
      }
    }
    if (count === 0) return;
    // lines[i][j] is the cell at position j along the new line i
    const lines: Cell[][] = [];
    for (let i = 0; i < sizeX; i++) {
      const line: Cell[] = [];
      for (let j = 0; j < sizeY; j++) line.push(get(i, j));
      lines.push(line);
      if (i < conflicts.length && conflicts[i]) {
        const extra: Cell[] = [];
        for (let j = 0; j < sizeY; j++) extra.push(ex.expand(dir, get(i, j), get(i + 1, j)));
        lines.push(extra);
      }
    }
    if (isX) {
      grid.set(lines, sizeX + count, sizeY);
    } else {
      const cells: Cell[][] = [];
      for (let x = 0; x < sizeY; x++) cells.push(lines.map((line) => line[x]));
      grid.set(cells, sizeY, sizeX + count);
    }
  }
}
