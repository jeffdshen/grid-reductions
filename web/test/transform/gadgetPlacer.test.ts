import { getRotations, getSymmetries } from '../../src/transform/gadgetUtils';
import { LPGadgetPlacer } from '../../src/transform/lpGadgetPlacer';
import { GadgetSet } from '../../src/transform/planar/gadgetSet';
import { CellConfiguration } from '../../src/types/configuration/cellConfiguration';
import { CellType, CrossoverCell, PortCell, TurnCell, WireCell } from '../../src/types/configuration/cells';
import { Direction } from '../../src/types/direction';
import { validatePlacement } from '../../src/verify/placementValidator';
import { readTestGadget } from '../helpers/resources';

const { NORTH, SOUTH, EAST, WEST } = Direction;

const gadget = (name: string) => readTestGadget(`transform/${name}.txt`);

/** Adds a clockwise NOT loop spanning [x0, x1] x [y0, y1], turning wires it crosses into crossovers. */
function addNotLoop(grid: CellConfiguration, x0: number, y0: number, x1: number, y1: number, id: number): void {
  const wire = (x: number, y: number, d: Direction) => {
    const cell = grid.getCellXY(x, y);
    grid.put(cell.cellType === CellType.WIRE ? new CrossoverCell(cell.getOutputDirection(0), d) : WireCell.getWire(d), x, y);
  };
  for (let x = x0 + 1; x < x1; x++) {
    wire(x, y0, EAST);
    wire(x, y1, WEST);
  }
  for (let y = y0 + 1; y < y1; y++) {
    wire(x1, y, SOUTH);
    wire(x0, y, NORTH);
  }
  grid.put(new TurnCell(SOUTH, EAST), x0, y0);
  grid.put(
    new PortCell(
      'NOT',
      [id],
      [WEST],
      [SOUTH],
      new Map([
        [WEST, 0],
        [SOUTH, 0],
      ]),
    ),
    x1,
    y0,
  );
  grid.put(new TurnCell(NORTH, WEST), x1, y1);
  grid.put(new TurnCell(EAST, NORTH), x0, y1);
}

/** Two NOT loops crossing each other twice. */
function crossingLoops(): CellConfiguration {
  const grid = new CellConfiguration(7, 7);
  addNotLoop(grid, 0, 2, 4, 6, 0);
  addNotLoop(grid, 2, 0, 6, 4, 1);
  return grid;
}

describe('LPGadgetPlacer', () => {
  it.each([
    ['short', ['wire-3x2', 'wire-3x3']],
    ['fat', ['wire-3x6', 'wire-6x4', 'wire-9x4']],
  ])('places wires, turns, crossovers and nodes with %s wires', (_name, wireNames) => {
    const gadgets = new GadgetSet(
      wireNames.map(gadget).flatMap(getSymmetries),
      getSymmetries(gadget('turn')),
      getRotations(gadget('crossover')),
      gadget('empty'),
      [gadget('bigand'), gadget('not')],
    );
    const layout = crossingLoops();
    const placement = new LPGadgetPlacer(gadgets).place(layout);
    const check = validatePlacement(placement.config, placement.nodeGadgets, { layout: layout });
    expect(check.errors).toEqual([]);
    expect(check.netlist.edges.size).toBe(2);
    const grid = placement.config.toGrid(gadgets.empty);
    expect([check.sizeX, check.sizeY]).toEqual([grid.sizeX, grid.sizeY]);
  });
});
