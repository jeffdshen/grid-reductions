import { type RunRecord, runKey } from './runCase';

/** Results of all seeds of one case on one game and symmetry setting. */
export interface CaseSummary {
  key: string;
  runs: number;
  valid: number;
  /** Placement area over the valid runs. */
  area: { min: number; median: number; max: number } | null;
  /** Width x height of the smallest valid run. */
  best: string | null;
  medianFill: number | null;
  medianPlanarizeMs: number;
}

export interface BenchResults {
  createdAt: string;
  commit?: string;
  settings: { seeds: number[]; iterations?: number; quick: boolean };
  summaries: CaseSummary[];
  records: RunRecord[];
}

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function summarize(records: readonly RunRecord[]): CaseSummary[] {
  const groups = new Map<string, RunRecord[]>();
  for (const r of records) groups.set(runKey(r), [...(groups.get(runKey(r)) ?? []), r]);
  return [...groups].map(([key, runs]) => {
    const valid = runs.filter((r) => r.valid && r.stats !== undefined);
    const areas = valid.map((r) => r.stats?.area as number);
    const best = valid.reduce<RunRecord | undefined>((b, r) => (b === undefined || (r.stats?.area as number) < (b.stats?.area as number) ? r : b), undefined);
    return {
      key,
      runs: runs.length,
      valid: valid.length,
      area: valid.length === 0 ? null : { min: Math.min(...areas), median: median(areas), max: Math.max(...areas) },
      best: best?.stats === undefined ? null : `${best.stats.sizeX}x${best.stats.sizeY}`,
      medianFill: valid.length === 0 ? null : Math.round(median(valid.map((r) => r.stats?.fill as number)) * 1000) / 1000,
      medianPlanarizeMs: median(runs.map((r) => r.ms.planarize ?? 0)),
    };
  });
}

/** A markdown table of summaries. */
export function formatSummaries(summaries: readonly CaseSummary[]): string {
  const rows = summaries.map((s) =>
    [s.key, `${s.valid}/${s.runs}`, s.area?.min ?? '-', s.area?.median ?? '-', s.area?.max ?? '-', s.best ?? '-', s.medianFill ?? '-', (s.medianPlanarizeMs / 1000).toFixed(1)].join(' | '),
  );
  return ['case | game | symmetries | valid | min area | median area | max area | best size | median fill | median planarize s', '--- | --- | --- | --- | --- | --- | --- | --- | --- | ---', ...rows]
    .map((r) => `| ${r} |`)
    .join('\n');
}

const pct = (now: number, before: number) => `${now >= before ? '+' : ''}${(((now - before) / before) * 100).toFixed(1)}%`;

/** A markdown table comparing the median and min areas of the cases present in the current results. */
export function formatComparison(baseline: readonly CaseSummary[], current: readonly CaseSummary[]): string {
  const before = new Map(baseline.map((s) => [s.key, s]));
  const rows: (string | number)[][] = [];
  let sumBefore = 0;
  let sumNow = 0;
  const show = (a: CaseSummary['area'] | undefined, f: 'min' | 'median') => (a === undefined ? 'new' : a === null ? 'invalid' : a[f]);
  for (const s of current) {
    const b = before.get(s.key)?.area;
    const change = (f: 'min' | 'median') => (b && s.area ? pct(s.area[f], b[f]) : '');
    if (b && s.area) {
      sumBefore += b.median;
      sumNow += s.area.median;
    }
    rows.push([s.key, show(b, 'median'), show(s.area, 'median'), change('median'), show(b, 'min'), show(s.area, 'min'), change('min')]);
  }
  if (sumBefore > 0) rows.push(['**total of medians** | |', sumBefore, sumNow, pct(sumNow, sumBefore), '', '', '']);
  return [
    'case | game | symmetries | median before | median now | change | min before | min now | change',
    '--- | --- | --- | --- | --- | --- | --- | --- | ---',
    ...rows.map((r) => r.join(' | ')),
  ]
    .map((r) => `| ${r} |`)
    .join('\n');
}
