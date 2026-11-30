import type { Grid } from '../types/grid';

/** Minimal 2D drawing surface (CanvasRenderingContext2D or OffscreenCanvasRenderingContext2D). */
export interface DrawingContext<I> {
  drawImage(image: I, dx: number, dy: number, dw: number, dh: number): void;
}

/** Draws each cell's image (looked up by the cell string) at (x * sizeX, y * sizeY). */
export class ImagePostProcessor<I> {
  private readonly images: ReadonlyMap<string, I>;

  constructor(
    images: ReadonlyMap<string, I> | Readonly<Record<string, I>>,
    readonly sizeX: number,
    readonly sizeY: number,
  ) {
    this.images = images instanceof Map ? new Map(images) : new Map(Object.entries(images));
  }

  /** Pixel dimensions of the rendered grid. */
  getSize(grid: Grid<string>): { width: number; height: number } {
    return { width: this.sizeX * grid.sizeX, height: this.sizeY * grid.sizeY };
  }

  /** Throws on the first cell without an image, like the Java version. */
  checkKeys(grid: Grid<string>): void {
    for (let x = 0; x < grid.sizeX; x++) {
      for (let y = 0; y < grid.sizeY; y++) {
        const s = grid.getCellXY(x, y);
        if (!this.images.has(s)) throw new Error(`Unknown string in cell (${x}, ${y}): ${s}`);
      }
    }
  }

  process(grid: Grid<string>, ctx: DrawingContext<I>): void {
    this.checkKeys(grid);
    for (let x = 0; x < grid.sizeX; x++) {
      for (let y = 0; y < grid.sizeY; y++) {
        ctx.drawImage(this.images.get(grid.getCellXY(x, y)) as I, x * this.sizeX, y * this.sizeY, this.sizeX, this.sizeY);
      }
    }
  }
}
