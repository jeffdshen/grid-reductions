import type { AtomicConfiguration } from '../../types/configuration/atomicConfiguration';
import { CellConfiguration } from '../../types/configuration/cellConfiguration';
import type { AtomicNode } from '../../types/configuration/nodes';
import { IllegalStateError } from '../../utils/preconditions';
import { type Random, seededRandom } from '../../utils/random';
import { gadgetToCellConfiguration } from '../gadgetConverter';
import { BaseCost, type CostFunction, IncrementalCost } from './costFunction';
import { DijkstrasPather } from './dijkstrasPather';
import type { GadgetSet } from './gadgetSet';
import { GridExpander } from './gridExpander';
import {
  deleteNode,
  deleteSlices,
  findPort,
  findReplacement,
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
  /** Number of re-placement iterations (Java: 16). */
  iterations?: number;
  /** Iterations (counting down) below which the incremental cost is used (Java: 4). */
  incrementalBelow?: number;
  /** Probability step for ignoring ports, multiplied by the iteration index (Java: 0.04). */
  ignoreStep?: number;
  onProgress?: (p: PlanarizerProgress) => void;
}

const INITIAL_SIZE = 10;

/** Lays out an atomic configuration on a grid of cells, connecting gadget ports with wires. */
export class GadgetPlanarizerInstance {
  private readonly grid = new CellConfiguration(INITIAL_SIZE, INITIAL_SIZE);
  private readonly expander = new GridExpander();
  private incrCost = false;
  private readonly random: Random;

  constructor(
    private readonly config: AtomicConfiguration,
    private readonly gadgets: GadgetSet,
    private readonly options: PlanarizerOptions = {},
  ) {
    this.random = options.random ?? seededRandom(0);
  }

  getGrid(): CellConfiguration {
    return this.grid;
  }

  /** One cell grid per variant of the node's gadget, the default variant first. */
  private nodeGrids(node: AtomicNode): CellConfiguration[] {
    return this.gadgets.getVariants(node.getName()).map((v) => gadgetToCellConfiguration(v.gadget, node.id, v.key));
  }

  place(): void {
    const grid = this.grid;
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
    this.expander.expandLast(grid);
  }

  private replace(): void {
    const grid = this.grid;
    const iterations = this.options.iterations ?? 16;
    const incrementalBelow = this.options.incrementalBelow ?? 4;
    const ignoreStep = this.options.ignoreStep ?? 0.04;
    this.expander.expandDouble(grid);
    const nodes = [...this.config.getNodes()];
    for (let i = iterations - 1; i >= 0; i--) {
      grid.expand(5, 5);
      if (i < incrementalBelow) this.incrCost = true;
      this.options.onProgress?.({ step: i, cost: this.getNewCostFunction().getTotalCost(), sizeX: grid.sizeX, sizeY: grid.sizeY });
      for (const node of nodes) {
        deleteNode(grid, node);
        const nodeGrids = this.nodeGrids(node);
        const found = findReplacement(grid, this.config, node, nodeGrids, this.getNewCostFunction(), i * ignoreStep, this.random);
        if (found === null) throw new IllegalStateError(`Couldn't find location to re-place node ${node}`);
        const nodeGrid = nodeGrids[found.variant];
        const best = found.location;
        if (!grid.isEmpty(nodeGrid.sizeX + 2, nodeGrid.sizeY + 2, best.subtract(1, 1))) {
          throw new IllegalStateError(`CellConfiguration put at node ${best} would overwrite cells`);
        }
        grid.putGrid(nodeGrid, best);
        this.connectInputs(node);
        this.connectOutputs(node);
      }
      deleteSlices(grid);
    }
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
