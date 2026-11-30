/**
 * Benchmark runner (Node). Runs every corpus case on every game, symmetry setting and seed in worker
 * threads, writes the records and summaries as JSON, and compares them with a baseline.
 * Build and run with `npm run bench -- [options]`; see bench/README.md.
 */
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import type { SymmetryMode } from '../src/transform/gadgetUtils';
import { CORPUS, GAMES } from './corpus';
import { type RunRecord, type RunSpec, runCase, runKey } from './runCase';
import { type BenchResults, formatComparison, formatSummaries, summarize } from './summary';

interface WorkerData {
  examplesDir: string;
}

if (!isMainThread) {
  const { examplesDir } = workerData as WorkerData;
  const read = (base: string, path: string) => readFileSync(join(examplesDir, base, path), 'utf8');
  parentPort?.on('message', async (run: RunSpec) => parentPort?.postMessage(await runCase(run, read)));
} else {
  await main();
}

async function main() {
  const { values } = parseArgs({
    options: {
      quick: { type: 'boolean', default: false },
      seeds: { type: 'string' },
      iterations: { type: 'string' },
      games: { type: 'string', default: GAMES.join(',') },
      symmetries: { type: 'string', default: 'spec' },
      filter: { type: 'string' },
      jobs: { type: 'string', default: String(availableParallelism()) },
      out: { type: 'string', default: 'bench/latest.json' },
      baseline: { type: 'string', default: 'bench/baseline.json' },
      'update-baseline': { type: 'boolean', default: false },
      examples: { type: 'string', default: resolve('..', 'examples') },
    },
  });
  const numSeeds = Number(values.seeds ?? (values.quick ? 1 : 3));
  const seeds = Array.from({ length: numSeeds }, (_, i) => i + 1);
  const iterations = values.iterations === undefined ? undefined : Number(values.iterations);
  const filter = values.filter === undefined ? undefined : new RegExp(values.filter);
  const cases = CORPUS.filter((c) => (!values.quick || c.tags?.includes('quick')) && (filter === undefined || filter.test(c.name)));
  const runs: RunSpec[] = [];
  for (const c of cases) {
    for (const game of values.games.split(',')) {
      for (const symmetries of values.symmetries.split(',') as (SymmetryMode | 'spec')[]) {
        for (const seed of seeds) runs.push({ case: c, game, symmetries, seed, iterations });
      }
    }
  }
  if (values['update-baseline'] && (values.quick || filter !== undefined)) {
    throw new Error('--update-baseline needs a full run (no --quick or --filter)');
  }

  const jobs = Math.max(1, Math.min(Number(values.jobs), runs.length));
  console.log(`Running ${runs.length} runs (${cases.length} cases, seeds ${seeds.join(',')}) on ${jobs} threads`);
  const records: RunRecord[] = new Array(runs.length);
  let next = 0;
  let done = 0;
  const t0 = performance.now();
  await Promise.all(
    Array.from({ length: jobs }, async () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { examplesDir: values.examples } satisfies WorkerData });
      try {
        while (next < runs.length) {
          const i = next++;
          const record = await new Promise<RunRecord>((res, rej) => {
            worker.once('message', res);
            worker.once('error', rej);
            worker.postMessage(runs[i]);
          });
          records[i] = record;
          done++;
          const size = record.stats === undefined ? '' : `${record.stats.sizeX}x${record.stats.sizeY} area ${record.stats.area}`;
          const status = record.valid ? 'valid' : `INVALID: ${record.errors[0]}`;
          console.log(`[${done}/${runs.length}] ${runKey(record)} seed ${record.seed}: ${size} ${status} (${((record.ms.planarize ?? 0) / 1000).toFixed(1)}s)`);
        }
      } finally {
        await worker.terminate();
      }
    }),
  );

  let commit: string | undefined;
  try {
    commit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {
    commit = undefined;
  }
  const results: BenchResults = {
    createdAt: new Date().toISOString(),
    commit,
    settings: { seeds, iterations, quick: values.quick },
    summaries: summarize(records),
    records,
  };
  const write = (path: string) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(results, null, 1) + '\n');
    console.log(`Wrote ${path}`);
  };
  write(values.out);
  console.log(`\nFinished in ${((performance.now() - t0) / 1000).toFixed(0)}s\n`);
  console.log(formatSummaries(results.summaries));

  if (values['update-baseline']) {
    write(values.baseline);
  } else if (existsSync(values.baseline)) {
    const baseline = JSON.parse(readFileSync(values.baseline, 'utf8')) as BenchResults;
    // compare like with like: only the baseline's runs with the same seeds
    const comparable = baseline.records.filter((r) => seeds.includes(r.seed));
    console.log(`\nCompared with ${values.baseline} (commit ${baseline.commit ?? 'unknown'}):\n`);
    console.log(formatComparison(summarize(comparable), results.summaries));
  }

  const invalid = records.filter((r) => !r.valid);
  if (invalid.length > 0) {
    console.error(`\n${invalid.length} invalid runs:`);
    for (const r of invalid) console.error(`  ${runKey(r)} seed ${r.seed}: ${r.errors.join('; ')}`);
    process.exitCode = 1;
  }
}
