import { type Cell, CellType, idEquals, idKey } from '../types/configuration/cells';
import type { CellConfiguration } from '../types/configuration/cellConfiguration';
import { GadgetConfiguration } from '../types/configuration/gadgetConfiguration';
import { Direction } from '../types/direction';
import type { Gadget } from '../types/gadget';
import { Location } from '../types/location';
import { Side } from '../types/side';
import { checkArgument, checkState } from '../utils/preconditions';
import { directionListKey, directionSetKey } from './gadgetUtils';
import { atLeast, atMost, equalTo } from './lp/constraint';
import { DifferenceConstraintSolver, findViolations } from './lp/differenceSolver';
import { LinearProgram, type LPSolver } from './lp/linearProgram';
import { addLargeNodeConstraints, placeLargeNode } from './placer/largeNode';
import { getGadget, getSide, getSlice, roundAndCheck } from './placer/placerUtils';
import type { GadgetSet } from './planar/gadgetSet';
import type { Wirer } from './wiring/wirer';

/** A placement of gadgets. */
export interface GadgetPlacement {
  config: GadgetConfiguration;
  /** Gadget id (in config) of each NODE/PORT cell's node, keyed by idKey(cell id). */
  nodeGadgets: Map<string, number>;
  width: number;
  height: number;
}

/** A placement aligned by the LP; width and height are implied by its solution (slice spans). */
export interface PlacementResult extends GadgetPlacement {
  lp: LinearProgram;
  solution: Map<string, number>;
}

/**
 * Converts a cell configuration into an exact placement of gadgets. Every cell row/column becomes a
 * "slice" with an LP variable for its boundary; gadget offsets, port sides, and wire endpoints are
 * variables tied together by difference constraints, so the least solution is exact and integral.
 */
export class LPGadgetPlacer {
  private readonly wirer: Wirer;

  constructor(
    private readonly gadgets: GadgetSet,
    private readonly solver: LPSolver = new DifferenceConstraintSolver(),
  ) {
    this.wirer = gadgets.wirer;
  }

  private turnFor(cell: Cell): Gadget {
    const g = this.gadgets.turns.get(directionListKey([cell.getInputDirection(0), cell.getOutputDirection(0)]));
    if (g === undefined) throw new Error(`Missing turn ${cell.getInputDirection(0)} -> ${cell.getOutputDirection(0)}`);
    return g;
  }

  private crossoverFor(cell: Cell): Gadget {
    const g = this.gadgets.crossovers.get(directionSetKey(cell.getInputDirections()));
    if (g === undefined) throw new Error(`Missing crossover for ${cell.getInputDirections()}`);
    return g;
  }

  private addBasicConstraints(config: CellConfiguration, lp: LinearProgram): void {
    // slices are increasing, slice0 is 0
    lp.addConstraint(equalTo(getSlice(0).x, 0));
    for (let x = 0; x < config.sizeX; x++) lp.addConstraint(atMost(getSlice(x).x, 0, getSlice(x + 1).x));
    lp.addConstraint(equalTo(getSlice(0).y, 0));
    for (let y = 0; y < config.sizeY; y++) lp.addConstraint(atMost(getSlice(y).y, 0, getSlice(y + 1).y));
    // ports match
    for (let x = 0; x < config.sizeX; x++) {
      for (let y = 0; y < config.sizeY; y++) {
        const cell = config.getCellXY(x, y);
        for (const d of Direction.values()) {
          if (!(cell.isInput(d) || cell.isOutput(d))) continue;
          const side = new Side(x, y, d);
          const opp = side.opposite();
          // skip if both wires
          if (cell.cellType === CellType.WIRE && config.getCellXY(opp.x, opp.y).cellType === CellType.WIRE) continue;
          // take the smaller location of the pair
          if (side.x < opp.x || (side.x === opp.x && side.y < opp.y)) continue;
          const side1 = getSide(side);
          const side2 = getSide(opp);
          lp.addConstraint(equalTo(side1.x, d.x, side2.x));
          lp.addConstraint(equalTo(side1.y, d.y, side2.y));
        }
      }
    }
  }

  /** The far corner of the gadget/wire run starting at loc; marks its cells as seen. */
  private findEndpoint(config: CellConfiguration, loc: Location, seen: Set<string>): Location {
    const cell = config.getCell(loc);
    switch (cell.cellType) {
      case CellType.EMPTY:
      case CellType.TURN:
      case CellType.CROSSOVER:
        return loc;
      case CellType.WIRE: {
        let d = cell.getInputDirection(0);
        if (seen.has(loc.add(d).key())) d = cell.getOutputDirection(0);
        for (let wire = loc; ; wire = wire.add(d)) {
          if (!config.isValid(wire) || config.getCell(wire).cellType !== CellType.WIRE) return wire.subtract(d);
          seen.add(wire.key());
        }
      }
      case CellType.NODE:
      case CellType.PORT: {
        const id = cell.getId();
        const name = cell.getName();
        const same = (edge: Location) => {
          if (!config.isValid(edge)) return false;
          const c = config.getCell(edge);
          if (c.cellType !== CellType.NODE && c.cellType !== CellType.PORT) return false;
          return c.getName() === name && idEquals(c.getId(), id);
        };
        let x = loc.x;
        while (same(new Location(x, loc.y))) x++;
        let y = loc.y;
        while (same(new Location(loc.x, y))) y++;
        for (let i = loc.x; i < x; i++) for (let j = loc.y; j < y; j++) seen.add(new Location(i, j).key());
        return new Location(x - 1, y - 1);
      }
    }
  }

  private addWireConstraints(lp: LinearProgram, start: Location, end: Location, d: Direction): void {
    const startID = getSide(new Side(start, d.opposite()));
    const endID = getSide(new Side(end, d));
    checkArgument(this.wirer.canWire(d), () => `Cannot wire in direction ${d}`);
    // TODO (from Java): replace thick with a better choice
    const thick = this.wirer.minThickness(d) * 2;
    const minLength = this.wirer.minLength(d, thick);
    // ports are offset, and have min length, then wire thickness
    switch (d) {
      case Direction.NORTH:
        lp.addConstraint(equalTo(endID.x, 0, startID.x));
        lp.addConstraint(atMost(endID.y, minLength, startID.y));
        lp.addConstraint(atLeast({ [endID.x]: 1, [getSlice(end.x).x]: -1 }, 0, {}, thick));
        lp.addConstraint(atLeast({ [getSlice(end.x + 1).x]: 1, [endID.x]: -1 }, 0, {}, thick + 1));
        break;
      case Direction.SOUTH:
        lp.addConstraint(equalTo(startID.x, 0, endID.x));
        lp.addConstraint(atMost(startID.y, minLength, endID.y));
        lp.addConstraint(atLeast({ [startID.x]: 1, [getSlice(start.x).x]: -1 }, 0, {}, thick));
        lp.addConstraint(atLeast({ [getSlice(start.x + 1).x]: 1, [startID.x]: -1 }, 0, {}, thick + 1));
        break;
      case Direction.EAST:
        lp.addConstraint(equalTo(startID.y, 0, endID.y));
        lp.addConstraint(atMost(startID.x, minLength, endID.x));
        lp.addConstraint(atLeast({ [startID.y]: 1, [getSlice(start.y).y]: -1 }, 0, {}, thick));
        lp.addConstraint(atLeast({ [getSlice(start.y + 1).y]: 1, [startID.y]: -1 }, 0, {}, thick + 1));
        break;
      case Direction.WEST:
        lp.addConstraint(equalTo(endID.y, 0, startID.y));
        lp.addConstraint(atMost(endID.x, minLength, startID.x));
        lp.addConstraint(atLeast({ [endID.y]: 1, [getSlice(end.y).y]: -1 }, 0, {}, thick));
        lp.addConstraint(atLeast({ [getSlice(end.y + 1).y]: 1, [endID.y]: -1 }, 0, {}, thick + 1));
        break;
    }
  }

  private addSmallNodeConstraints(lp: LinearProgram, start: Location, end: Location, g: Gadget): void {
    // ports are correctly offset from the gadget offset
    const id = getGadget(start.x, start.y);
    for (const side of [...g.getInputs(), ...g.getOutputs()]) {
      const sideID = getSide(new Side(start, side.direction));
      lp.addConstraint(equalTo(id.x, side.x, sideID.x));
      lp.addConstraint(equalTo(id.y, side.y, sideID.y));
    }
    // gadgets within slice boundaries
    lp.addConstraint(atLeast(id.x, 0, getSlice(start.x).x));
    lp.addConstraint(atLeast(id.y, 0, getSlice(start.y).y));
    lp.addConstraint(atMost(id.x, g.sizeX, getSlice(end.x + 1).x));
    lp.addConstraint(atMost(id.y, g.sizeY, getSlice(end.y + 1).y));
  }

  private addNodeConstraints(config: CellConfiguration, lp: LinearProgram, start: Location, end: Location, g: Gadget): void {
    if (!start.equals(end)) addLargeNodeConstraints(this.wirer, this.gadgets.shifter, config, lp, start, end, g);
    else this.addSmallNodeConstraints(lp, start, end, g);
  }

  private wireRun(cell: Cell, start: Location, end: Location): [Location, Location, Direction] {
    const d = cell.getOutputDirection(0);
    if (start.equals(end)) return [start, end, d];
    const delta = end.subtract(start);
    return Direction.getScalarDirection(delta.x, delta.y) === d ? [start, end, d] : [end, start, d];
  }

  private addConstraints(config: CellConfiguration, lp: LinearProgram, start: Location, end: Location): void {
    const cell = config.getCell(start);
    switch (cell.cellType) {
      case CellType.EMPTY:
        break;
      case CellType.WIRE: {
        const [s, e, d] = this.wireRun(cell, start, end);
        this.addWireConstraints(lp, s, e, d);
        break;
      }
      case CellType.TURN:
        this.addNodeConstraints(config, lp, start, end, this.turnFor(cell));
        break;
      case CellType.CROSSOVER:
        this.addNodeConstraints(config, lp, start, end, this.crossoverFor(cell));
        break;
      case CellType.NODE:
      case CellType.PORT:
        this.addNodeConstraints(config, lp, start, end, this.gadgets.getGadget(cell.getName(), cell.getVariant()));
        break;
    }
  }

  /** Visits each gadget/wire run once, in scan order. */
  private forEachRun(config: CellConfiguration, visit: (start: Location, end: Location) => void): void {
    const seen = new Set<string>();
    for (let x = 0; x < config.sizeX; x++) {
      for (let y = 0; y < config.sizeY; y++) {
        const loc = new Location(x, y);
        if (seen.has(loc.key())) continue;
        seen.add(loc.key());
        visit(loc, this.findEndpoint(config, loc, seen));
      }
    }
  }

  buildLP(config: CellConfiguration): LinearProgram {
    const lp = new LinearProgram();
    lp.setObjective({
      [getSlice(0).x]: -1,
      [getSlice(config.sizeX).x]: 1,
      [getSlice(0).y]: -1,
      [getSlice(config.sizeY).y]: 1,
    });
    this.addBasicConstraints(config, lp);
    // ports match gadget offsets, and gadget boundaries match up to the slices
    this.forEachRun(config, (start, end) => this.addConstraints(config, lp, start, end));
    return lp;
  }

  private placeWire(config: GadgetConfiguration, sol: ReadonlyMap<string, number>, start: Location, end: Location, d: Direction): void {
    const startID = getSide(new Side(start, d.opposite()));
    const endID = getSide(new Side(end, d));
    checkArgument(this.wirer.canWire(d), () => `Cannot wire in direction ${d}`);
    const thick = this.wirer.minThickness(d) * 2;
    const startX = roundAndCheck(sol.get(startID.x));
    const startY = roundAndCheck(sol.get(startID.y));
    const endX = roundAndCheck(sol.get(endID.x));
    const endY = roundAndCheck(sol.get(endID.y));
    const length = Math.abs(endX + endY - startX - startY) + 1;
    const wire = this.wirer.wire(new Side(startX, startY, d.opposite()), length, thick);
    const origin = new Location(0, 0);
    checkState(config.canConnectConfig(origin, wire), () => `Could not connect wire from ${start} to ${end}`);
    config.connectConfig(origin, wire);
  }

  private placeNode(
    cellConfig: CellConfiguration,
    gadgetConfig: GadgetConfiguration,
    sol: ReadonlyMap<string, number>,
    start: Location,
    end: Location,
    g: Gadget,
  ): number {
    if (!start.equals(end)) {
      return placeLargeNode(this.wirer, this.gadgets.shifter, cellConfig, gadgetConfig, sol, start, end, g);
    }
    const id = getGadget(start.x, start.y);
    const offset = new Location(roundAndCheck(sol.get(id.x)), roundAndCheck(sol.get(id.y)));
    checkState(gadgetConfig.canConnect(offset, g), () => `Could not place ${g.name} at ${offset} (cell ${start})`);
    return gadgetConfig.connect(offset, g);
  }

  private placeGadget(
    cellConfig: CellConfiguration,
    gadgetConfig: GadgetConfiguration,
    sol: ReadonlyMap<string, number>,
    start: Location,
    end: Location,
    nodeGadgets: Map<string, number>,
  ): void {
    const cell = cellConfig.getCell(start);
    switch (cell.cellType) {
      case CellType.EMPTY:
        break;
      case CellType.WIRE: {
        const [s, e, d] = this.wireRun(cell, start, end);
        this.placeWire(gadgetConfig, sol, s, e, d);
        break;
      }
      case CellType.TURN:
        this.placeNode(cellConfig, gadgetConfig, sol, start, end, this.turnFor(cell));
        break;
      case CellType.CROSSOVER:
        this.placeNode(cellConfig, gadgetConfig, sol, start, end, this.crossoverFor(cell));
        break;
      case CellType.NODE:
      case CellType.PORT:
        nodeGadgets.set(
          idKey(cell.getId()),
          this.placeNode(cellConfig, gadgetConfig, sol, start, end, this.gadgets.getGadget(cell.getName(), cell.getVariant())),
        );
        break;
    }
  }

  placeGadgets(
    cellConfig: CellConfiguration,
    sol: ReadonlyMap<string, number>,
  ): { config: GadgetConfiguration; nodeGadgets: Map<string, number> } {
    const config = new GadgetConfiguration();
    const nodeGadgets = new Map<string, number>();
    this.forEachRun(cellConfig, (start, end) => this.placeGadget(cellConfig, config, sol, start, end, nodeGadgets));
    return { config, nodeGadgets };
  }

  /** Width and height of the placement of cellConfig, without placing gadgets. */
  measure(cellConfig: CellConfiguration): { width: number; height: number } {
    const solution = this.solver.solve(this.buildLP(cellConfig));
    const width = (solution.get(getSlice(cellConfig.sizeX).x) ?? 0) - (solution.get(getSlice(0).x) ?? 0);
    const height = (solution.get(getSlice(cellConfig.sizeY).y) ?? 0) - (solution.get(getSlice(0).y) ?? 0);
    return { width, height };
  }

  place(cellConfig: CellConfiguration): PlacementResult {
    const lp = this.buildLP(cellConfig);
    const solution = this.solver.solve(lp);
    const violations = findViolations(lp, solution);
    checkState(violations.length === 0, () => `LP solution violates ${violations.length} constraints`);
    const { config, nodeGadgets } = this.placeGadgets(cellConfig, solution);
    const width = (solution.get(getSlice(cellConfig.sizeX).x) ?? 0) - (solution.get(getSlice(0).x) ?? 0);
    const height = (solution.get(getSlice(cellConfig.sizeY).y) ?? 0) - (solution.get(getSlice(0).y) ?? 0);
    return { config, nodeGadgets, lp, solution, width, height };
  }
}
