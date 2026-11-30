import { type Cell, CellType, EmptyCell, NodeCell, WireCell } from '../../../types/configuration/cells';
import type { Direction } from '../../../types/direction';
import { checkArgument } from '../../../utils/preconditions';

/** Decides where to insert rows/columns into a cell grid, and what cells to insert. */
export interface CellExpander {
  /**
   * The cell to insert between c1 and c2.
   * @param d the direction from c1 to c2
   */
  expand(d: Direction, c1: Cell, c2: Cell): Cell;
  /** Whether a row/column must be inserted between the adjacent cells c1 and c2 (d is from c1 to c2). */
  conflict(d: Direction, c1: Cell, c2: Cell): boolean;
}

/** The cell to insert between c1 and c2. May not catch every error, e.g. a wire entering a turn on the wrong side. */
export function expandCell(d: Direction, c1: Cell, c2: Cell): Cell {
  switch (c1.cellType) {
    case CellType.EMPTY:
      return EmptyCell.getInstance();
    case CellType.WIRE:
    case CellType.TURN:
    case CellType.CROSSOVER:
      switch (c2.cellType) {
        case CellType.EMPTY:
        case CellType.NODE:
          return EmptyCell.getInstance();
        default:
          // if connected, extend with a wire, otherwise leave an empty slot
          if (c1.isOutput(d)) return WireCell.getWire(d);
          if (c1.isInput(d)) return WireCell.getWire(d.opposite());
          return EmptyCell.getInstance();
      }
    case CellType.NODE:
      switch (c2.cellType) {
        case CellType.NODE:
        case CellType.PORT:
          return c1;
        default:
          return expandCell(d.opposite(), c2, c1);
      }
    case CellType.PORT:
      if (c2.cellType !== CellType.PORT) return expandCell(d.opposite(), c2, c1);
      checkArgument(c1.getName() === c2.getName(), 'Adjacent ports belong to different gadgets');
      return new NodeCell(c1.getName(), c1.getId(), c1.getVariant());
  }
}

function isWireOrTurn(c: Cell): boolean {
  return c.cellType === CellType.WIRE || c.cellType === CellType.TURN;
}

/** Ensures non-zero area for regions. */
export class AreaCellExpander implements CellExpander {
  expand(d: Direction, c1: Cell, c2: Cell): Cell {
    return expandCell(d, c1, c2);
  }

  conflict(d: Direction, c1: Cell, c2: Cell): boolean {
    if (!isWireOrTurn(c1) && !isWireOrTurn(c2)) return false;
    if (c1.cellType === CellType.EMPTY || c2.cellType === CellType.EMPTY) return false;
    switch (c1.cellType) {
      case CellType.WIRE:
      case CellType.TURN:
        // connected cells don't conflict
        return !(c1.isOutput(d) || c1.isInput(d));
      default:
        return this.conflict(d.opposite(), c2, c1);
    }
  }
}

/** Ensures every connection is separated by a wire. */
export class WireCellExpander implements CellExpander {
  expand(d: Direction, c1: Cell, c2: Cell): Cell {
    return expandCell(d, c1, c2);
  }

  conflict(d: Direction, c1: Cell, c2: Cell): boolean {
    if (c1.isOutput(d) || c1.isInput(d)) {
      return !(c1.cellType === CellType.WIRE || c2.cellType === CellType.WIRE);
    }
    return false;
  }
}

/** Doubles the grid size. */
export class AllCellExpander implements CellExpander {
  expand(d: Direction, c1: Cell, c2: Cell): Cell {
    return expandCell(d, c1, c2);
  }

  conflict(): boolean {
    return true;
  }
}
