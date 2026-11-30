import { Direction } from '../types/direction';
import { MutableGrid, type Grid, SubGrid } from '../types/grid';
import { Location } from '../types/location';
import {
  type Cell,
  CellType,
  CrossoverCell,
  EmptyCell,
  NodeCell,
  PortCell,
  TurnCell,
  WireCell,
} from '../types/configuration/cells';
import { CellConfiguration } from '../types/configuration/cellConfiguration';
import { ParseError, parseIntStrict, splitLines, splitWhitespace } from './text';

/*
 * Layout format: a count of macros, then "NODE <macro> <name> <id...> [variant]" lines, then "sizeX sizeY",
 * then 3*sizeY rows of 3*sizeX tokens. Each cell is a 3x3 block: the center is E/W/T/C or N<macro>/P<macro>,
 * and the four edge-adjacent tokens give flow arrows (^ > V <), repeated (index + 1) times, with a port
 * number suffix for port cells. The optional variant (e.g. r90, t0, compact/r180) names the gadget variant
 * implementing the node; layouts without it (e.g. from the Java version) use each gadget's default variant.
 */

const ENCODING: [CellType, string][] = [
  [CellType.EMPTY, 'E'],
  [CellType.WIRE, 'W'],
  [CellType.TURN, 'T'],
  [CellType.CROSSOVER, 'C'],
  [CellType.NODE, 'N'],
  [CellType.PORT, 'P'],
];
const TYPE_TO_CODE = new Map(ENCODING);
const CODE_TO_TYPE = new Map(ENCODING.map(([t, s]) => [s, t]));
const WIRING = new Map<Direction, string>([
  [Direction.NORTH, '^'],
  [Direction.EAST, '>'],
  [Direction.SOUTH, 'V'],
  [Direction.WEST, '<'],
]);

const sym = (d: Direction) => WIRING.get(d) as string;
const inputSymbol = (d: Direction, n = 0) => sym(d.opposite()).repeat(n + 1);
const outputSymbol = (d: Direction, n = 0) => sym(d).repeat(n + 1);

function requiresMacro(type: CellType): boolean {
  return type === CellType.NODE || type === CellType.PORT;
}

function encodeNode(cell: Cell): string {
  const variant = cell.getVariant();
  return [cell.getName(), ...cell.getId(), ...(variant === undefined ? [] : [variant])].join(' ');
}

function encodeCell(macro: string | null, cell: Cell): MutableGrid<string> {
  const grid = new MutableGrid<string>('_', 3, 3);
  const center = new Location(1, 1);
  const code = TYPE_TO_CODE.get(cell.cellType) as string;
  switch (cell.cellType) {
    case CellType.EMPTY:
      grid.put(code, center);
      break;
    case CellType.WIRE:
    case CellType.TURN:
    case CellType.CROSSOVER:
      grid.put(code, center);
      cell.getInputDirections().forEach((d, i) => grid.put(inputSymbol(d, i), center.add(d)));
      cell.getOutputDirections().forEach((d, i) => grid.put(outputSymbol(d, i), center.add(d)));
      break;
    case CellType.NODE:
      grid.put(code + macro, center);
      break;
    case CellType.PORT:
      grid.put(code + macro, center);
      cell
        .getInputDirections()
        .forEach((d, i) => grid.put(inputSymbol(d, i) + cell.getPortNumber(d), center.add(d)));
      cell
        .getOutputDirections()
        .forEach((d, i) => grid.put(outputSymbol(d, i) + cell.getPortNumber(d), center.add(d)));
      break;
  }
  return grid;
}

export function writeCellConfiguration(config: CellConfiguration): string {
  const { sizeX: x, sizeY: y } = config;
  const grid = new MutableGrid<string>('_', 3 * x, 3 * y);
  const seen = new Map<string, number>();
  const macros = new Map<string, number>();
  for (let i = 0; i < x; i++) {
    for (let j = 0; j < y; j++) {
      const cell = config.getCellXY(i, j);
      if (!requiresMacro(cell.cellType)) continue;
      const s = encodeNode(cell);
      if (!seen.has(s)) seen.set(s, seen.size);
      macros.set(`${i},${j}`, seen.get(s) as number);
    }
  }
  const lines: string[] = [String(seen.size)];
  for (const [s, id] of seen) lines.push(`NODE ${id.toString(36)} ${s}`);
  lines.push(`${x} ${y}`);
  for (let i = 0; i < x; i++) {
    for (let j = 0; j < y; j++) {
      const cell = config.getCellXY(i, j);
      const macro = requiresMacro(cell.cellType) ? (macros.get(`${i},${j}`) as number).toString(36) : null;
      grid.putGrid(encodeCell(macro, cell), 3 * i, 3 * j);
    }
  }
  for (let j = 0; j < 3 * y; j++) {
    const row: string[] = [];
    for (let i = 0; i < 3 * x; i++) row.push(grid.getCellXY(i, j));
    lines.push(row.join('\t'));
  }
  return lines.join('\n') + '\n';
}

interface Macro {
  name: string;
  id: number[];
  variant?: string;
}

interface DecodedPort {
  input: boolean;
  index: number;
  portNumber: number;
}

function decodePort(s: string, d: Direction): DecodedPort | null {
  let symbol: string;
  let input: boolean;
  if (s.startsWith(inputSymbol(d))) {
    symbol = inputSymbol(d);
    input = true;
  } else if (s.startsWith(outputSymbol(d))) {
    symbol = outputSymbol(d);
    input = false;
  } else {
    return null;
  }
  let count = 0;
  while (s.startsWith(symbol)) {
    s = s.substring(symbol.length);
    count++;
  }
  return { input, index: count - 1, portNumber: s.length === 0 ? 0 : parseIntStrict(s, 'port number') };
}

function decodeCell(grid: Grid<string>, macros: Map<string, Macro>): Cell {
  const center = new Location(1, 1);
  const str = grid.getCell(center);
  const type = CODE_TO_TYPE.get(str.substring(0, 1));
  if (type === undefined) throw new Error(`Unknown cell type "${str}"`);
  const ports = new Map<Direction, DecodedPort>();
  for (const d of Direction.values()) {
    const p = decodePort(grid.getCell(center.add(d)), d);
    if (p !== null) ports.set(d, p);
  }
  const macro = () => {
    const m = macros.get(str.substring(1));
    if (m === undefined) throw new Error(`Unknown macro "${str.substring(1)}"`);
    return m;
  };
  switch (type) {
    case CellType.EMPTY:
      return EmptyCell.getInstance();
    case CellType.WIRE:
      for (const d of Direction.values()) {
        if (ports.get(d)?.input === false) return WireCell.getWire(d);
      }
      throw new Error('No output connection found');
    case CellType.TURN: {
      let input: Direction | undefined;
      let output: Direction | undefined;
      for (const d of Direction.values()) {
        const p = ports.get(d);
        if (p === undefined) continue;
        if (p.input) input = d;
        else output = d;
      }
      if (input === undefined) throw new Error('No input connection found');
      if (output === undefined) throw new Error('No output connection found');
      return new TurnCell(input, output);
    }
    case CellType.CROSSOVER: {
      let output1: Direction | undefined;
      let output2: Direction | undefined;
      for (const d of Direction.values()) {
        const p = ports.get(d);
        if (p === undefined || p.input) continue;
        if (p.index === 0) output1 = d;
        else output2 = d;
      }
      if (output1 === undefined || output2 === undefined) throw new Error('Missing crossover output');
      return new CrossoverCell(output1, output2);
    }
    case CellType.NODE: {
      const m = macro();
      return new NodeCell(m.name, m.id, m.variant);
    }
    case CellType.PORT: {
      const m = macro();
      const inputs = new Map<number, Direction>();
      const outputs = new Map<number, Direction>();
      const portNumber = new Map<Direction, number>();
      for (const d of Direction.values()) {
        const p = ports.get(d);
        if (p === undefined) continue;
        (p.input ? inputs : outputs).set(p.index, d);
        portNumber.set(d, p.portNumber);
      }
      const toList = (map: Map<number, Direction>) => {
        const list: Direction[] = [];
        for (let i = 0; i < 4 && map.has(i); i++) list.push(map.get(i) as Direction);
        return list;
      };
      return new PortCell(m.name, m.id, toList(inputs), toList(outputs), portNumber, m.variant);
    }
  }
}

export function parseCellConfiguration(text: string, id = 'layout'): CellConfiguration {
  const lines = splitLines(text);
  let pos = 0;
  const nextLine = () => {
    if (pos >= lines.length) throw new ParseError(id, 'Unexpected end of input');
    return lines[pos++];
  };
  const numMacros = parseIntStrict(nextLine().trim(), 'macro count');
  const macros = new Map<string, Macro>();
  for (let i = 0; i < numMacros; i++) {
    const list = splitWhitespace(nextLine());
    if (list[0] !== 'NODE') throw new ParseError(id, `No macro of type ${list[0]}`);
    let rest = list.slice(3);
    let variant: string | undefined;
    if (rest.length > 0 && !/^-?\d+$/.test(rest[rest.length - 1])) {
      variant = rest[rest.length - 1];
      rest = rest.slice(0, -1);
    }
    macros.set(list[1], { name: list[2], id: rest.map((s) => parseIntStrict(s)), variant });
  }
  const dims = splitWhitespace(nextLine());
  const x = parseIntStrict(dims[0]);
  const y = parseIntStrict(dims[1]);
  const grid = new MutableGrid<string>('_', x * 3, y * 3);
  for (let j = 0; j < y * 3; j++) {
    const strings = splitWhitespace(nextLine());
    if (strings.length < x * 3) throw new ParseError(id, `Row ${j} has ${strings.length} tokens, expected ${x * 3}`);
    for (let i = 0; i < x * 3; i++) grid.put(strings[i], i, j);
  }
  const cells = new CellConfiguration(EmptyCell.getInstance(), x, y);
  for (let i = 0; i < x; i++) {
    for (let j = 0; j < y; j++) {
      try {
        cells.put(decodeCell(new SubGrid(grid, new Location(i * 3, j * 3), 3, 3), macros), i, j);
      } catch (e) {
        throw new ParseError(id, `at 3x3 block (${i}, ${j}): ${(e as Error).message}`);
      }
    }
  }
  return cells;
}
