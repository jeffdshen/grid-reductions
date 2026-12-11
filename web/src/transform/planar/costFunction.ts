import { type Cell, CellType, idKey } from '../../types/configuration/cells';
import type { CellConfiguration } from '../../types/configuration/cellConfiguration';
import { Direction } from '../../types/direction';
import type { Gadget } from '../../types/gadget';
import { directionListKey, directionSetKey } from '../gadgetUtils';
import type { GadgetSet } from './gadgetSet';

export interface CostFunction {
  getTotalCost(): number;
  getCost(c: Cell, x: number, y: number): number;
}

/** Placeholder size for ports of nodes spanning multiple cells. */
const LARGE_NODE_PORT = { sizeX: 20, sizeY: 20 };
const EMPTY = { sizeX: 0, sizeY: 0 };

// Cache the direction keys, not the gadgets: entries in the gadget set can be replaced.
function pairKeys(key: (dirs: readonly Direction[]) => string) {
  return Direction.values().map((a) => Direction.values().map((b) => key([a, b])));
}
const turnKeys = pairKeys(directionListKey);
const crossoverKeys = pairKeys(directionSetKey);

function routingGadget(map: Map<string, Gadget>, key: string): Gadget {
  const gadget = map.get(key);
  if (gadget === undefined) throw new Error(`Missing gadget for ${key}`);
  return gadget;
}

/**
 * Estimates the cost of putting a cell at a location from the max gadget size of each row and column
 * (an approximation of the final placement size).
 */
export class AbstractCostFunction {
  private readonly largeNodes = new Set<string>();
  private readonly costX: number[];
  private readonly costY: number[];
  private readonly totalCost: number;

  constructor(
    grid: CellConfiguration,
    private readonly gadgets: GadgetSet,
    private readonly incrWeight: number,
  ) {
    for (let i = 0; i < grid.sizeX; i++) {
      for (let j = 0; j < grid.sizeY; j++) {
        const c = grid.getCellXY(i, j);
        if (c.cellType === CellType.NODE) this.largeNodes.add(idKey(c.getId()));
      }
    }
    this.costX = new Array<number>(grid.sizeX).fill(0);
    this.costY = new Array<number>(grid.sizeY).fill(0);
    for (let i = 0; i < grid.sizeX; i++) {
      for (let j = 0; j < grid.sizeY; j++) {
        const c = grid.getCellXY(i, j);
        const { sizeX, sizeY } = this.cellSize(c);
        this.costX[i] = Math.max(this.costX[i], sizeX);
        this.costY[j] = Math.max(this.costY[j], sizeY);
      }
    }
    this.totalCost = this.costX.reduce((a, b) => a + b, 0) + this.costY.reduce((a, b) => a + b, 0);
  }

  private cellSize(c: Cell): Pick<Gadget, 'sizeX' | 'sizeY'> {
    switch (c.cellType) {
      case CellType.EMPTY:
      case CellType.NODE:
        return EMPTY;
      case CellType.WIRE: {
        const dir = c.getOutputDirection(0);
        const thickness = this.gadgets.wirer.minThickness(dir);
        return { sizeX: dir.isY() ? thickness : 0, sizeY: dir.isX() ? thickness : 0 };
      }
      case CellType.TURN:
        return routingGadget(this.gadgets.turns, turnKeys[c.getInputDirection(0).ordinal][c.getOutputDirection(0).ordinal]);
      case CellType.CROSSOVER:
        return routingGadget(this.gadgets.crossovers, crossoverKeys[c.getInputDirection(0).ordinal][c.getInputDirection(1).ordinal]);
      case CellType.PORT:
        if (this.largeNodes.has(idKey(c.getId()))) return LARGE_NODE_PORT;
        return this.gadgets.getGadget(c.getName(), c.getVariant());
    }
  }

  getTotalCost(): number {
    return this.totalCost;
  }

  getCost(c: Cell, x: number, y: number): number {
    const { sizeX, sizeY } = this.cellSize(c);
    // Wires contribute their thickness to the base cost, but never expand a row or column.
    if (c.cellType === CellType.WIRE) return sizeX + sizeY + 1;
    return Math.max(0, sizeX - this.costX[x]) * this.incrWeight +
      Math.max(0, sizeY - this.costY[y]) * this.incrWeight + sizeX + sizeY + 1;
  }
}

export class BaseCost extends AbstractCostFunction implements CostFunction {
  constructor(grid: CellConfiguration, gadgets: GadgetSet) {
    super(grid, gadgets, 0);
  }
}

export class IncrementalCost extends AbstractCostFunction implements CostFunction {
  constructor(grid: CellConfiguration, gadgets: GadgetSet) {
    super(grid, gadgets, 10000);
  }
}
