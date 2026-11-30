import { type Cell, CellType, CrossoverCell, EmptyCell, idEquals, TurnCell, WireCell } from '../../types/configuration/cells';
import type { AtomicConfiguration } from '../../types/configuration/atomicConfiguration';
import type { CellConfiguration } from '../../types/configuration/cellConfiguration';
import type { AtomicNode, AtomicPort } from '../../types/configuration/nodes';
import { Direction } from '../../types/direction';
import { Location } from '../../types/location';
import { Side } from '../../types/side';
import type { Random } from '../../utils/random';
import { checkState, IllegalArgumentError } from '../../utils/preconditions';
import type { CostFunction } from './costFunction';
import { DijkstrasPather } from './dijkstrasPather';

/** Locations where the node fits, leaving a 1-cell border of empty space for wires. */
export function getPlacements(grid: CellConfiguration, node: CellConfiguration): Location[] {
  const x = node.sizeX + 2;
  const y = node.sizeY + 2;
  const sx = grid.sizeX;
  const sy = grid.sizeY;
  // how many of the previous cells along the x slice are open
  const sliceX: Int32Array[] = Array.from({ length: sx }, () => new Int32Array(sy));
  // how many of the previous cells along the y slice have sliceX >= x
  const sliceY: Int32Array[] = Array.from({ length: sx }, () => new Int32Array(sy));
  for (let i = 1; i < sx; i++) {
    for (let j = 0; j < sy; j++) {
      sliceX[i][j] = grid.getCellXY(i, j).cellType === CellType.EMPTY ? sliceX[i - 1][j] + 1 : 0;
    }
  }
  for (let i = 0; i < sx; i++) {
    for (let j = 1; j < sy; j++) {
      sliceY[i][j] = sliceX[i][j] >= x ? sliceY[i][j - 1] + 1 : 0;
    }
  }
  const locs: Location[] = [];
  for (let i = 0; i < sx; i++) {
    for (let j = 0; j < sy; j++) {
      // offset because of the border left for wires
      if (sliceY[i][j] >= y) locs.push(new Location(i - (x - 1) + 1, j - (y - 1) + 1));
    }
  }
  return locs;
}

/** Finds the side of the grid cell holding the given port. */
export function findPort(grid: CellConfiguration, port: AtomicPort): Side {
  const p = port.port;
  for (let i = 0; i < grid.sizeX; i++) {
    for (let j = 0; j < grid.sizeY; j++) {
      const c = grid.getCellXY(i, j);
      if (c.cellType !== CellType.PORT || !idEquals(c.getId(), port.id)) continue;
      for (const d of Direction.values()) {
        if (((p.isInput() && c.isInput(d)) || (!p.isInput() && c.isOutput(d))) && p.portNumber === c.getPortNumber(d)) {
          return new Side(i, j, d);
        }
      }
    }
  }
  throw new IllegalArgumentError(`Expected port not found: ${port}`);
}

/** All port sides of a node within the grid, in scan order. */
export function findPorts(grid: CellConfiguration, node: AtomicNode): [AtomicPort, Side][] {
  const result: [AtomicPort, Side][] = [];
  for (let i = 0; i < grid.sizeX; i++) {
    for (let j = 0; j < grid.sizeY; j++) {
      const c = grid.getCellXY(i, j);
      if (c.cellType !== CellType.PORT || !idEquals(c.getId(), node.id)) continue;
      for (const d of Direction.values()) {
        if (c.isInput(d)) result.push([node.getInputPort(c.getPortNumber(d)), new Side(i, j, d)]);
        else if (c.isOutput(d)) result.push([node.getOutputPort(c.getPortNumber(d)), new Side(i, j, d)]);
      }
    }
  }
  return result;
}

/**
 * Finds the cheapest location for re-placing a (deleted) node, summing shortest path costs to all
 * connected ports plus the cost of the node's own cells. Each port is ignored with probability
 * probIgnore (unless all would be). Returns null if there is no location.
 *
 * Unlike the Java version (which would throw), locations with an unreachable port are skipped.
 */
export function findReplacement(
  grid: CellConfiguration,
  config: AtomicConfiguration,
  node: AtomicNode,
  nodeGrid: CellConfiguration,
  cost: CostFunction,
  probIgnore: number,
  random: Random,
): Location | null {
  const ports = findPorts(nodeGrid, node);
  const pathers = ports.map(([port]) => {
    const conn = findPort(grid, config.getConnectingPort(port));
    return new DijkstrasPather(grid, conn, cost, port.port.isInput());
  });
  let ignore = ports.map(() => random() < probIgnore);
  if (ignore.every((b) => b)) ignore = ports.map(() => false); // jailbreak :)

  let min = -1;
  let best: Location | null = null;
  for (const loc of getPlacements(grid, nodeGrid)) {
    let sum = 0;
    let reachable = true;
    for (let k = 0; k < ports.length; k++) {
      const end = ports[k][1].add(loc);
      if (!pathers[k].canReach(end)) {
        reachable = false;
        break;
      }
      if (!ignore[k]) sum += pathers[k].distanceTo(end);
    }
    if (!reachable) continue;
    for (let i = 0; i < nodeGrid.sizeX; i++) {
      for (let j = 0; j < nodeGrid.sizeY; j++) {
        sum += cost.getCost(nodeGrid.getCellXY(i, j), loc.add(i, j));
      }
    }
    if (min === -1 || sum < min) {
      min = sum;
      best = loc;
    }
  }
  return best;
}

export function putOutputPath(grid: CellConfiguration, path: readonly Side[]): void {
  putPath(grid, path);
}

export function putInputPath(grid: CellConfiguration, path: readonly Side[]): void {
  putPath(grid, [...path].reverse());
}

/** Writes wires/turns/crossovers along a path of (entry, exit) side pairs, skipping the start side. */
function putPath(grid: CellConfiguration, path: readonly Side[]): void {
  for (let j = 1; j + 1 < path.length; j += 2) {
    const input = path[j];
    const output = path[j + 1];
    const cell = grid.getCell(input.location);
    switch (cell.cellType) {
      case CellType.EMPTY:
        if (input.direction === output.direction.opposite()) {
          grid.put(WireCell.getWire(output.direction), input.location);
        } else {
          grid.put(new TurnCell(input.direction, output.direction), input.location);
        }
        break;
      case CellType.WIRE:
        grid.put(new CrossoverCell(cell.getOutputDirection(0), output.direction), input.location);
        break;
      default:
        checkState(false, () => `Path goes through a ${cell.cellType} cell at ${input.location}`);
    }
  }
}

/** Deletes a node and its wires; returns the "live" ends of the deleted wires. */
export function deleteNode(grid: CellConfiguration, node: AtomicNode): Side[] {
  const result: Side[] = [];
  for (let i = 0; i < grid.sizeX; i++) {
    for (let j = 0; j < grid.sizeY; j++) {
      const c = grid.getCellXY(i, j);
      if (c.cellType !== CellType.NODE && c.cellType !== CellType.PORT) continue;
      if (!idEquals(c.getId(), node.id)) continue;
      grid.put(EmptyCell.getInstance(), i, j);
      if (c.cellType === CellType.PORT) {
        for (const dir of c.getInputDirections()) result.push(deleteWire(grid, new Side(i, j, dir), true));
        for (const dir of c.getOutputDirections()) result.push(deleteWire(grid, new Side(i, j, dir), false));
      }
    }
  }
  return result;
}

function deleteWire(grid: CellConfiguration, start: Side, isInput: boolean): Side {
  let cur = start.opposite();
  for (;;) {
    const cell: Cell = grid.getCell(cur.location);
    switch (cell.cellType) {
      case CellType.EMPTY:
      case CellType.NODE:
      case CellType.PORT:
        return cur;
      case CellType.WIRE:
        grid.put(EmptyCell.getInstance(), cur.location);
        cur = cur.add(cur.direction.opposite());
        break;
      case CellType.CROSSOVER: {
        const cw = cur.direction.clockwise();
        grid.put(cell.isOutput(cw) ? WireCell.getWire(cw) : WireCell.getWire(cw.opposite()), cur.location);
        cur = cur.add(cur.direction.opposite());
        break;
      }
      case CellType.TURN: {
        grid.put(EmptyCell.getInstance(), cur.location);
        const dir = isInput ? cell.getInputDirection(0) : cell.getOutputDirection(0);
        cur = new Side(cur.add(dir).location, dir.opposite());
        break;
      }
    }
  }
}

/** Removes all-empty columns, then all-empty rows. */
export function deleteSlices(grid: CellConfiguration): void {
  const columns: Cell[][] = [];
  for (let i = 0; i < grid.sizeX; i++) {
    let keep = false;
    for (let j = 0; j < grid.sizeY; j++) {
      if (grid.getCellXY(i, j).cellType !== CellType.EMPTY) {
        keep = true;
        break;
      }
    }
    if (keep) {
      const col: Cell[] = [];
      for (let j = 0; j < grid.sizeY; j++) col.push(grid.getCellXY(i, j));
      columns.push(col);
    }
  }
  grid.set(columns, columns.length, grid.sizeY);
  const keepRows: number[] = [];
  for (let j = 0; j < grid.sizeY; j++) {
    for (let i = 0; i < grid.sizeX; i++) {
      if (grid.getCellXY(i, j).cellType !== CellType.EMPTY) {
        keepRows.push(j);
        break;
      }
    }
  }
  const cells: Cell[][] = [];
  for (let i = 0; i < grid.sizeX; i++) cells.push(keepRows.map((j) => grid.getCellXY(i, j)));
  grid.set(cells, grid.sizeX, keepRows.length);
}
