import type { GadgetConfiguration } from '../types/configuration/gadgetConfiguration';
import type { Gadget } from '../types/gadget';

export type GadgetKind = 'node' | 'wire' | 'turn' | 'crossover' | 'other';

/** Size measures of a gadget placement, computed from the placement alone. */
export interface PlacementStats {
  /** Bounding box of all gadgets, from the origin. */
  sizeX: number;
  sizeY: number;
  area: number;
  gadgets: Record<GadgetKind, number>;
  /** Cells covered by node gadgets and by routing gadgets. */
  nodeCells: number;
  routingCells: number;
  /** Fraction of the bounding box covered by gadgets. */
  fill: number;
}

/** Routing gadgets are classified by their ports: 1:1 straight (wire) or bent (turn), or 2:2 (crossover). */
export function routingKind(g: Gadget): GadgetKind {
  if (g.getInputSize() === 1 && g.getOutputSize() === 1) {
    return g.getInput(0).direction === g.getOutput(0).direction.opposite() ? 'wire' : 'turn';
  }
  if (g.getInputSize() === 2 && g.getOutputSize() === 2) return 'crossover';
  return 'other';
}

export function placementStats(config: GadgetConfiguration, nodeGadgets: ReadonlyMap<string, number>): PlacementStats {
  const nodeIds = new Set(nodeGadgets.values());
  const gadgets: Record<GadgetKind, number> = { node: 0, wire: 0, turn: 0, crossover: 0, other: 0 };
  let sizeX = 0;
  let sizeY = 0;
  let nodeCells = 0;
  let routingCells = 0;
  for (const { id, gadget, offset } of config.getPlacements()) {
    sizeX = Math.max(sizeX, offset.x + gadget.sizeX);
    sizeY = Math.max(sizeY, offset.y + gadget.sizeY);
    const cells = gadget.sizeX * gadget.sizeY;
    if (nodeIds.has(id)) {
      gadgets.node++;
      nodeCells += cells;
    } else {
      gadgets[routingKind(gadget)]++;
      routingCells += cells;
    }
  }
  const area = sizeX * sizeY;
  return { sizeX, sizeY, area, gadgets, nodeCells, routingCells, fill: area === 0 ? 0 : (nodeCells + routingCells) / area };
}
