import { EXAMPLES } from '../src/examples';
import { parseConfiguration } from '../src/parser/configurationParser';
import { ReductionPipeline } from '../src/reduction/pipeline';
import { loadReductionData } from '../src/reduction/reductionData';
import { type ReductionSpec, withNodeSymmetries } from '../src/reduction/spec';
import type { SymmetryMode } from '../src/transform/gadgetUtils';
import type { Configuration } from '../src/types/configuration/configuration';
import { seededRandom } from '../src/utils/random';
import { type PlacementStats, placementStats } from '../src/verify/placementStats';
import { validatePlacement } from '../src/verify/placementValidator';

/** A benchmark input: a formula, or a configuration (graph) in the configuration file format. */
export interface BenchCase {
  name: string;
  formula?: string;
  configuration?: string;
  /** Cases tagged "quick" form the quick subset. */
  tags?: readonly string[];
}

/** One pipeline run. symmetries "spec" keeps the example spec's node gadget symmetries. */
export interface RunSpec {
  case: BenchCase;
  game: string;
  symmetries: SymmetryMode | 'spec';
  seed: number;
  iterations?: number;
}

export interface RunRecord {
  case: string;
  game: string;
  symmetries: string;
  seed: number;
  valid: boolean;
  /** Validation errors (at most 5) or the exception message of a failed run. */
  errors: string[];
  stats?: PlacementStats;
  ms: Record<string, number>;
}

/** Reads an asset of an example spec, relative to its base directory. */
export type AssetReader = (base: string, path: string) => string | Promise<string>;

export function runKey(r: { case: string; game: string; symmetries: string }): string {
  return `${r.case} | ${r.game} | ${r.symmetries}`;
}

function getSpec(game: string, symmetries: SymmetryMode | 'spec'): ReductionSpec {
  const spec = EXAMPLES.find((e) => e.name === game);
  if (spec === undefined) throw new Error(`Unknown game ${game}`);
  if (symmetries === 'spec') return spec;
  return withNodeSymmetries(spec, symmetries === 'none' ? undefined : symmetries);
}

const pipelines = new Map<string, Promise<ReductionPipeline>>();

function getPipeline(game: string, symmetries: SymmetryMode | 'spec', read: AssetReader): Promise<ReductionPipeline> {
  const key = `${game}/${symmetries}`;
  let p = pipelines.get(key);
  if (p === undefined) {
    const spec = getSpec(game, symmetries);
    p = loadReductionData(spec, (path) => read(spec.base, path)).then((data) => new ReductionPipeline(data));
    pipelines.set(key, p);
  }
  return p;
}

export function caseConfiguration(c: BenchCase, pipeline: ReductionPipeline): Configuration {
  if (c.formula !== undefined) return pipeline.parseFormula(c.formula);
  if (c.configuration !== undefined) return parseConfiguration(c.configuration, c.name);
  throw new Error(`Case ${c.name} has neither a formula nor a configuration`);
}

/** Runs the pipeline from formula (or graph) to placement and measures the placement. */
export async function runCase(run: RunSpec, read: AssetReader): Promise<RunRecord> {
  const ms: Record<string, number> = {};
  const time = <T>(stage: string, f: () => T): T => {
    const t0 = performance.now();
    const result = f();
    ms[stage] = Math.round(performance.now() - t0);
    return result;
  };
  const record = { case: run.case.name, game: run.game, symmetries: run.symmetries, seed: run.seed, ms };
  try {
    const pipeline = await getPipeline(run.game, run.symmetries, read);
    const atomic = time('substitute', () => pipeline.substitute(caseConfiguration(run.case, pipeline)));
    const layout = time('planarize', () =>
      pipeline.planarize(atomic, { random: seededRandom(run.seed), iterations: run.iterations }),
    );
    const aligned = time('align', () => pipeline.align(layout));
    const placement = time('compact', () => pipeline.compact(aligned));
    const check = time('validate', () => validatePlacement(placement.config, placement.nodeGadgets, { atomic }));
    const stats = placementStats(placement.config, placement.nodeGadgets);
    return { ...record, valid: check.errors.length === 0, errors: check.errors.slice(0, 5), stats };
  } catch (e) {
    return { ...record, valid: false, errors: [e instanceof Error ? e.message : String(e)] };
  }
}
