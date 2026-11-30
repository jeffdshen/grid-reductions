import { type Grid, MutableGrid } from '../types/grid';
import { splitLines, splitWhitespace } from './text';

/** Parses a whitespace-separated grid of strings; the row length is taken from the last line. */
export function parseStringGrid(text: string): Grid<string> {
  const list = splitLines(text).map(splitWhitespace);
  const x = list.length === 0 ? 0 : list[list.length - 1].length;
  const y = list.length;
  const grid = new MutableGrid<string>('', x, y);
  for (let i = 0; i < x; i++) {
    for (let j = 0; j < y; j++) {
      if (list[j].length > i) grid.put(list[j][i], i, j);
    }
  }
  return grid;
}

export function writeStringGrid(grid: Grid<string>): string {
  const rows: string[] = [];
  for (let y = 0; y < grid.sizeY; y++) {
    const row: string[] = [];
    for (let x = 0; x < grid.sizeX; x++) row.push(grid.getCellXY(x, y));
    rows.push(row.join(' '));
  }
  return rows.join('\n') + '\n';
}
