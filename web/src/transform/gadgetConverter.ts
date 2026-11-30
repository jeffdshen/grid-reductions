import { NodeCell } from '../types/configuration/cells';
import { CellConfiguration } from '../types/configuration/cellConfiguration';
import { Direction } from '../types/direction';
import type { Gadget } from '../types/gadget';
import { Side } from '../types/side';
import { getCorner } from './gridUtils';

/**
 * Converts a gadget into a minimal cell configuration: a block of node cells, just large enough to hold
 * the gadget's ports on each side in clockwise order, with the ports placed on its boundary.
 */
export function gadgetToCellConfiguration(g: Gadget, id: readonly number[], variant?: string): CellConfiguration {
  let sizeX = 1;
  let sizeY = 1;
  for (const d of Direction.values()) {
    const step = d.clockwise();
    let count = 0;
    for (let loc = getCorner(g, d, step.opposite()); g.isValid(loc); loc = loc.add(step)) {
      const side = new Side(loc, d);
      if (g.isInput(side) || g.isOutput(side)) count++;
    }
    sizeX = Math.max(sizeX, count * Math.abs(step.x));
    sizeY = Math.max(sizeY, count * Math.abs(step.y));
  }
  const grid = new CellConfiguration(new NodeCell(g.name, id, variant), sizeX, sizeY);
  for (const d of Direction.values()) {
    const step = d.clockwise();
    let side = new Side(getCorner(grid, d, step.opposite()), d);
    let gadgetSide = new Side(getCorner(g, d, step.opposite()), d);
    for (; grid.isValid(side.location); side = side.add(step), gadgetSide = gadgetSide.add(step)) {
      while (g.isValid(gadgetSide.location) && !(g.isInput(gadgetSide) || g.isOutput(gadgetSide))) {
        gadgetSide = gadgetSide.add(step);
      }
      if (!g.isValid(gadgetSide.location)) continue;
      const isInput = g.isInput(gadgetSide);
      grid.putPort(side, isInput, isInput ? g.getInputNumber(gadgetSide) : g.getOutputNumber(gadgetSide));
    }
  }
  return grid;
}
