# grid-reductions (web)

A TypeScript port of the Java pipeline that runs entirely in the browser:

SAT formula → configuration substitution → planarization → gadget alignment → compaction → gadget placement → image.

The layout lives in `src/`, which mirrors the Java packages:

- `parser/`: text formats for gadgets, configurations, layouts, grids, and SAT formulas.
- `transform/`: substitution, planarization (`planar/`), alignment (`lpGadgetPlacer.ts`, `placer/`), compaction (`compactor.ts`), and wiring (`wiring/`).
- `transform/lp/`: an exact difference-constraint solver. It replaces JOptimizer, because every alignment constraint has the form `x - y <= c`, so the least solution is optimal and integral.
- `verify/`: a placement validator. It checks for overlaps, dangling ports and gadgets that no connection passes through. It also checks that the circuit traced through the gadgets, including each node's gadget name, matches the formula's circuit and/or the layout. It also computes placement statistics (size, gadget counts, fill) for the benchmark.
- `reduction/`: JSON reduction specs (the Java XML equivalent), data loading, and the pipeline.
- `play/`: pure, game-agnostic interactive puzzle engines (constraint-solving Minesweeper and Akari).
- `ui/`: the page, interactive canvas player, and the Web Worker that runs the pipeline.

## Layout search and compaction

These stages differ from the Java code:

- **Planarizer search.** The Java planarizer re-places each node at the location with the least estimated routing cost, and keeps the last layout. Here, each re-placement tries the 4 cheapest candidates (location and variant). It measures each one by the true area of its aligned placement, i.e. width × height from the alignment LP, and takes the smallest. The search keeps the best layout seen. `candidates: 0` reproduces the Java search.
- **Compaction.** Alignment puts gadgets in shared row and column slices, which wastes space. `GadgetCompactor` splits the aligned placement into rigid gadgets (nodes, turns, crossovers) and the straight wire runs between them. It then compacts x and y in turn. Each pass keeps the order of every pair of boxes that overlap on the other axis, and keeps the wire run constraints (port lines, minimum lengths, wire thickness). It computes the least positions by longest paths and rebuilds the wires at their new lengths.

Together these about halve the area over the benchmark corpus, and planarization is about 12× faster than the first port.

## Formulas

Operators, from tightest to loosest binding:

| Operator | Keyword | Gate label |
| --- | --- | --- |
| `!a` | `not a` | `NOT` |
| `a == b`, `a != b` | `xnor`, `xor` | `XNOR`, `XOR` |
| `a && b`, `a !& b` | `and`, `nand` | `AND`, `NAND` |
| <code>a &#124;&#124; b</code>, <code>a !&#124; b</code> | `or`, `nor` | `OR`, `NOR` |

`true` and `false` are constants (`TRUE`/`FALSE` nodes with no inputs). Keywords and constants are case-insensitive and cannot be used as variable names. Variable names are case-sensitive. Operators on the same level are left-associative. Chains that contain `!&` or `!|` must be parenthesized: `(a !& b) !& c` is accepted, `a !& b !& c` is an error.

Each operator becomes a node labelled with its gate. The spec's substitution configs (`configs`) build gates the game has no gadget for. The defaults in `src/resources/default/configs/` cover NAND, NOR, XOR, XNOR, TRUE and FALSE. TRUE is built as `x || !x` with a fresh variable `x`, and FALSE as `x && !x`.

## Gadget variants

A node gadget name (e.g. `AND`) can have several **variants**, and the planarizer picks one for each node. All variants are created when the spec is loaded; later stages only see "name → named variants".

- `"symmetries": "rotation"` or `"all"` on a node gadget creates the variants `r0`, `r90`, `r180` and `r270` (rotated clockwise). With `"all"` it also creates `t0` … `t270` (transposed, then rotated).
- `"variant": "compact"` names a hand-drawn alternative with the same gadget name. Its variants are `compact/r0`, `compact/r90`, … A name may appear in several entries only if their variant names differ.
- `"cellTransforms": {"rotate": {...}, "transpose": {...}}` in the spec maps cell strings under a clockwise quarter turn or a transpose. By default cells are unchanged, which is right for Akari and Minesweeper.
- The planarizer first places each node with its default (first) variant. While re-placing nodes, it chooses among all variants and locations.
- Layout files record the variant on the node line: `NODE <macro> <name> <id...> [variant]`. Layouts without one, such as the Java ones, use the default variant.

The example specs allow rotations of node gadgets. The "Node gadgets" selector in the page overrides `symmetries` for all node gadgets.

Example specs are in `src/examples/*.json`. They load assets from the repository's `examples/` directory, which serves as Vite's public directory.

```sh
npm install
npm run dev        # local dev server
npm test           # unit, property, golden, and end-to-end tests
npm run typecheck
npm run build      # static site in dist/
npm run bench      # layout benchmark; see bench/README.md
```

CI (`.github/workflows/web.yml`) runs the tests and the build on every push and deploys pushes to `web-port`
(or manual runs) to GitHub Pages. Deploying requires the Pages source to be set to "GitHub Actions".
