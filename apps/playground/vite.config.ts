import { defineConfig } from 'vite';

export default defineConfig({
  // Workspace packages are linked; keep them out of dependency pre-bundling so
  // `new URL(..., import.meta.url)` for the wasm and the worker keep working.
  optimizeDeps: {
    exclude: [
      '@sealpixel/core',
      '@sealpixel/wasm',
      '@sealpixel/ui',
      '@sealpixel/element',
      '@sealpixel/plugins',
      '@sealpixel/plugin-assist',
      '@sealpixel-examples/invert',
      '@sealpixel-examples/spotlight',
    ],
  },
  server: { fs: { allow: ['../..'] } },
  worker: { format: 'es' },
  build: { target: 'es2022' },
});
