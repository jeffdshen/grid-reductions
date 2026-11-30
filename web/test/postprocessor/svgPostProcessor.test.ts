import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../../src/examples';
import { parseStringGrid } from '../../src/parser/stringGridParser';
import { SvgPostProcessor } from '../../src/postprocessor/svgPostProcessor';
import { MutableGrid } from '../../src/types/grid';
import { readExample } from '../helpers/examples';

describe('SvgPostProcessor', () => {
  const tileA = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><rect width="16" height="16" fill="#000"/></svg>';
  const tileB = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="#fff"/></svg>';

  it('composes a grid with a pattern background for the dominant tile and <use> for others', () => {
    const grid = new MutableGrid('a', 3, 2);
    grid.put('b', 1, 0);
    grid.put('b', 2, 1);

    const processor = new SvgPostProcessor({ a: tileA, b: tileB }, 16, 16);
    expect(processor.getSize(grid)).toEqual({ width: 48, height: 32 });

    const svg = processor.process(grid);
    expect(svg).toContain('width="48" height="32" viewBox="0 0 48 32"');
    expect(svg).toContain('<pattern id="bg" width="16" height="16" patternUnits="userSpaceOnUse">');
    expect(svg).toContain('<rect width="48" height="32" fill="url(#bg)"/>');
    expect(svg).toContain('<symbol id="t0" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="#fff"/></symbol>');
    expect(svg).toContain('<use href="#t0" x="16" y="0" width="16" height="16"/>');
    expect(svg).toContain('<use href="#t0" x="32" y="16" width="16" height="16"/>');
    expect(svg.match(/<use /g)).toHaveLength(2);
  });

  it('throws on unknown cell keys and invalid SVG sources', () => {
    const processor = new SvgPostProcessor({ a: tileA }, 16, 16);
    const grid = new MutableGrid('a', 2, 1);
    grid.put('?', 1, 0);
    expect(() => processor.process(grid)).toThrow(/Unknown string in cell \(1, 0\): \?/);
    expect(() => new SvgPostProcessor({ bad: '<div>nope</div>' }, 16, 16)).toThrow(/Invalid SVG tile/);
  });

  it('renders Akari and Minesweeper golden grids with their configured SVG tiles', () => {
    const goldenFiles: Record<string, string> = {
      Akari: 'akari.txt',
      Minesweeper: 'minesweeper.txt',
    };

    for (const spec of EXAMPLES) {
      expect(spec.images).toBeDefined();
      const images = spec.images!;
      const svgs = new Map<string, string>();
      for (const [key, input] of Object.entries(images.images)) {
        expect('file' in input && input.file.endsWith('.svg')).toBe(true);
        if ('file' in input) {
          const src = readExample(spec.base, input.file);
          expect(src).toMatch(/width="\d+"/);
          expect(src).toMatch(/height="\d+"/);
          expect(src).toMatch(/viewBox="/);
          svgs.set(key, src);
        }
      }

      const grid = parseStringGrid(readExample(spec.base, goldenFiles[spec.name]));
      const processor = new SvgPostProcessor(svgs, images.sizeX, images.sizeY);
      const { width, height } = processor.getSize(grid);
      const out = processor.process(grid);
      expect(out.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"`)).toBe(true);
      expect(out.endsWith('</svg>')).toBe(true);
    }
  });
});
