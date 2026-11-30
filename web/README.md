# grid-reductions (web)

A TypeScript port of the Java pipeline that runs entirely in the browser:

SAT formula → configuration substitution → planarization → gadget alignment → gadget placement → image.

The layout lives in `src/`, which mirrors the Java packages:

- `parser/`: text formats for gadgets, configurations, layouts, grids, and SAT formulas.
- `transform/`: substitution, planarization (`planar/`), alignment (`lpGadgetPlacer.ts`, `placer/`), and wiring (`wiring/`).
- `transform/lp/`: an exact difference-constraint solver. It replaces JOptimizer, because every alignment constraint has the form `x - y <= c`, so the least solution is optimal and integral.
- `verify/`: a placement validator. It checks for overlaps and dangling ports, and that the connections traced through the gadgets match the layout and the formula.
- `reduction/`: JSON reduction specs (the Java XML equivalent), data loading, and the pipeline.
- `ui/`: the page and the Web Worker that runs the pipeline.

Example specs are in `src/examples/*.json`. They load assets from the repository's `examples/` directory, which serves as Vite's public directory.

```sh
npm install
npm run dev        # local dev server
npm test           # unit, golden, and end-to-end tests
npm run typecheck
npm run build      # static site in dist/
```

CI (`.github/workflows/web.yml`) runs the tests and the build on every push. Deployment to GitHub Pages
only runs when the workflow is triggered manually, and it requires the Pages source to be set to "GitHub Actions".
