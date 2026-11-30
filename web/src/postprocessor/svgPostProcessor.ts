import type { Grid } from '../types/grid';

interface ParsedSvgTile {
  viewBox: string;
  inner: string;
}

function escapeAttr(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function extractAttr(attrs: string, name: string): string | undefined {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = re.exec(attrs);
  return m ? (m[1] ?? m[2]) : undefined;
}

function parseSvgTile(source: string, fallbackWidth: number, fallbackHeight: number): ParsedSvgTile {
  const cleaned = source
    .replace(/^\uFEFF/, '')
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();
  const match = /^<svg\b([^>]*)>([\s\S]*)<\/svg>$/i.exec(cleaned);
  if (!match) throw new Error('Invalid SVG tile: expected a root <svg>...</svg> element');
  const [, attrs, inner] = match;
  let viewBox = extractAttr(attrs, 'viewBox');
  if (viewBox === undefined) {
    const w = Number.parseFloat(extractAttr(attrs, 'width') ?? '');
    const h = Number.parseFloat(extractAttr(attrs, 'height') ?? '');
    const vw = Number.isFinite(w) && w > 0 ? w : fallbackWidth;
    const vh = Number.isFinite(h) && h > 0 ? h : fallbackHeight;
    viewBox = `0 0 ${vw} ${vh}`;
  }
  return { viewBox: viewBox.trim(), inner: inner.trim() };
}

/** Composes a grid of string keys into a standalone vector SVG using reusable <symbol> tiles. */
export class SvgPostProcessor {
  private readonly tiles: ReadonlyMap<string, ParsedSvgTile>;

  constructor(
    svgs: ReadonlyMap<string, string> | Readonly<Record<string, string>>,
    readonly sizeX: number,
    readonly sizeY: number,
  ) {
    const entries = svgs instanceof Map ? [...svgs.entries()] : Object.entries(svgs);
    const parsed = new Map<string, ParsedSvgTile>();
    for (const [key, source] of entries) {
      parsed.set(key, parseSvgTile(source, sizeX, sizeY));
    }
    this.tiles = parsed;
  }

  getSize(grid: Grid<string>): { width: number; height: number } {
    return { width: this.sizeX * grid.sizeX, height: this.sizeY * grid.sizeY };
  }

  /** Throws on the first cell without an SVG tile, matching ImagePostProcessor. */
  checkKeys(grid: Grid<string>): void {
    for (let x = 0; x < grid.sizeX; x++) {
      for (let y = 0; y < grid.sizeY; y++) {
        const s = grid.getCellXY(x, y);
        if (!this.tiles.has(s)) throw new Error(`Unknown string in cell (${x}, ${y}): ${s}`);
      }
    }
  }

  process(grid: Grid<string>): string {
    this.checkKeys(grid);
    const { width, height } = this.getSize(grid);

    const counts = new Map<string, number>();
    for (let x = 0; x < grid.sizeX; x++) {
      for (let y = 0; y < grid.sizeY; y++) {
        const s = grid.getCellXY(x, y);
        counts.set(s, (counts.get(s) ?? 0) + 1);
      }
    }

    let bgKey: string | undefined;
    let bgCount = 0;
    for (const [key, count] of counts) {
      if (count > bgCount) {
        bgKey = key;
        bgCount = count;
      }
    }

    const symbolIds = new Map<string, string>();
    const defs: string[] = [];
    let nextId = 0;
    for (const key of counts.keys()) {
      const tile = this.tiles.get(key) as ParsedSvgTile;
      if (key === bgKey) {
        defs.push(
          `<pattern id="bg" width="${this.sizeX}" height="${this.sizeY}" patternUnits="userSpaceOnUse">` +
            `<svg width="${this.sizeX}" height="${this.sizeY}" viewBox="${escapeAttr(tile.viewBox)}">${tile.inner}</svg>` +
            `</pattern>`,
        );
      } else {
        const id = `t${nextId++}`;
        symbolIds.set(key, id);
        defs.push(`<symbol id="${id}" viewBox="${escapeAttr(tile.viewBox)}">${tile.inner}</symbol>`);
      }
    }

    const body: string[] = [];
    if (bgKey !== undefined) {
      body.push(`<rect width="${width}" height="${height}" fill="url(#bg)"/>`);
    }
    for (let y = 0; y < grid.sizeY; y++) {
      for (let x = 0; x < grid.sizeX; x++) {
        const s = grid.getCellXY(x, y);
        if (s === bgKey) continue;
        const id = symbolIds.get(s) as string;
        body.push(`<use href="#${id}" x="${x * this.sizeX}" y="${y * this.sizeY}" width="${this.sizeX}" height="${this.sizeY}"/>`);
      }
    }

    return [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
      ...(defs.length > 0 ? ['<defs>', ...defs, '</defs>'] : []),
      ...body,
      '</svg>',
    ].join('\n');
  }
}
