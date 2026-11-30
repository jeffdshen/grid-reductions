# Layout benchmark

Runs the reduction pipeline (substitute → planarize → align → compact) on a fixed corpus of formulas
(`corpus.ts`) for each game, symmetry setting and seed, and records the size of the final gadget
placement, which is the true cost of a layout. Every placement is checked with `validatePlacement`
against the formula's circuit; any invalid run fails the benchmark.

```sh
npm run bench                       # full corpus, seeds 1-3, compared with bench/baseline.json
npm run bench -- --quick            # cases tagged quick, seed 1
npm run bench -- --filter '^cnf'    # cases whose name matches a regex
npm run bench -- --update-baseline  # full run; rewrites bench/baseline.json
```

Other options: `--seeds N`, `--iterations N` (planarizer iterations; default the planarizer's), `--games Akari,Minesweeper`,
`--symmetries spec,none,rotation,all` (node gadget symmetries; `spec` keeps the example specs' setting),
`--jobs N` (worker threads; default all cores), `--out path` (default `bench/latest.json`), `--baseline path`.

The runner is bundled by Vite (`bench/vite.config.ts`) so that it can import the browser code, including
`?raw` resources, and runs in Node with one worker thread per job.

## Output

Each run records validity, the first validation errors, the placement statistics
(`src/verify/placementStats.ts`: size, area, gadget counts by kind, fill) and timings. The summary has
one row per case, game and symmetry setting with the min/median/max area over seeds, and the comparison
shows the change in median area against the baseline's runs with the same seeds.

`baseline.json` is committed and records the current status. Update it in the same pull request as any
change meant to change layouts, and include the comparison table in the pull request description.

## Corpus

Random cases are generated from fixed seeds, so the corpus only changes when `corpus.ts` does. Add
cases rather than editing existing ones, so baselines stay comparable. Cases are small so that the
full corpus (3 seeds) runs in about 2 minutes on 2 cores. The planarizer takes up to about 10 s per case.
