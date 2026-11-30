import type { CellConfiguration } from '../../types/configuration/cellConfiguration';
import type { GadgetConfiguration } from '../../types/configuration/gadgetConfiguration';
import { Direction } from '../../types/direction';
import type { Gadget } from '../../types/gadget';
import { Location } from '../../types/location';
import { Side } from '../../types/side';
import { checkState } from '../../utils/preconditions';
import { getGadgetPorts } from '../gadgetUtils';
import { countCellsInDir, getBoundaryAsMap, getFarCorner, getPorts } from '../gridUtils';
import { atLeast, atMost, equalTo } from '../lp/constraint';
import type { LinearProgram } from '../lp/linearProgram';
import type { Shifter } from '../wiring/shifter';
import type { Wirer } from '../wiring/wirer';
import {
  getBoundaryStartDir,
  getGadget,
  getSide,
  getSliceOfSide,
  idsLengthAtLeast,
  roundAndCheck,
  sidesLengthAtLeast,
} from './placerUtils';

/**
 * A gadget occupying more than one cell in the cell configuration. Its ports are connected to the
 * boundary of its cell block through wires plus a shifter on each side.
 */
class LargeNodeBase {
  protected readonly gridPorts: Map<Direction, Side[]>;
  protected readonly gridSides: Map<Direction, Side[]>;
  protected readonly gadgetPorts: Map<Direction, Side[]>;

  constructor(
    protected readonly wirer: Wirer,
    protected readonly shifter: Shifter,
    cellConfig: CellConfiguration,
    protected readonly start: Location,
    end: Location,
    protected readonly g: Gadget,
  ) {
    const startDir = getBoundaryStartDir();
    this.gridPorts = getPorts(cellConfig, new Side(start, startDir), end);
    this.gridSides = getBoundaryAsMap(new Side(start, startDir), end);
    this.gadgetPorts = getGadgetPorts(g, new Side(0, 0, startDir), getFarCorner(g));
  }

  protected ports(d: Direction): Side[] {
    return this.gadgetPorts.get(d) as Side[];
  }

  protected isOutputList(d: Direction): boolean[] {
    return this.ports(d).map((s) => this.g.isOutput(s));
  }

  protected isInputList(d: Direction): boolean[] {
    return this.ports(d).map((s) => this.g.isInput(s));
  }

  protected getShifterThickness(d: Direction): number {
    return this.shifter.minThickness(d, this.isOutputList(d));
  }

  protected getShifterLength(d: Direction, thickness: number): number {
    return this.shifter.minLength(d, this.isOutputList(d), thickness);
  }
}

class LargeNodeConstraint extends LargeNodeBase {
  constructor(
    wirer: Wirer,
    shifter: Shifter,
    config: CellConfiguration,
    private readonly lp: LinearProgram,
    start: Location,
    end: Location,
    g: Gadget,
  ) {
    super(wirer, shifter, config, start, end, g);
  }

  add(): void {
    for (const d of Direction.values()) {
      this.addSideAlignment(d);
      this.addSlice(d);
      this.addMinSeparation(d);
      this.addThicknessCW(d);
      this.addThicknessACW(d);
      this.addOffset(d);
    }
  }

  /** All the boundary sides in a direction are aligned. */
  private addSideAlignment(d: Direction): void {
    const list = this.gridSides.get(d) as Side[];
    const first = getSide(list[0]);
    for (let i = 1; i < list.length; i++) {
      const id = getSide(list[i]);
      this.lp.addConstraint(list[i].direction.isY() ? equalTo(id.y, 0, first.y) : equalTo(id.x, 0, first.x));
    }
  }

  /** The primary side is within slice boundaries. */
  private addSlice(d: Direction): void {
    const s = (this.gridSides.get(d) as Side[])[0];
    const id = getSide(s);
    const slice = getSliceOfSide(s);
    const v = s.direction.isY() ? id.y : id.x;
    this.lp.addConstraint(s.direction.isPositive() ? atMost(v, 1, slice) : atLeast(v, 0, slice));
  }

  /** Min separation between outer wires. */
  private addMinSeparation(d: Direction): void {
    if (this.ports(d).length === 0) return;
    const minSepOut = this.shifter.minSeparation(d, false, this.isInputList(d));
    const portList = this.gridPorts.get(d) as Side[];
    for (let i = 0; i < portList.length - 1; i++) {
      this.lp.addConstraint(sidesLengthAtLeast(portList[i], portList[i + 1], d.clockwise(), minSepOut[i] + 1));
    }
  }

  private addThicknessACW(d: Direction): void {
    if (this.ports(d).length === 0) return;
    const acw = d.anticlockwise();
    const thickness = this.getShifterThickness(d);
    const length = this.ports(acw).length === 0 ? 0 : this.getShifterLength(acw, this.getShifterThickness(acw));
    const first = (this.gridPorts.get(d) as Side[])[0];
    this.lp.addConstraint(sidesLengthAtLeast((this.gridSides.get(acw) as Side[])[0], first, acw, thickness + length));
  }

  private addThicknessCW(d: Direction): void {
    if (this.ports(d).length === 0) return;
    const cw = d.clockwise();
    const thickness = this.getShifterThickness(d);
    const length = this.ports(cw).length === 0 ? 0 : this.getShifterLength(cw, this.getShifterThickness(cw));
    const list = this.gridPorts.get(d) as Side[];
    this.lp.addConstraint(
      sidesLengthAtLeast((this.gridSides.get(cw) as Side[])[0], list[list.length - 1], cw, thickness + length),
    );
  }

  private getOffsetLength(d: Direction): number {
    let length = countCellsInDir(this.g, new Location(0, 0), d);
    if (this.ports(d).length === 0) return length;
    const thickness = this.getShifterThickness(d);
    // TODO (from Java): the wire could also be in the opposite direction
    length += this.wirer.minLength(d, this.wirer.minThickness(d)) + this.getShifterLength(d, thickness);
    return length;
  }

  private getOffsetCWThickness(d: Direction): number {
    const cw = d.clockwise();
    const cells = countCellsInDir(this.g, new Location(0, 0), d);
    if (this.ports(cw).length === 0) return cells;
    const port = this.ports(cw)[0].dot(d);
    const thickness = this.getShifterThickness(cw);
    if (this.ports(d).length === 0) return cells + thickness - port;
    const length = this.getShifterLength(d, this.getShifterThickness(d));
    return cells + thickness + length - port;
  }

  private getOffsetACWThickness(d: Direction): number {
    const acw = d.anticlockwise();
    const cells = countCellsInDir(this.g, new Location(0, 0), d);
    const acwPorts = this.ports(acw);
    if (acwPorts.length === 0) return cells;
    const port = acwPorts[acwPorts.length - 1].dot(d);
    const thickness = this.getShifterThickness(acw);
    if (this.ports(d).length === 0) return cells + thickness - port;
    const length = this.getShifterLength(d, this.getShifterThickness(d));
    return cells + thickness + length - port;
  }

  /** The gadget is far enough from the sides to fit wires and shifters. */
  private addOffset(d: Direction): void {
    const id = getGadget(this.start.x, this.start.y);
    const sideID = getSide((this.gridSides.get(d) as Side[])[0]);
    const length = Math.max(this.getOffsetLength(d), this.getOffsetACWThickness(d), this.getOffsetCWThickness(d));
    this.lp.addConstraint(idsLengthAtLeast(id, sideID, d, length));
  }
}

class LargeNodePlacer extends LargeNodeBase {
  constructor(
    wirer: Wirer,
    shifter: Shifter,
    cellConfig: CellConfiguration,
    private readonly config: GadgetConfiguration,
    private readonly sol: ReadonlyMap<string, number>,
    start: Location,
    end: Location,
    g: Gadget,
  ) {
    super(wirer, shifter, cellConfig, start, end, g);
  }

  /** Places the node gadget plus its wires and shifters; returns the node gadget's id. */
  place(): number {
    const id = getGadget(this.start.x, this.start.y);
    const offset = new Location(roundAndCheck(this.sol.get(id.x)), roundAndCheck(this.sol.get(id.y)));
    checkState(this.config.canConnect(offset, this.g), () => `Could not place multinode ${this.g.name} at ${offset}`);
    const gadgetId = this.config.connect(offset, this.g);
    const origin = new Location(0, 0);
    for (const d of Direction.values()) {
      const ports = this.ports(d);
      if (ports.length === 0) continue;
      const out = this.g.isOutput(ports[0]);
      const thickness = this.getShifterThickness(d);
      const length = this.getShifterLength(d, thickness);
      const outer: Side[] = [];
      const inner: Side[] = [];
      const grid = this.gridPorts.get(d) as Side[];
      for (let i = 0; i < grid.length; i++) {
        const gadgetSide = ports[i].add(offset);
        const sideID = getSide(grid[i]);
        const sideOffset = new Location(roundAndCheck(this.sol.get(sideID.x)), roundAndCheck(this.sol.get(sideID.y)));
        outer.push(new Side(sideOffset, d));
        const dist = sideOffset.dot(d) - gadgetSide.dot(d) - length;
        inner.push(gadgetSide.add(d, dist).opposite());
        const wireInput = out ? gadgetSide.opposite() : gadgetSide.add(d, dist);
        const wireDir = wireInput.direction.opposite();
        const wire = this.wirer.wire(wireInput, dist, this.wirer.minThickness(wireDir));
        checkState(this.config.canConnectConfig(origin, wire), () => `Could not connect wire for multinode ${this.start}`);
        this.config.connectConfig(origin, wire);
      }
      const shift = this.shifter.shift(inner, outer, this.isOutputList(d), thickness);
      checkState(this.config.canConnectConfig(origin, shift), () => `Could not connect shifter for multinode ${this.start}`);
      this.config.connectConfig(origin, shift);
    }
    return gadgetId;
  }
}

export function addLargeNodeConstraints(
  wirer: Wirer,
  shifter: Shifter,
  config: CellConfiguration,
  lp: LinearProgram,
  start: Location,
  end: Location,
  g: Gadget,
): void {
  new LargeNodeConstraint(wirer, shifter, config, lp, start, end, g).add();
}

export function placeLargeNode(
  wirer: Wirer,
  shifter: Shifter,
  cellConfig: CellConfiguration,
  config: GadgetConfiguration,
  sol: ReadonlyMap<string, number>,
  start: Location,
  end: Location,
  g: Gadget,
): number {
  return new LargeNodePlacer(wirer, shifter, cellConfig, config, sol, start, end, g).place();
}
