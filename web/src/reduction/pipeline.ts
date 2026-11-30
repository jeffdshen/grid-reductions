import { parseSAT } from '../parser/sat/satParser';
import { ConfigurationResolver } from '../transform/configurationResolver';
import { LPGadgetPlacer, type PlacementResult } from '../transform/lpGadgetPlacer';
import { GadgetPlanarizer, type PlanarizerOptions } from '../transform/planar/gadgetPlanarizer';
import type { GadgetSet } from '../transform/planar/gadgetSet';
import type { AtomicConfiguration } from '../types/configuration/atomicConfiguration';
import type { CellConfiguration } from '../types/configuration/cellConfiguration';
import type { Configuration } from '../types/configuration/configuration';
import type { Grid } from '../types/grid';
import { createGadgetSet, getAtomNames, type ReductionData } from './reductionData';

/** The modules of the Java pipeline, as plain functions. */
export class ReductionPipeline {
  readonly gadgetSet: GadgetSet;

  constructor(readonly data: ReductionData) {
    this.gadgetSet = createGadgetSet(data);
  }

  /** SATParsing */
  parseFormula(formula: string): Configuration {
    return parseSAT(formula);
  }

  /** ConfigurationSubstitution */
  substitute(config: Configuration): AtomicConfiguration {
    return new ConfigurationResolver(this.data.configs, getAtomNames(this.data)).process(config);
  }

  /** GraphPlanarization */
  planarize(config: AtomicConfiguration, options?: PlanarizerOptions): CellConfiguration {
    return new GadgetPlanarizer(this.gadgetSet, options).process(config);
  }

  /** GadgetAlignment */
  align(layout: CellConfiguration): PlacementResult {
    return new LPGadgetPlacer(this.gadgetSet).place(layout);
  }

  /** GadgetPlacement */
  toGrid(placement: PlacementResult): Grid<string> {
    return placement.config.toGrid(this.gadgetSet.empty);
  }
}
