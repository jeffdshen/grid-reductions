import type { ReductionSpec } from '../reduction/spec';

export interface RunRequest {
  spec: ReductionSpec;
  /** Absolute URL that the spec's file inputs are resolved against. */
  baseUrl: string;
  formula: string;
  seed: number;
  iterations: number;
  /** If set, skip planarization and align this layout (cell configuration text) instead. */
  layout?: string;
}

export type WorkerMessage =
  | { kind: 'progress'; stage: string; detail?: string }
  | {
      kind: 'result';
      layout: string;
      layoutSize: [number, number];
      /** Final grid, in the StringGridParser format. */
      grid: string;
      errors: string[];
      timings: Record<string, number>;
      gadgetCount: number;
    }
  | { kind: 'error'; message: string };
