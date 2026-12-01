import type { AtomicConfiguration } from '../../types/configuration/atomicConfiguration';
import { CellConfiguration } from '../../types/configuration/cellConfiguration';
import type { AtomicNode } from '../../types/configuration/nodes';
import type { Location } from '../../types/location';
import { checkArgument, IllegalStateError } from '../../utils/preconditions';
import { type Random, seededRandom } from '../../utils/random';
import { gadgetToCellConfiguration } from '../gadgetConverter';
import { LPGadgetPlacer } from '../lpGadgetPlacer';
import { BaseCost, type CostFunction, IncrementalCost } from './costFunction';
import { DijkstrasPather } from './dijkstrasPather';
import type { GadgetSet } from './gadgetSet';
import { GridExpander } from './gridExpander';
import {
  deleteNode,
  deleteSlices,
  findPort,
  findReplacement,
  findReplacements,
  getPlacements,
  putInputPath,
  putOutputPath,
} from './planarUtils';

export interface PlanarizerProgress {
  step: number;
  cost: number;
  sizeX: number;
  sizeY: number;
}

export interface PlanarizerOptions {
  /** Random source used to drop ports when re-placing nodes (Java used Math.random). */
  random?: Random;
  /** Number of re-placement iterations. Default 8, or 16 (as in Java) with candidates 0. */
  iterations?: number;
  /** Iterations (counting down) below which the incremental cost is used (Java: 4). */
  incrementalBelow?: number;
  /** Probability step for ignoring ports, multiplied by the iteration index (Java: 0.04). */
  ignoreStep?: number;
  onProgress?: (p: PlanarizerProgress) => void;
  /**
   * Number of re-placement candidates (cheapest by estimated cost) compared by the true area of the
   * aligned layout (LP width × height); the layout with the least area over all re-placements is kept.
   * 0 reproduces the Java search (estimated cost only, last layout kept). Default 4.
   */
  candidates?: number;
}

const INITIAL_SIZE = 10;

/** Rejects settings that are not whole numbers ≥ 0 (or, for ignoreStep, finite numbers ≥ 0). */
export function validatePlanarizerOptions(options: PlanarizerOptions): void {
  for (const key of ['iterations', 'incrementalBelow', 'candidates'] as const) {
    const v = options[key];
    checkArgument(v === undefined || (Number.isInteger(v) && v >= 0), () => `${key} must be a whole number ≥ 0, got ${v}`);
  }
  const step = options.ignoreStep;
  checkArgument(step === undefined || (Number.isFinite(step) && step >= 0), () => `ignoreStep must be a finite number ≥ 0, got ${step}`);
}

/** Lays out an atomic configuration on a grid of cells, connecting gadget ports with wires. */
export class GadgetPlanarizerInstance {
  private grid = new CellConfiguration(INITIAL_SIZE, INITIAL_SIZE);
  private readonly placer: LPGadgetPlacer;
  private readonly expander = new GridExpander();
  private incrCost = false;
  private readonly random: Random;

  constructor(
    private readonly config: AtomicConfiguration,
    private readonly gadgets: GadgetSet,
    private readonly options: PlanarizerOptions = {},
  ) {
    validatePlanarizerOptions(options);
    this.random = options.random ?? seededRandom(0);
    this.placer = new LPGadgetPlacer(gadgets);
  }

  /** True area of the final placement of the current grid. */
  private measure(): number {
    const c = this.grid.copy();
    deleteSlices(c);
    this.expander.expandLast(c);
    const { width, height } = this.placer.measure(c);
    return width * height;
  }

  getGrid(): CellConfiguration {
    return this.grid;
  }

  /** One cell grid per variant of the node's gadget, the default variant first. */
  private nodeGrids(node: AtomicNode): CellConfiguration[] {
    return this.gadgets.getVariants(node.getName()).map((v) => gadgetToCellConfiguration(v.gadget, node.id, v.key));
  }

  place(): void {
    let grid = this.grid;
    // assume nodes are in topological order
    for (const node of this.config.getNodes()) {
      // initially the default variant; re-placement then chooses among all variants
      const nodeGrid = this.nodeGrids(node)[0];
      let locs = getPlacements(grid, nodeGrid);
      if (locs.length === 0) {
        grid.resize(grid.sizeX + nodeGrid.sizeX + 2, grid.sizeY + nodeGrid.sizeY + 2);
        locs = getPlacements(grid, nodeGrid);
      }
      const best = locs[0];
      if (!grid.isEmpty(nodeGrid.sizeX + 2, nodeGrid.sizeY + 2, best.subtract(1, 1))) {
        throw new IllegalStateError(`Configuration put at node ${best} would overwrite cells`);
      }
      grid.putGrid(nodeGrid, best);
      this.connectInputs(node);
    }
    this.replace();
    grid = this.grid;
    this.expander.expandLast(grid);
  }

  private replace(): void {
    const candidates = this.options.candidates ?? 4;
    // keeping the best layout converges faster than the Java search, which keeps the last
    const iterations = this.options.iterations ?? (candidates > 0 ? 8 : 16);
    const incrementalBelow = this.options.incrementalBelow ?? 4;
    const ignoreStep = this.options.ignoreStep ?? 0.04;
    this.expander.expandDouble(this.grid);
    const nodes = [...this.config.getNodes()];
    let best = this.grid.copy();
    let bestArea = candidates > 0 ? this.measure() : 0;
    for (let i = iterations - 1; i >= 0; i--) {
      this.grid.expand(5, 5);
      if (i < incrementalBelow) this.incrCost = true;
      this.options.onProgress?.({ step: i, cost: this.getNewCostFunction().getTotalCost(), sizeX: this.grid.sizeX, sizeY: this.grid.sizeY });
      for (const node of nodes) {
        if (candidates === 0) {
          this.replaceNode(node, i * ignoreStep);
          continue;
        }
        const area = this.replaceNodeMeasured(node, i * ignoreStep, candidates);
        if (area < bestArea) {
          bestArea = area;
          best = this.grid.copy();
        }
      }
      deleteSlices(this.grid);
    }
    if (candidates > 0) {
      this.grid = best;
      deleteSlices(this.grid);
    }
  }

  /**
   * Re-places node at the cheapest candidates by estimated cost and keeps the one with the least true
   * area, which is returned. The search walks on even if the area grows, to escape local minima.
   */
  private replaceNodeMeasured(node: AtomicNode, probIgnore: number, count: number): number {
    deleteNode(this.grid, node);
    const deleted = this.grid;
    const nodeGrids = this.nodeGrids(node);
    const found = findReplacements(deleted, this.config, node, nodeGrids, this.getNewCostFunction(), probIgnore, this.random, count);
    if (found.length === 0) throw new IllegalStateError(`Couldn't find location to re-place node ${node}`);
    let bestGrid = deleted;
    let bestArea = Infinity;
    for (const { location, variant } of found) {
      this.grid = found.length === 1 ? deleted : deleted.copy();
      this.putNode(node, nodeGrids[variant], location);
      const area = this.measure();
      if (area < bestArea) {
        bestArea = area;
        bestGrid = this.grid;
      }
    }
    this.grid = bestGrid;
    return bestArea;
  }

  private replaceNode(node: AtomicNode, probIgnore: number): void {
    deleteNode(this.grid, node);
    const nodeGrids = this.nodeGrids(node);
    const found = findReplacement(this.grid, this.config, node, nodeGrids, this.getNewCostFunction(), probIgnore, this.random);
    if (found === null) throw new IllegalStateError(`Couldn't find location to re-place node ${node}`);
    this.putNode(node, nodeGrids[found.variant], found.location);
  }

  private putNode(node: AtomicNode, nodeGrid: CellConfiguration, loc: Location): void {
    if (!this.grid.isEmpty(nodeGrid.sizeX + 2, nodeGrid.sizeY + 2, loc.subtract(1, 1))) {
      throw new IllegalStateError(`CellConfiguration put at node ${loc} would overwrite cells`);
    }
    this.grid.putGrid(nodeGrid, loc);
    this.connectInputs(node);
    this.connectOutputs(node);
  }

  private connectInputs(node: AtomicNode): void {
    for (let i = 0; i < node.inputSize(); i++) this.connect(node.getInputPort(i), true);
  }

  private connectOutputs(node: AtomicNode): void {
    for (let i = 0; i < node.outputSize(); i++) this.connect(node.getOutputPort(i), false);
  }

  private connect(port: ReturnType<AtomicNode['getInputPort']>, isInput: boolean): void {
    const start = findPort(this.grid, port);
    const end = findPort(this.grid, this.config.getConnectingPort(port));
    const path = new DijkstrasPather(this.grid, start, this.getNewCostFunction(), isInput, end).getPath(end);
    if (isInput) putInputPath(this.grid, path);
    else putOutputPath(this.grid, path);
    this.expander.expand(this.grid);
  }

  private getNewCostFunction(): CostFunction {
    return this.incrCost ? new IncrementalCost(this.grid, this.gadgets) : new BaseCost(this.grid, this.gadgets);
  }
}

export class GadgetPlanarizer {
  constructor(
    private readonly gadgets: GadgetSet,
    private readonly options: PlanarizerOptions = {},
  ) {}

  process(config: AtomicConfiguration): CellConfiguration {
    const instance = new GadgetPlanarizerInstance(config, this.gadgets, this.options);
    instance.place();
    return instance.getGrid();
  }
}
