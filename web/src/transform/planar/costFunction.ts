import { type Cell, CellType, CrossoverCell, idKey, TurnCell, WireCell } from '../../types/configuration/cells';
import type { CellConfiguration } from '../../types/configuration/cellConfiguration';
import { Direction } from '../../types/direction';
import type { Gadget } from '../../types/gadget';
import { IllegalArgumentError } from '../../utils/preconditions';
import { directionListKey, directionSetKey } from '../gadgetUtils';
import { getSize } from '../gridUtils';
import type { GadgetSet } from './gadgetSet';

export interface CostFunction {
  getTotalCost(): number;
  /** Cost of putting cell c at (x, y). Routing passes the shared cells from {@link routingCell}. */
  getCost(c: Cell, x: number, y: number): number;
}

/** Placeholder size for ports of nodes spanning multiple cells. */
const LARGE_NODE_PORT_COST = 20;

/** Index of the straight wire with the given output direction ordinal. */
export function wireCellIndex(out: number): number {
  return out;
}

/** Index of the turn with the given input and output direction ordinals. */
export function turnCellIndex(input: number, output: number): number {
  return 4 + input * 4 + output;
}

/** Index of the crossover whose outputs point in the given direction ordinals. */
export function crossoverCellIndex(out1: number, out2: number): number {
  return 20 + out1 * 4 + out2;
}

const ROUTING_CELLS = 36;

/** Shared routing cells by index; undefined where the directions are parallel (no such turn or crossover). */
const routingCells: (Cell | undefined)[] = (() => {
  const cells = new Array<Cell | undefined>(ROUTING_CELLS).fill(undefined);
  const dirs = Direction.values();
  for (const o of dirs) cells[wireCellIndex(o.ordinal)] = WireCell.getWire(o);
  for (const a of dirs) {
    for (const b of dirs) {
      if (a.parallel(b)) continue;
      cells[turnCellIndex(a.ordinal, b.ordinal)] = new TurnCell(a, b);
      cells[crossoverCellIndex(a.ordinal, b.ordinal)] = new CrossoverCell(a, b);
    }
  }
  return cells;
})();

/** The shared routing cell with the given index; see {@link wireCellIndex}, {@link turnCellIndex}, {@link crossoverCellIndex}. */
export function routingCell(index: number): Cell {
  const c = routingCells[index];
  if (c === undefined) throw new IllegalArgumentError(`No routing cell with index ${index}`);
  return c;
}

/**
 * Sizes of every routing cell (wire, turn, crossover), indexed as above: incremental x/y sizes and the
 * base cost (base x + base y + 1). Invalid cells or missing gadgets keep their error, thrown on use.
 */
interface RoutingTable {
  incX: Int32Array;
  incY: Int32Array;
  baseX: Int32Array;
  baseY: Int32Array;
  base: Int32Array;
  errors: (Error | undefined)[];
}

/** Sizes of every routing cell with the current gadgets of the set. */
function routingTable(gadgets: GadgetSet): RoutingTable {
  const t: RoutingTable = {
    incX: new Int32Array(ROUTING_CELLS),
    incY: new Int32Array(ROUTING_CELLS),
    baseX: new Int32Array(ROUTING_CELLS),
    baseY: new Int32Array(ROUTING_CELLS),
    base: new Int32Array(ROUTING_CELLS),
    errors: new Array<Error | undefined>(ROUTING_CELLS).fill(undefined),
  };
  for (let index = 0; index < ROUTING_CELLS; index++) {
    const c = routingCells[index];
    if (c === undefined) {
      t.errors[index] = new IllegalArgumentError(`No routing cell with index ${index}`);
      continue;
    }
    try {
      t.incX[index] = cellSize(gadgets, c, Direction.EAST, false, false);
      t.incY[index] = cellSize(gadgets, c, Direction.SOUTH, false, false);
      t.baseX[index] = cellSize(gadgets, c, Direction.EAST, true, false);
      t.baseY[index] = cellSize(gadgets, c, Direction.SOUTH, true, false);
      t.base[index] = t.baseX[index] + t.baseY[index] + 1;
    } catch (e) {
      t.errors[index] = e instanceof Error ? e : new Error(String(e));
    }
  }
  return t;
}

function gadgetSize(map: Map<string, Gadget>, key: string, dir: Direction): number {
  const g = map.get(key);
  if (g === undefined) throw new Error(`Missing gadget for ${key}`);
  return getSize(g, dir);
}

/** Estimated size of a cell's gadget along dir; wires only count (perpendicular thickness) if wireCost. */
function cellSize(gadgets: GadgetSet, c: Cell, dir: Direction, wireCost: boolean, largeNode: boolean): number {
  switch (c.cellType) {
    case CellType.EMPTY:
    case CellType.NODE:
      return 0;
    case CellType.WIRE:
      if (!wireCost) return 0; // assume this is less than the gadget it is connected to
      return dir.parallel(c.getOutputDirection(0)) ? 0 : gadgets.wirer.minThickness(c.getOutputDirection(0));
    case CellType.TURN:
      return gadgetSize(gadgets.turns, directionListKey([c.getInputDirection(0), c.getOutputDirection(0)]), dir);
    case CellType.CROSSOVER:
      return gadgetSize(gadgets.crossovers, directionSetKey(c.getInputDirections()), dir);
    case CellType.PORT:
      if (largeNode) return LARGE_NODE_PORT_COST;
      return getSize(gadgets.getGadget(c.getName(), c.getVariant()), dir);
  }
}

/** Index into the routing table of a wire, turn or crossover cell, or -1 for other cells. */
function routingIndex(c: Cell): number {
  switch (c.cellType) {
    case CellType.WIRE:
      return wireCellIndex(c.getOutputDirection(0).ordinal);
    case CellType.TURN:
      return turnCellIndex(c.getInputDirection(0).ordinal, c.getOutputDirection(0).ordinal);
    case CellType.CROSSOVER:
      return crossoverCellIndex(c.getOutputDirection(0).ordinal, c.getOutputDirection(1).ordinal);
    default:
      return -1;
  }
}

/**
 * Estimates the cost of putting a cell at a location from the max gadget size of each row and column
 * (an approximation of the final placement size).
 */
export class AbstractCostFunction implements CostFunction {
  private readonly largeNodes = new Set<string>();
  private readonly costX: Float64Array;
  private readonly costY: Float64Array;
  private readonly totalCost: number;
  private readonly table: RoutingTable;

  constructor(
    grid: CellConfiguration,
    private readonly gadgets: GadgetSet,
    private readonly incrWeight: number,
  ) {
    this.table = routingTable(gadgets);
    const sx = grid.sizeX;
    const sy = grid.sizeY;
    for (let i = 0; i < sx; i++) {
      for (let j = 0; j < sy; j++) {
        const c = grid.getCellXY(i, j);
        if (c.cellType === CellType.NODE) this.largeNodes.add(idKey(c.getId()));
      }
    }
    const costX = new Float64Array(sx);
    const costY = new Float64Array(sy);
    for (let i = 0; i < sx; i++) {
      for (let j = 0; j < sy; j++) {
        const c = grid.getCellXY(i, j);
        if (c.cellType === CellType.EMPTY || c.cellType === CellType.NODE) continue;
        let bx: number;
        let by: number;
        if (c.cellType === CellType.PORT) {
          bx = this.getBaseCost(c, Direction.EAST);
          by = this.getBaseCost(c, Direction.SOUTH);
        } else {
          const k = routingIndex(c);
          this.checkRouting(k);
          bx = this.table.baseX[k];
          by = this.table.baseY[k];
        }
        if (bx > costX[i]) costX[i] = bx;
        if (by > costY[j]) costY[j] = by;
      }
    }
    this.costX = costX;
    this.costY = costY;
    let total = 0;
    for (let i = 0; i < sx; i++) total += costX[i];
    for (let j = 0; j < sy; j++) total += costY[j];
    this.totalCost = total;
  }

  private checkRouting(k: number): void {
    const e = this.table.errors[k];
    if (e !== undefined) throw e;
  }

  /** Used to determine the initial cost. */
  private getBaseCost(c: Cell, dir: Direction): number {
    const large = c.cellType === CellType.PORT && this.largeNodes.has(idKey(c.getId()));
    return cellSize(this.gadgets, c, dir, true, large);
  }

  /** Used to determine the incremental cost. */
  private getIncrementalCost(c: Cell, dir: Direction): number {
    const large = c.cellType === CellType.PORT && this.largeNodes.has(idKey(c.getId()));
    return cellSize(this.gadgets, c, dir, false, large);
  }

  getTotalCost(): number {
    return this.totalCost;
  }

  getCost(c: Cell, cx: number, cy: number): number {
    const k = routingIndex(c);
    if (k >= 0) {
      const t = this.table;
      if (t.errors[k] !== undefined) throw t.errors[k];
      const w = this.incrWeight;
      if (w === 0) return t.base[k];
      const dx = t.incX[k] - this.costX[cx];
      const dy = t.incY[k] - this.costY[cy];
      return (dx > 0 ? dx : 0) * w + (dy > 0 ? dy : 0) * w + t.base[k];
    }
    const x = this.getIncrementalCost(c, Direction.EAST);
    const y = this.getIncrementalCost(c, Direction.SOUTH);
    const curX = this.costX[cx];
    const curY = this.costY[cy];
    return (
      Math.max(0, x - curX) * this.incrWeight +
      Math.max(0, y - curY) * this.incrWeight +
      this.getBaseCost(c, Direction.EAST) +
      this.getBaseCost(c, Direction.SOUTH) +
      1
    );
  }
}

export class BaseCost extends AbstractCostFunction {
  constructor(grid: CellConfiguration, gadgets: GadgetSet) {
    super(grid, gadgets, 0);
  }
}

export class IncrementalCost extends AbstractCostFunction {
  constructor(grid: CellConfiguration, gadgets: GadgetSet) {
    super(grid, gadgets, 10000);
  }
}
