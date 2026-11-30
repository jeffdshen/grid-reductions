import { Direction } from '../types/direction';
import { Gadget } from '../types/gadget';
import { Location } from '../types/location';
import { Side } from '../types/side';
import { ParseError, parseIntStrict, splitLines, splitWhitespace } from './text';

/**
 * Parses the gadget text format:
 * line 1: name; line 2: "width height"; then height + 2 rows of width + 2 whitespace-separated tokens.
 * Boundary tokens are "_", "I_n" (input n) or "O_n" (output n).
 */
export function parseGadget(text: string, id = 'gadget'): Gadget {
  const lines = splitLines(text);
  const fail = (m: string): never => {
    throw new ParseError(id, m);
  };
  if (lines.length < 2) fail('Missing name or dimensions');
  const name = lines[0].trim();
  const dims = splitWhitespace(lines[1]);
  if (dims.length < 2) fail(`Not enough dimensions specified - found ${dims.length}, expected 2.`);
  const width = parseIntStrict(dims[0], 'width');
  const height = parseIntStrict(dims[1], 'height');
  const inBounds = (x: number, y: number) => 0 <= x && x < width && 0 <= y && y < height;
  const cells: string[][] = Array.from({ length: width }, () => new Array<string>(height));
  const inputs = new Map<number, Side>();
  const outputs = new Map<number, Side>();

  const parseBoundaryCell = (s: string, x: number, y: number) => {
    if (s === '_') return;
    const isInput = s.startsWith('I_');
    if (!isInput && !s.startsWith('O_')) fail(`Unrecognized boundary cell: "${s}"`);
    const map = isInput ? inputs : outputs;
    const port = parseIntStrict(s.substring(2), 'port number');
    if (map.has(port)) fail(`Duplicate ${isInput ? 'input' : 'output'} number ${port}`);
    const loc = new Location(x, y);
    for (const dir of Direction.values()) {
      const adj = loc.add(dir);
      if (inBounds(adj.x, adj.y)) {
        map.set(port, new Side(loc, dir).opposite());
        return;
      }
    }
    fail(`${isInput ? 'Input' : 'Output'} cell at (${x + 1}, ${y + 1}) not adjacent: "${s}"`);
  };

  for (let i = 0; i < height + 2; i++) {
    const s = lines[i + 2];
    if (s === undefined) fail(`Not enough rows - found ${i}`);
    const row = splitWhitespace(s);
    if (row.length < width + 2) {
      fail(`Not enough columns in row ${i} - found ${row.length}, expected ${width + 2}`);
    }
    for (let j = 0; j < width + 2; j++) {
      const cell = row[j];
      if (inBounds(j - 1, i - 1)) cells[j - 1][i - 1] = cell;
      else parseBoundaryCell(cell, j - 1, i - 1);
    }
  }

  const toList = (map: Map<number, Side>, what: string): Side[] => {
    const max = map.size === 0 ? -1 : Math.max(...map.keys());
    const list: Side[] = [];
    for (let i = 0; i <= max; i++) {
      const side = map.get(i);
      if (side === undefined) fail(`Missing ${what} number ${i}`);
      list.push(side as Side);
    }
    return list;
  };
  return new Gadget(name, cells, toList(inputs, 'input'), toList(outputs, 'output'));
}

export function writeGadget(g: Gadget): string {
  const out: string[][] = Array.from({ length: g.sizeY + 2 }, () => new Array<string>(g.sizeX + 2).fill('_'));
  for (let x = 0; x < g.sizeX; x++) {
    for (let y = 0; y < g.sizeY; y++) out[y + 1][x + 1] = g.getCellXY(x, y);
  }
  g.getInputs().forEach((side, i) => {
    const loc = side.opposite().location;
    out[loc.y + 1][loc.x + 1] = `I_${i}`;
  });
  g.getOutputs().forEach((side, i) => {
    const loc = side.opposite().location;
    out[loc.y + 1][loc.x + 1] = `O_${i}`;
  });
  return [g.name, `${g.sizeX} ${g.sizeY}`, ...out.map((r) => r.join(' '))].join('\n') + '\n';
}
