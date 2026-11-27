import { defineConfig, devices } from '@playwright/test';

const harnessPort = 4178;
const playgroundPort = 4179;
const demoPort = 4180;
// StackBlitz starters: each serves its own build so the parity spec can hop between them.
const starters = [
  ['vanilla', 4183],
  ['react', 4184],
  ['vue', 4185],
  ['svelte', 4186],
  ['configuration', 4188],
] as const;
const astroStarterPort = 4187;

export default defineConfig({
  testDir: '.',
  testMatch: [
    'packages/testing/browser/*.spec.ts',
    'apps/playground/e2e/*.spec.ts',
    'apps/demo/e2e/*.spec.ts',
    'examples/starters/e2e/*.spec.ts',
  ],
  testIgnore: ['**/node_modules/**', '**/dist/**'],
  fullyParallel: true,
  retries: process.env['CI'] ? 1 : 0,
  // `github` annotates the failing line in the workflow log. It writes no files,
  // so on its own it left nothing for CI to upload and every red run had to be
  // re-read from the log. `html` writes playwright-report, which is the
  // directory the workflow collects.
  reporter: process.env['CI'] ? [['github'], ['html', { open: 'never' }]] : 'list',
  // A failure keeps its screenshot and its trace. The trace carries the timing,
  // which is what a test that waits on a timed element needs: it shows whether
  // the element never appeared or appeared too late.
  use: { screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  webServer: [
    {
      command: `node packages/testing/browser/server.mjs ${harnessPort}`,
      port: harnessPort,
      reuseExistingServer: !process.env['CI'],
    },
    {
      command:
        'pnpm --filter sealpixel-playground build && pnpm --filter sealpixel-playground preview',
      port: playgroundPort,
      reuseExistingServer: !process.env['CI'],
      timeout: 120_000,
    },
    {
      // `astro preview` daemonises in Astro 7; run the Node adapter's standalone entry instead.
      command:
        'pnpm --filter sealpixel-demo build && HOST=127.0.0.1 PORT=4180 node apps/demo/dist/server/entry.mjs',
      port: demoPort,
      reuseExistingServer: !process.env['CI'],
      timeout: 180_000,
    },
    ...starters.map(([name, port]) => ({
      command: `pnpm --filter sealpixel-starter-${name} build && pnpm --filter sealpixel-starter-${name} preview --port ${port}`,
      port,
      reuseExistingServer: !process.env['CI'],
      timeout: 180_000,
    })),
    {
      command: `pnpm --filter sealpixel-starter-astro build && node packages/testing/browser/server.mjs ${astroStarterPort} examples/starters/astro/dist`,
      port: astroStarterPort,
      reuseExistingServer: !process.env['CI'],
      timeout: 180_000,
    },
  ],
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${harnessPort}` },
      testMatch: 'packages/testing/browser/*.spec.ts',
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'], baseURL: `http://localhost:${harnessPort}` },
      testMatch: 'packages/testing/browser/*.spec.ts',
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], baseURL: `http://localhost:${harnessPort}` },
      testMatch: 'packages/testing/browser/*.spec.ts',
    },
    {
      name: 'ui-chromium',
      use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${playgroundPort}` },
      testMatch: 'apps/playground/e2e/*.spec.ts',
    },
    {
      name: 'ui-webkit',
      use: { ...devices['Desktop Safari'], baseURL: `http://localhost:${playgroundPort}` },
      testMatch: 'apps/playground/e2e/*.spec.ts',
    },
    {
      name: 'demo-chromium',
      use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${demoPort}` },
      testMatch: 'apps/demo/e2e/*.spec.ts',
    },
    {
      name: 'starters-chromium',
      use: { ...devices['Desktop Chrome'] },
      testMatch: 'examples/starters/e2e/*.spec.ts',
    },
  ],
});
