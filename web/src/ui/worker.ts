/// <reference lib="webworker" />
import { parseCellConfiguration, writeCellConfiguration } from '../parser/cellConfigurationParser';
import { writeStringGrid } from '../parser/stringGridParser';
import { ReductionPipeline } from '../reduction/pipeline';
import { loadReductionData } from '../reduction/reductionData';
import type { AtomicConfiguration } from '../types/configuration/atomicConfiguration';
import type { CellConfiguration } from '../types/configuration/cellConfiguration';
import { seededRandom } from '../utils/random';
import { validatePlacement } from '../verify/placementValidator';
import type { RunRequest, WorkerMessage } from './protocol';

const post = (m: WorkerMessage) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  return res.text();
}

async function run(req: RunRequest): Promise<void> {
  const timings: Record<string, number> = {};
  const time = <T>(name: string, f: () => T): T => {
    const t = performance.now();
    const r = f();
    timings[name] = Math.round(performance.now() - t);
    return r;
  };
  post({ kind: 'progress', stage: 'Loading gadgets' });
  const data = await loadReductionData(req.spec, (p) => fetchText(new URL(p, req.baseUrl).href));
  const pipeline = new ReductionPipeline(data);
  let atomic: AtomicConfiguration | undefined;
  let layout: CellConfiguration;
  if (req.layout !== undefined) {
    layout = time('parse layout', () => parseCellConfiguration(req.layout as string, 'uploaded layout'));
  } else {
    const sub = time('substitution', () => pipeline.substitute(pipeline.parseFormula(req.formula)));
    atomic = sub;
    post({ kind: 'progress', stage: 'Planarizing' });
    layout = time('planarization', () =>
      pipeline.planarize(sub, {
        random: seededRandom(req.seed),
        iterations: req.iterations,
        onProgress: (p) =>
          post({
            kind: 'progress',
            stage: 'Planarizing',
            detail: `${req.iterations - p.step}/${req.iterations}, grid ${p.sizeX}×${p.sizeY}, cost ${p.cost}`,
          }),
      }),
    );
  }
  post({ kind: 'progress', stage: 'Aligning gadgets' });
  const aligned = time('alignment', () => pipeline.align(layout));
  post({ kind: 'progress', stage: 'Compacting' });
  const placement = time('compaction', () => pipeline.compact(aligned));
  const grid = time('placement', () => pipeline.toGrid(placement));
  const check = time('validation', () => validatePlacement(placement.config, placement.nodeGadgets, { layout: layout, atomic: atomic }));
  post({
    kind: 'result',
    layout: writeCellConfiguration(layout),
    layoutSize: [layout.sizeX, layout.sizeY],
    grid: writeStringGrid(grid),
    errors: check.errors,
    timings,
    gadgetCount: placement.config.getGadgetCount(),
  });
}

self.onmessage = (e: MessageEvent<RunRequest>) => {
  run(e.data).catch((err: unknown) => post({ kind: 'error', message: err instanceof Error ? err.message : String(err) }));
};
