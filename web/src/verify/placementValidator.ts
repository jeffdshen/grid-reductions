import { type Cell, CellType, idKey } from '../types/configuration/cells';
import type { AtomicConfiguration } from '../types/configuration/atomicConfiguration';
import type { CellConfiguration } from '../types/configuration/cellConfiguration';
import type { GadgetConfiguration } from '../types/configuration/gadgetConfiguration';
import { NodeType } from '../types/configuration/nodes';
import type { Gadget } from '../types/gadget';
import { Location } from '../types/location';
import type { Side } from '../types/side';

/** Directed connections "from:outPort->to:inPort" between nodes, keyed by idKey of node ids. */
export type Netlist = Set<string>;

function edge(fromNode: string, outPort: number, toNode: string, inPort: number): string {
  return `${fromNode}:${outPort}->${toNode}:${inPort}`;
}

function isNodeCell(c: Cell): boolean {
  return c.cellType === CellType.NODE || c.cellType === CellType.PORT;
}

/** Connections between atomic nodes, ignoring the top-level INPUT/OUTPUT nodes. */
export function atomicNetlist(config: AtomicConfiguration): Netlist {
  const out: Netlist = new Set();
  for (const node of config.getNodes()) {
    for (let i = 0; i < node.outputSize(); i++) {
      const to = config.getConnectingPort(node.getOutputPort(i));
      if (config.getNode(to.context, to.port.id).getType() !== NodeType.LABELLED) continue;
      out.add(edge(idKey(node.id), i, idKey(to.id), to.port.portNumber));
    }
  }
  return out;
}

/**
 * Connections between node cells of a layout, traced through wire, turn and crossover cells.
 * Throws if a trace leaves the grid or enters a cell that cannot accept it.
 */
export function cellNetlist(config: CellConfiguration): Netlist {
  const out: Netlist = new Set();
  const limit = config.sizeX * config.sizeY * 2;
  for (let x = 0; x < config.sizeX; x++) {
    for (let y = 0; y < config.sizeY; y++) {
      const cell = config.getCellXY(x, y);
      if (!isNodeCell(cell)) continue;
      for (const d of cell.getOutputDirections()) {
        const where = `trace from (${x}, ${y}) ${d}`;
        let loc = new Location(x, y);
        let dir = d;
        for (let steps = 0; ; steps++) {
          if (steps > limit) throw new Error(`Cycle in ${where}`);
          loc = loc.add(dir);
          if (!config.isValid(loc)) throw new Error(`${where} leaves the grid at ${loc}`);
          const next = config.getCell(loc);
          const from = dir.opposite();
          if (!next.getInputDirections().includes(from)) throw new Error(`Cell ${loc} has no input from ${from} (${where})`);
          if (isNodeCell(next)) {
            out.add(edge(idKey(cell.getId()), cell.getPortNumber(d), idKey(next.getId()), next.getPortNumber(from)));
            break;
          }
          // wires and crossovers pass straight through; turns have a single output
          if (next.cellType === CellType.TURN) dir = next.getOutputDirection(0);
          if (!next.getOutputDirections().includes(dir)) throw new Error(`Cell ${loc} has no output to ${dir} (${where})`);
        }
      }
    }
  }
  return out;
}

export interface PlacementCheck {
  errors: string[];
  /** Connections between node gadgets, keyed by the logical node ids. */
  netlist: Netlist;
  /** Bounding box of all placed gadgets (from the origin). */
  sizeX: number;
  sizeY: number;
}

interface PortRef {
  id: number;
  port: number;
}

/**
 * Checks a gadget placement physically: gadgets must not overlap or have negative offsets, every port
 * must face a port of the opposite kind, and tracing each node output through routing gadgets (any
 * gadget that is not a node; they map input k to output k) must reach a node input.
 */
export function checkPlacement(config: GadgetConfiguration, nodeGadgets: ReadonlyMap<string, number>): PlacementCheck {
  const errors: string[] = [];
  const placements = [...config.getPlacements()];
  const byId = new Map(placements.map((p) => [p.id, p]));
  const nodeOf = new Map<number, string>();
  for (const [node, id] of nodeGadgets) nodeOf.set(id, node);

  const occupied = new Map<string, number>();
  let sizeX = 0;
  let sizeY = 0;
  for (const { id, gadget, offset } of placements) {
    if (offset.x < 0 || offset.y < 0) errors.push(`Gadget ${id} (${gadget.name}) at negative offset ${offset}`);
    sizeX = Math.max(sizeX, offset.x + gadget.sizeX);
    sizeY = Math.max(sizeY, offset.y + gadget.sizeY);
    for (let i = 0; i < gadget.sizeX; i++) {
      for (let j = 0; j < gadget.sizeY; j++) {
        const key = `${offset.x + i},${offset.y + j}`;
        const other = occupied.get(key);
        if (other !== undefined) errors.push(`Gadgets ${other} and ${id} (${gadget.name}) overlap at ${key}`);
        else occupied.set(key, id);
      }
    }
  }

  const inputs = new Map<string, PortRef>();
  const outputs = new Map<string, PortRef>();
  for (const { id, gadget, offset } of placements) {
    gadget.getInputs().forEach((s, port) => inputs.set(s.add(offset).key(), { id, port }));
    gadget.getOutputs().forEach((s, port) => outputs.set(s.add(offset).key(), { id, port }));
  }
  const facing = (s: Side) => s.opposite().key();
  for (const { id, gadget, offset } of placements) {
    for (const s of gadget.getInputs()) {
      const side = s.add(offset);
      if (!outputs.has(facing(side))) errors.push(`Dangling input ${side} of ${id} (${gadget.name})`);
    }
    for (const s of gadget.getOutputs()) {
      const side = s.add(offset);
      if (!inputs.has(facing(side))) errors.push(`Dangling output ${side} of ${id} (${gadget.name})`);
    }
  }

  const netlist: Netlist = new Set();
  const outputSide = (g: Gadget, offset: Location, port: number) => g.getOutput(port).add(offset);
  for (const [node, id] of nodeGadgets) {
    const start = byId.get(id);
    if (start === undefined) {
      errors.push(`Node ${node} has no gadget ${id}`);
      continue;
    }
    for (let port = 0; port < start.gadget.getOutputSize(); port++) {
      let side = outputSide(start.gadget, start.offset, port);
      for (let steps = 0; ; steps++) {
        const next = inputs.get(facing(side));
        if (next === undefined || steps > placements.length) {
          errors.push(`Trace from ${node}:${port} ended at ${side}`);
          break;
        }
        const target = nodeOf.get(next.id);
        if (target !== undefined) {
          netlist.add(edge(node, port, target, next.port));
          break;
        }
        const { gadget, offset } = byId.get(next.id) as (typeof placements)[number];
        if (gadget.getOutputSize() !== gadget.getInputSize()) {
          errors.push(`Routing gadget ${next.id} (${gadget.name}) does not map inputs to outputs 1:1`);
          break;
        }
        side = outputSide(gadget, offset, next.port);
      }
    }
  }
  return { errors, netlist, sizeX, sizeY };
}

/** Human-readable differences between two netlists. */
export function diffNetlists(expected: Netlist, actual: Netlist): string[] {
  const diffs: string[] = [];
  for (const e of expected) if (!actual.has(e)) diffs.push(`missing ${e}`);
  for (const e of actual) if (!expected.has(e)) diffs.push(`unexpected ${e}`);
  return diffs;
}

/** Full check of a placement against its layout, and optionally of the layout against the atomic configuration. */
export function validatePlacement(
  layout: CellConfiguration,
  config: GadgetConfiguration,
  nodeGadgets: ReadonlyMap<string, number>,
  atomic?: AtomicConfiguration,
): PlacementCheck {
  const check = checkPlacement(config, nodeGadgets);
  const logical = cellNetlist(layout);
  check.errors.push(...diffNetlists(logical, check.netlist).map((d) => `placement vs layout: ${d}`));
  if (atomic !== undefined) {
    check.errors.push(...diffNetlists(atomicNetlist(atomic), logical).map((d) => `layout vs atomic: ${d}`));
  }
  return check;
}
