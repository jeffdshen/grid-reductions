# Agent notes for `web/`

## Branches and pull requests

- Name branches `YYYY-MM-DD-short-name`, using the date the work starts, e.g. `2026-11-30-benchmark-suite`. The date avoids collisions between agents and sessions.
- Branch from `web-port` and open pull requests against `web-port`, the branch GitHub Pages deploys, until the port is merged into `master`.
- Commit and push each working step separately.

## Commands (run from `web/`)

```sh
npm test               # vitest: unit, property, golden, and end-to-end tests
npm run typecheck
npm run build          # static site in dist/
npm run bench -- --quick                 # quick benchmark subset, compared with bench/baseline.json
npm run bench -- --update-baseline       # full benchmark; rewrites bench/baseline.json
```

## Testing

- Planarization is slow: seconds per small formula, and minutes for large ones or for Minesweeper. Tests that run the whole pipeline must use tiny formulas. Check gate logic with truth tables or circuit evaluation instead of full runs.
- `validatePlacement(config, nodeGadgets, { atomic, layout? })` is the correctness check for any placement. Every pipeline output should pass it.
- Layout changes should be judged with `npm run bench`, which measures the final placement area (the true cost) over a fixed corpus and several seeds. Update `bench/baseline.json` in the same pull request when a change is meant to change the results.
