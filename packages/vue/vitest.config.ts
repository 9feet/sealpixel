import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'happy-dom',
    setupFiles: ['test/setup.ts'],
    // Vite rewrites `new URL(..., import.meta.url)` for the browser. The wasm
    // loader reads its binary from disk, so Node loads it unchanged.
    server: { deps: { external: [/packages\/wasm\//] } },
  },
});
