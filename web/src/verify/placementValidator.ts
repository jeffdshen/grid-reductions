import { type Cell, CellType, idKey } from '../types/configuration/cells';
import type { AtomicConfiguration } from '../types/configuration/atomicConfiguration';
import type { CellConfiguration } from '../types/configuration/cellConfiguration';
import type { GadgetConfiguration } from '../types/configuration/gadgetConfiguration';
import { NodeType } from '../types/configuration/nodes';
import type { Gadget } from '../types/gadget';
import { Location } from '../types/location';
import type { Side } from '../types/side';

/**
 * A labelled circuit: node labels and directed connections "from:outPort->to:inPort", with nodes keyed
 * by idKey of their ids.
 */
export interface Netlist {
  labels: Map<string, string>;
  edges: Set<string>;
}

function emptyNetlist(): Netlist {
  return { labels: new Map(), edges: new Set() };
}

function edge(fromNode: string, outPort: number, toNode: string, inPort: number): string {
  return `${fromNode}:${outPort}->${toNode}:${inPort}`;
}

function isNodeCell(c: Cell): boolean {
  return c.cellType === CellType.NODE || c.cellType === CellType.PORT;
}

/** Connections between atomic nodes, ignoring the top-level INPUT/OUTPUT nodes. */
export function atomicNetlist(config: AtomicConfiguration): Netlist {
  const out = emptyNetlist();
  for (const node of config.getNodes()) {
    if (node.getType() === NodeType.LABELLED) out.labels.set(idKey(node.id), node.getName());
    for (let i = 0; i < node.outputSize(); i++) {
      const to = config.getConnectingPort(node.getOutputPort(i));
      if (config.getNode(to.context, to.port.id).getType() !== NodeType.LABELLED) continue;
      out.edges.add(edge(idKey(node.id), i, idKey(to.id), to.port.portNumber));
    }
  }
  return out;
}

/**
 * Connections between node cells of a layout, traced through wire, turn and crossover cells.
 * Throws if a trace leaves the grid or enters a cell that cannot accept it.
 */
export function cellNetlist(config: CellConfiguration): Netlist {
  const out = emptyNetlist();
  const limit = config.sizeX * config.sizeY * 2;
  for (let x = 0; x < config.sizeX; x++) {
    for (let y = 0; y < config.sizeY; y++) {
      const cell = config.getCellXY(x, y);
      if (!isNodeCell(cell)) continue;
      out.labels.set(idKey(cell.getId()), cell.getName());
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
            out.edges.add(edge(idKey(cell.getId()), cell.getPortNumber(d), idKey(next.getId()), next.getPortNumber(from)));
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
  /** Node gadget labels (gadget names) and connections, keyed by the logical node ids. */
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
 * gadget that is not a node; they map input k to output k) must reach a node input. Every input of
 * every routing gadget must lie on such a trace, so there are no unused gadgets (e.g. wire loops).
 */
export function checkPlacement(config: GadgetConfiguration, nodeGadgets: ReadonlyMap<string, number>): PlacementCheck {
  const errors: string[] = [];
  const placements = [...config.getPlacements()];
  const byId = new Map(placements.map((p) => [p.id, p]));
  const nodeOf = new Map<number, string>();
  for (const [node, id] of nodeGadgets) {
    const other = nodeOf.get(id);
    if (other !== undefined) errors.push(`Nodes ${other} and ${node} share gadget ${id}`);
    nodeOf.set(id, node);
  }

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

  const netlist = emptyNetlist();
  const traced = new Set<string>();
  const outputSide = (g: Gadget, offset: Location, port: number) => g.getOutput(port).add(offset);
  for (const [node, id] of nodeGadgets) {
    const start = byId.get(id);
    if (start === undefined) {
      errors.push(`Node ${node} has no gadget ${id}`);
      continue;
    }
    netlist.labels.set(node, start.gadget.name);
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
          netlist.edges.add(edge(node, port, target, next.port));
          break;
        }
        traced.add(`${next.id}:${next.port}`);
        const { gadget, offset } = byId.get(next.id) as (typeof placements)[number];
        if (gadget.getOutputSize() !== gadget.getInputSize()) {
          errors.push(`Routing gadget ${next.id} (${gadget.name}) does not map inputs to outputs 1:1`);
          break;
        }
        side = outputSide(gadget, offset, next.port);
      }
    }
  }
  for (const { id, gadget } of placements) {
    if (nodeOf.has(id)) continue;
    const unused = gadget.getInputSize() === 0 ? [-1] : gadget.getInputs().map((_, port) => port);
    if (unused.some((port) => !traced.has(`${id}:${port}`))) errors.push(`Gadget ${id} (${gadget.name}) is not on any trace`);
  }
  return { errors, netlist, sizeX, sizeY };
}

/** Human-readable differences between two netlists. */
export function diffNetlists(expected: Netlist, actual: Netlist): string[] {
  const diffs: string[] = [];
  for (const [node, label] of expected.labels) {
    const other = actual.labels.get(node);
    if (other === undefined) diffs.push(`missing node ${node} (${label})`);
    else if (other !== label) diffs.push(`node ${node} is ${other}, expected ${label}`);
  }
  for (const [node, label] of actual.labels) if (!expected.labels.has(node)) diffs.push(`unexpected node ${node} (${label})`);
  for (const e of expected.edges) if (!actual.edges.has(e)) diffs.push(`missing ${e}`);
  for (const e of actual.edges) if (!expected.edges.has(e)) diffs.push(`unexpected ${e}`);
  return diffs;
}

/** What a placement should implement: the circuit, and/or the layout it was aligned from. */
export interface PlacementReference {
  atomic?: AtomicConfiguration;
  layout?: CellConfiguration;
}

/**
 * Full check of a placement: its physical soundness, and that its labelled circuit equals the atomic
 * configuration's and/or the layout's. With both, the layout is also checked against the atomic
 * configuration, to tell planarization errors from alignment errors.
 */
export function validatePlacement(
  config: GadgetConfiguration,
  nodeGadgets: ReadonlyMap<string, number>,
  reference: PlacementReference,
): PlacementCheck {
  const check = checkPlacement(config, nodeGadgets);
  const { atomic, layout } = reference;
  if (atomic === undefined && layout === undefined) throw new Error('validatePlacement needs an atomic configuration or a layout');
  const expected = atomic === undefined ? undefined : atomicNetlist(atomic);
  if (expected !== undefined) {
    check.errors.push(...diffNetlists(expected, check.netlist).map((d) => `placement vs atomic: ${d}`));
  }
  if (layout !== undefined) {
    const logical = cellNetlist(layout);
    check.errors.push(...diffNetlists(logical, check.netlist).map((d) => `placement vs layout: ${d}`));
    if (expected !== undefined) {
      check.errors.push(...diffNetlists(expected, logical).map((d) => `layout vs atomic: ${d}`));
    }
  }
  return check;
}
