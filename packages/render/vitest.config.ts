import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    exclude: ['**/*.deno.test.ts', '**/*.bun.test.ts', '**/node_modules/**'],
  },
});
