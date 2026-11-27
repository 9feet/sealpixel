import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';

async function loadFixture(page: Page, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: 'Load fixture' }).click();
  await expect(page.locator('sealpixel-editor sealpixel-stage canvas')).toBeVisible();
}

for (const fw of ['react', 'vue', 'svelte'] as const) {
  test(`${fw}: controlled edit log round-trips through host state and back`, async ({ page }) => {
    await loadFixture(page, `/${fw}`);
    const editor = page.locator('sealpixel-editor');
    const index = page.getByTestId('index');
    await expect(index).toHaveText(/index 0 \/ 0/);
    await editor.locator('sealpixel-toolbar [data-tool="finetune"]').click();
    const slider = editor.locator('sealpixel-slider[data-param="brightness"] input');
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await expect(index).toHaveText(/index 1 \/ 1/);
    // Host applies the shared log: editor reflects it (two ops, warm preset pressed).
    await page.locator('[data-action="host-set"]').click();
    await expect(index).toHaveText(/index 2 \/ 2/);
    await editor.locator('sealpixel-toolbar [data-tool="filter"]').click();
    // pluginOptions reached the element through the wrapper: three presets plus "none".
    await expect(editor.locator('[data-preset]')).toHaveCount(4);
    await expect(editor.locator('[data-preset="warm"]')).toHaveJSProperty('pressed', true);
    // Host rewinds the index from outside: filter no longer applied.
    await page.locator('[data-action="host-undo"]').click();
    await expect(index).toHaveText(/index 1 \/ 2/);
    await expect(editor.locator('[data-preset="warm"]')).toHaveJSProperty('pressed', false);
    // Download works from the wrapper.
    const downloadPromise = page.waitForEvent('download');
    await editor.locator('sealpixel-nav [part="download"]').click();
    expect((await downloadPromise).suggestedFilename()).toMatch(/^landscape-[0-9a-f]{8}\.png$/);
    await expect(page.getByTestId('processed')).toHaveText(/exported 120x80/);
  });
}

test('vanilla: the Astro component hydrates with a src url and default log', async ({ page }) => {
  await page.goto('/vanilla');
  await expect(page.locator('sealpixel-editor sealpixel-stage canvas')).toBeVisible();
  const editor = page.locator('sealpixel-editor');
  // Nobody listens for sealpixel:process here, so only Download is offered.
  await expect(editor.locator('sealpixel-nav [part="download"]')).toBeVisible();
  await expect(editor.locator('sealpixel-nav [part="export"]')).toHaveCount(0);
  await editor.locator('sealpixel-toolbar [data-tool="filter"]').click();
  await expect(editor.locator('[data-preset="warm"]')).toHaveJSProperty('pressed', true);
  await editor.locator('[data-preset="sepia"]').click();
  await expect(page.getByTestId('index')).toHaveText(/index 3 \/ 3/);
});

test('parity: local and server render hashes are identical', async ({ page }) => {
  await page.goto('/parity');
  await page.getByRole('button', { name: 'Load fixture with the shared log' }).click();
  await expect(page.locator('[data-action="parity"]')).toBeEnabled();
  await page.locator('[data-action="parity"]').click();
  await expect(page.getByTestId('hashes')).toContainText('IDENTICAL', { timeout: 30_000 });
  const text = (await page.getByTestId('hashes').textContent()) as string;
  const hashes = text.match(/[0-9a-f]{64}/g) ?? [];
  expect(hashes).toHaveLength(2);
  expect(hashes[0]).toBe(hashes[1]);
});

test('large image: the sample above the client limit gets a browser working copy, and the page sends the log and the sample id to the endpoint', async ({
  page,
}) => {
  test.setTimeout(180_000);
  // The endpoint is mocked: this test is about what the page sends and shows.
  // The parity test above renders on the real local route.
  const renders: string[] = [];
  const rendered = readFileSync(
    join(import.meta.dirname, '..', '..', '..', 'fixtures', 'images', 'landscape-120x80.png'),
  );
  await page.route('**/api/render', async (route) => {
    renders.push(route.request().postData() ?? '');
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      headers: {
        'x-sealpixel-hash': 'ab'.repeat(32),
        'x-sealpixel-width': '6126',
        'x-sealpixel-height': '4136',
        'x-sealpixel-c2pa': 'signed',
        'server-timing':
          'check;dur=1.0, decode;dur=2.0, render;dur=3.0, encode;dur=4.0, total;dur=10.0, sign;dur=5.0',
      },
      body: rendered,
    });
  });
  await page.goto('/server');
  // No upload, no drop zone and no picker: the page loads its one sample.
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.locator('[data-sample]')).toHaveCount(0);
  await expect(page.getByTestId('sample')).toContainText('6126 × 4136');
  await expect(page.getByTestId('attribution')).toContainText('CC0 1.0');
  // 25.3 MP, above the editor's 16 MP client limit: the browser builds the working copy.
  // Stage 1 prints the sample's size before the load, so the loaded state is
  // what the enabled Render button proves, not the headline.
  await expect(page.locator('[data-action="render"]')).toBeEnabled({ timeout: 90_000 });
  await expect(page.getByTestId('stage-1')).toHaveText(/6126 × 4136/);
  await expect(page.locator('.stage', { has: page.getByTestId('stage-1') })).not.toContainText(
    'loading',
  );
  const state = await page.locator('sealpixel-editor').evaluate((el) => {
    const s = (
      el as unknown as {
        getSession: () => {
          getState: () => { resident: boolean; preview: { image: { width: number } } | null };
        };
      }
    )
      .getSession()
      .getState();
    return { resident: s.resident, previewWidth: s.preview?.image.width ?? null };
  });
  expect(state.resident).toBe(false);
  // A redaction through the session: the page builds the manifest definition
  // of the log in the browser with @sealpixel/c2pa and shows it beside the log.
  await page.locator('sealpixel-editor').evaluate((el) => {
    (el as unknown as { getSession: () => { dispatch: (op: unknown) => void } })
      .getSession()
      .dispatch({
        type: 'redact.add',
        id: 'e2e-plate',
        region: { kind: 'rect', rect: { x: 0.2, y: 0.25, width: 0.4, height: 0.5 } },
        mode: 'pixelate',
        amount: 64,
      });
  });
  await expect(page.getByTestId('definition-json')).toContainText('c2pa.edited', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('definition-json')).toContainText('"unit": "percent"');
  await expect(page.getByTestId('definition-json')).not.toContainText('c2pa.redacted');
  // The editor renders nothing itself on this page, loading sent nothing, and
  // the loaded editor has no file control either.
  await expect(page.locator('sealpixel-editor sealpixel-nav [part="download"]')).toHaveCount(0);
  await expect(page.locator('sealpixel-editor input[type="file"]')).toHaveCount(0);
  expect(renders).toEqual([]);

  await page.locator('[data-action="render"]').click();
  await expect(page.getByTestId('result-image')).toBeVisible({ timeout: 30_000 });
  // Stage 4 and the readout show what the endpoint answered.
  await expect(page.getByTestId('stage-4')).toHaveText(/6126 × 4136/);
  await expect(page.getByTestId('result-meta')).toContainText(`sha256 ${'ab'.repeat(32)}`);
  await expect(page.getByTestId('result-meta')).toContainText('render 3 ms');
  // The size of the returned file, which explains most of the round trip.
  await expect(page.locator('.stage', { has: page.getByTestId('stage-4') })).toContainText(
    `rendered, ${(rendered.byteLength / 1024).toFixed(1)} kB`,
  );
  await expect(page.getByTestId('result-meta')).toContainText(
    `download of the ${(rendered.byteLength / 1024).toFixed(1)} kB file`,
  );
  // The endpoint said it signed: the page says what the file carries and
  // where to read it, and labels the test certificate.
  await expect(page.getByTestId('result-meta')).toContainText('sign 5 ms');
  await expect(page.getByTestId('stage-4').locator('..')).toContainText('C2PA manifest');
  await expect(page.getByTestId('c2pa')).toContainText('test certificate');
  await expect(page.getByTestId('c2pa')).toContainText('"Unrecognised signer" is expected');
  await expect(
    page.getByTestId('result').getByRole('link', { name: 'Open Content Credentials Verify' }),
  ).toHaveAttribute('href', 'https://contentcredentials.org/verify');
  // One request: the sample's id with the editor's log and index, no image
  // bytes, and the ask for a signed file.
  expect(renders).toHaveLength(1);
  const body = JSON.parse(renders[0] as string) as Record<string, unknown> & {
    editLog: { source: { width: number; height: number }; ops: unknown[] };
    upTo: number;
    output: { format: string; quality: number };
  };
  expect(Object.keys(body).sort()).toEqual(['c2pa', 'editLog', 'image', 'output', 'upTo']);
  expect(body['c2pa']).toBe(true);
  expect(body['image']).toBe('street');
  expect(body.editLog.source).toMatchObject({ width: 6126, height: 4136 });
  expect(body.upTo).toBe(body.editLog.ops.length);
  expect(body.output).toEqual({ format: 'image/jpeg', quality: 0.85 });
});

test('large image: an endpoint without a key says the file is unsigned', async ({ page }) => {
  const rendered = readFileSync(
    join(import.meta.dirname, '..', '..', '..', 'fixtures', 'images', 'landscape-120x80.png'),
  );
  await page.route('**/api/render', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/png',
      headers: {
        'x-sealpixel-hash': 'cd'.repeat(32),
        'x-sealpixel-width': '6126',
        'x-sealpixel-height': '4136',
        'server-timing':
          'check;dur=1.0, decode;dur=2.0, render;dur=3.0, encode;dur=4.0, total;dur=10.0',
      },
      body: rendered,
    }),
  );
  await page.goto('/server');
  await expect(page.locator('[data-action="render"]')).toBeEnabled({ timeout: 90_000 });
  await page.locator('[data-action="render"]').click();
  await expect(page.getByTestId('result-image')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('c2pa')).toHaveText(
    'This endpoint holds no signing key, so the file carries no C2PA manifest.',
  );
  await expect(page.getByTestId('result-meta')).not.toContainText('sign ');
});

test('large image: an endpoint whose signing failed says so, and does not say it has no key', async ({
  page,
}) => {
  const rendered = readFileSync(
    join(import.meta.dirname, '..', '..', '..', 'fixtures', 'images', 'landscape-120x80.png'),
  );
  await page.route('**/api/render', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/png',
      headers: {
        'x-sealpixel-hash': 'ef'.repeat(32),
        'x-sealpixel-width': '6126',
        'x-sealpixel-height': '4136',
        'x-sealpixel-c2pa': 'failed',
        'server-timing':
          'check;dur=1.0, decode;dur=2.0, render;dur=3.0, encode;dur=4.0, total;dur=10.0, sign;dur=5.0',
      },
      body: rendered,
    }),
  );
  await page.goto('/server');
  await expect(page.locator('[data-action="render"]')).toBeEnabled({ timeout: 90_000 });
  await page.locator('[data-action="render"]').click();
  await expect(page.getByTestId('result-image')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('c2pa')).toContainText(
    'This endpoint holds a signing key. The signing failed',
  );
  await expect(page.getByTestId('c2pa')).not.toContainText('holds no signing key');
  await expect(
    page.getByTestId('result').getByRole('link', { name: 'Open Content Credentials Verify' }),
  ).toHaveCount(0);
});

test('large image: an endpoint error is shown as it is', async ({ page }) => {
  await page.route('**/api/render', (route) =>
    route.fulfill({
      status: 429,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'RATE_LIMITED', message: 'Try again in 6s.' }),
    }),
  );
  await page.goto('/server');
  await expect(page.getByTestId('stage-1')).toHaveText(/6126 × 4136/, { timeout: 90_000 });
  await expect(page.locator('[data-action="render"]')).toBeEnabled({ timeout: 90_000 });
  await page.locator('[data-action="render"]').click();
  await expect(page.getByTestId('failure')).toHaveText('RATE_LIMITED 429: Try again in 6s.');
});
