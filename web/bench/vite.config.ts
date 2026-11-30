import { defineConfig } from 'vite';

// Bundles the benchmark runner for Node, so that Vite-specific imports (?raw, JSON) work.
export default defineConfig({
  publicDir: false,
  logLevel: 'warn',
  build: {
    ssr: 'bench/run.ts',
    outDir: 'bench/dist',
    emptyOutDir: true,
    target: 'node22',
    rollupOptions: { output: { entryFileNames: 'run.js' } },
  },
});
