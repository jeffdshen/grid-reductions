import { type Cell, CellType, idKey } from '../../types/configuration/cells';
import type { CellConfiguration } from '../../types/configuration/cellConfiguration';
import { Direction } from '../../types/direction';
import type { Gadget } from '../../types/gadget';
import type { Location } from '../../types/location';
import { directionListKey, directionSetKey } from '../gadgetUtils';
import { getSize } from '../gridUtils';
import type { GadgetSet } from './gadgetSet';

export interface CostFunction {
  getTotalCost(): number;
  getCost(c: Cell, loc: Location): number;
}

/** Placeholder size for ports of nodes spanning multiple cells. */
const LARGE_NODE_PORT_COST = 20;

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
        this.costX[i] = Math.max(this.costX[i], this.getBaseCost(c, Direction.EAST));
        this.costY[j] = Math.max(this.costY[j], this.getBaseCost(c, Direction.SOUTH));
      }
    }
    this.totalCost = this.costX.reduce((a, b) => a + b, 0) + this.costY.reduce((a, b) => a + b, 0);
  }

  private gadgetSize(map: Map<string, Gadget>, key: string, dir: Direction): number {
    const g = map.get(key);
    if (g === undefined) throw new Error(`Missing gadget for ${key}`);
    return getSize(g, dir);
  }

  private getCellCost(c: Cell, dir: Direction, wireCost: boolean): number {
    switch (c.cellType) {
      case CellType.EMPTY:
      case CellType.NODE:
        return 0;
      case CellType.WIRE:
        if (!wireCost) return 0; // assume this is less than the gadget it is connected to
        return dir.parallel(c.getOutputDirection(0)) ? 0 : this.gadgets.wirer.minThickness(c.getOutputDirection(0));
      case CellType.TURN:
        return this.gadgetSize(this.gadgets.turns, directionListKey([c.getInputDirection(0), c.getOutputDirection(0)]), dir);
      case CellType.CROSSOVER:
        return this.gadgetSize(this.gadgets.crossovers, directionSetKey(c.getInputDirections()), dir);
      case CellType.PORT:
        if (this.largeNodes.has(idKey(c.getId()))) return LARGE_NODE_PORT_COST;
        return getSize(this.gadgets.getGadget(c.getName(), c.getVariant()), dir);
    }
  }

  /** Used to determine the initial cost. */
  private getBaseCost(c: Cell, dir: Direction): number {
    return this.getCellCost(c, dir, true);
  }

  /** Used to determine the incremental cost. */
  private getIncrementalCost(c: Cell, dir: Direction): number {
    return this.getCellCost(c, dir, false);
  }

  getTotalCost(): number {
    return this.totalCost;
  }

  getCost(c: Cell, loc: Location): number {
    const x = this.getIncrementalCost(c, Direction.EAST);
    const y = this.getIncrementalCost(c, Direction.SOUTH);
    const curX = this.costX[loc.x];
    const curY = this.costY[loc.y];
    return (
      Math.max(0, x - curX) * this.incrWeight +
      Math.max(0, y - curY) * this.incrWeight +
      this.getBaseCost(c, Direction.EAST) +
      this.getBaseCost(c, Direction.SOUTH) +
      1
    );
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
