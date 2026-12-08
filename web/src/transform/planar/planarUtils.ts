import { type Cell, CellType, CrossoverCell, EmptyCell, idEquals, TurnCell, WireCell } from '../../types/configuration/cells';
import type { AtomicConfiguration } from '../../types/configuration/atomicConfiguration';
import type { CellConfiguration } from '../../types/configuration/cellConfiguration';
import type { AtomicNode, AtomicPort } from '../../types/configuration/nodes';
import { Direction } from '../../types/direction';
import { Location } from '../../types/location';
import { Side } from '../../types/side';
import type { Random } from '../../utils/random';
import { checkArgument, checkState, IllegalArgumentError } from '../../utils/preconditions';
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

/** A candidate variant and location for re-placing a node, with its estimated cost. */
export interface Replacement {
  location: Location;
  variant: number;
  cost: number;
}

/**
 * Finds the cheapest variant and location for re-placing a (deleted) node, summing shortest path costs
 * to all connected ports plus the cost of the node's own cells. nodeGrids holds one grid per variant of
 * the node; ties go to the earlier variant. Each port is ignored with probability probIgnore (unless all
 * would be); the same ports are ignored for every variant. Returns null if there is no location.
 *
 * Unlike the Java version (which would throw), locations with an unreachable port are skipped.
 */
export function findReplacement(
  grid: CellConfiguration,
  config: AtomicConfiguration,
  node: AtomicNode,
  nodeGrids: readonly CellConfiguration[],
  cost: CostFunction,
  probIgnore: number,
  random: Random,
): { location: Location; variant: number } | null {
  const [best] = findReplacements(grid, config, node, nodeGrids, cost, probIgnore, random, 1);
  return best === undefined ? null : { location: best.location, variant: best.variant };
}

/** Like {@link findReplacement}, but returns up to count cheapest candidates, cheapest first (stable). */
export function findReplacements(
  grid: CellConfiguration,
  config: AtomicConfiguration,
  node: AtomicNode,
  nodeGrids: readonly CellConfiguration[],
  cost: CostFunction,
  probIgnore: number,
  random: Random,
  count: number,
): Replacement[] {
  checkArgument(Number.isInteger(count) && count >= 1, () => `count must be a whole number ≥ 1, got ${count}`);
  const portKey = (p: AtomicPort) => `${p.port.isInput() ? 'I' : 'O'}${p.port.portNumber}`;
  const ports0 = findPorts(nodeGrids[0], node);
  const pathers = new Map<string, DijkstrasPather>();
  for (const [port] of ports0) {
    const conn = findPort(grid, config.getConnectingPort(port));
    pathers.set(portKey(port), new DijkstrasPather(grid, conn, cost, port.port.isInput()));
  }
  let ignore = ports0.map(() => random() < probIgnore);
  if (ignore.every((b) => b)) ignore = ports0.map(() => false); // jailbreak :)
  const ignored = new Set(ports0.filter((_, k) => ignore[k]).map(([port]) => portKey(port)));

  const best: Replacement[] = [];
  nodeGrids.forEach((nodeGrid, variant) => {
    const ports = findPorts(nodeGrid, node).map(([port, side]) => {
      const pather = pathers.get(portKey(port));
      if (pather === undefined) throw new IllegalArgumentError(`Variant ${variant} of ${node} has unexpected port ${port}`);
      return { side, pather, ignored: ignored.has(portKey(port)) };
    });
    for (const loc of getPlacements(grid, nodeGrid)) {
      let sum = 0;
      let reachable = true;
      for (const { side, pather, ignored } of ports) {
        const end = side.add(loc);
        if (!pather.canReach(end)) {
          reachable = false;
          break;
        }
        if (!ignored) sum += pather.distanceTo(end);
      }
      if (!reachable) continue;
      for (let i = 0; i < nodeGrid.sizeX; i++) {
        for (let j = 0; j < nodeGrid.sizeY; j++) {
          sum += cost.getCost(nodeGrid.getCellXY(i, j), loc.x + i, loc.y + j);
        }
      }
      if (best.length === count && sum >= best[count - 1].cost) continue;
      let k = best.length;
      while (k > 0 && sum < best[k - 1].cost) k--;
      best.splice(k, 0, { location: loc, variant, cost: sum });
      if (best.length > count) best.pop();
    }
  });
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
