import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so the build works from any GitHub Pages subpath.
  base: './',
  // Serve the repository's examples (gadgets, wires, images, golden outputs) as static assets.
  publicDir: '../examples',
  test: {
    globals: true,
    include: ['test/**/*.test.ts'],
    testTimeout: 120000,
  },
});
