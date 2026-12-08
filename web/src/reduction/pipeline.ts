import { parseSAT } from '../parser/sat/satParser';
import { ConfigurationResolver } from '../transform/configurationResolver';
import { GadgetCompactor } from '../transform/compactor';
import { type GadgetPlacement, LPGadgetPlacer, type PlacementResult } from '../transform/lpGadgetPlacer';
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

  /** Shrinks an aligned placement in 2D, keeping its gadgets and connections (not in the Java code). */
  compact(placement: GadgetPlacement): GadgetPlacement {
    return new GadgetCompactor(this.gadgetSet).compact(placement);
  }

  /** GadgetPlacement */
  toGrid(placement: GadgetPlacement): Grid<string> {
    return placement.config.toGrid(this.gadgetSet.empty);
  }
}
