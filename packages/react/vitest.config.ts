import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // The browser build of @lit/react: the default Node conditions resolve the
    // server build, which sets no properties and attaches no listeners.
    conditions: ['browser'],
    // The browser build of the wasm loader fetches its binary; the tests read it from disk.
    alias: [
      {
        find: /^@sealpixel\/wasm$/,
        replacement: fileURLToPath(new URL('../wasm/dist/index.node.js', import.meta.url)),
      },
    ],
  },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'happy-dom',
    setupFiles: ['test/setup.ts'],
    // Vite rewrites `new URL(..., import.meta.url)` for the browser. The wasm
    // loader reads its binary from disk, so Node loads it unchanged.
    server: { deps: { external: [/packages\/wasm\//] } },
  },
});
