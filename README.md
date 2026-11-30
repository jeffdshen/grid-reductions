# grid-reductions

A framework for generating and visualizing NP-hardness reductions from Boolean formulas (SAT) to grid-based puzzles such as Akari (Light Up) and Minesweeper.

**Live demo:** <https://jeffdshen.github.io/grid-reductions/>

<p align="center">
  <a href="https://jeffdshen.github.io/grid-reductions/">
    <img src="docs/akari-hero.svg" alt="Akari reduction of !x || ((x &amp;&amp; y) || z)" width="640" />
  </a>
  <br />
  <sub>Akari reduction of <code>!x || ((x &amp;&amp; y) || z)</code> (37×27 grid, 24 gadgets)</sub>
</p>

## Thesis & Original Codebase

This project was originally developed for the MIT M.Eng. thesis:

> Jeffrey Shen, [*A framework for visualizing hardness reductions to grid-based games*](https://dspace.mit.edu/search?query=%22A+framework+for+visualizing+hardness+reductions+to+grid-based+games%22), MIT Department of Electrical Engineering and Computer Science, 2016.

The original Java thesis codebase ends at commit [`081f0c4`](https://github.com/jeffdshen/grid-reductions/tree/081f0c4f78529d33e497c2c4f72aafc7e22ad9ec) (February 2017). Subsequent commits add the TypeScript browser port in `web/` and SVG export support.

## Getting Started

### Web App (Browser)

Use the [hosted demo](https://jeffdshen.github.io/grid-reductions/), or run the web port locally:

```sh
cd web
npm install
npm run dev
```

See [`web/README.md`](web/README.md) for testing and build commands.

### Original Java CLI

The original implementation is a Maven project (`pom.xml`, targeting Java 7/8):

```sh
mvn package
java -jar target/reduction-2.0-SNAPSHOT.jar examples/Akari/akari.xml
```

This reads the reduction XML configuration and writes the intermediate layout/grid files and rendered image output alongside the config file.

## Examples

Reduction specifications, gadget/wire definitions, and tile assets are included for:

- **Akari (Light Up):** [`examples/Akari/`](examples/Akari/) (`akari.xml`)
- **Minesweeper:** [`examples/MineSweeper/`](examples/MineSweeper/) (`minesweeper.xml`)

## License

[MIT](LICENSE)
