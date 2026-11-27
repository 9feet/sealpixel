import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

/**
 * Every browser starter boots the editor with the same edit log and downloads
 * the result. The file name carries the first eight hash characters, so equal
 * names across frameworks are the parity story in one assertion.
 */
const starters = [
  ['vanilla', 4183],
  ['react', 4184],
  ['vue', 4185],
  ['svelte', 4186],
  ['astro', 4187],
] as const;

test('all browser starters boot and download the same hash', async ({ page }) => {
  const names = new Set<string>();
  for (const [name, port] of starters) {
    await test.step(name, async () => {
      await page.goto(`http://localhost:${port}/`);
      const editor = page.locator('sealpixel-editor');
      await expect(editor.locator('sealpixel-stage canvas')).toBeVisible({ timeout: 30_000 });
      await expect(editor.locator('sealpixel-nav input[type="range"]')).toHaveValue('2');
      const download = page.waitForEvent('download');
      await editor.locator('sealpixel-nav [part="download"]').click();
      const file = (await download).suggestedFilename();
      expect(file).toMatch(/^landscape-[0-9a-f]{8}\.png$/);
      names.add(file);
      await expect(page.getByTestId('processed')).toContainText(
        /exported 120x80 sha256 [0-9a-f]{64}/,
      );
    });
  }
  expect([...names]).toHaveLength(1);

  // The Node starter renders the same log with @sealpixel/render; its hash must match the download name.
  const server = execFileSync('node', ['examples/starters/render-node/src/render-once.mjs'], {
    encoding: 'utf8',
  });
  const hash = /sha256 ([0-9a-f]{64})/.exec(server)?.[1];
  expect(hash).toBeDefined();
  expect([...names][0]).toBe(`landscape-${hash?.slice(0, 8)}.png`);
});

test('the configuration starter switches between three products at runtime', async ({ page }) => {
  await page.goto('http://localhost:4188/');
  const editor = page.locator('sealpixel-editor');
  await expect(editor.locator('sealpixel-stage canvas')).toBeVisible({ timeout: 30_000 });
  // Profile photo: two tools, round crop, no timeline, no Export, custom label.
  await expect(editor.locator('sealpixel-toolbar [data-tool]')).toHaveCount(2);
  await expect(editor.locator('sealpixel-stage svg [data-crop-shape="circle"]')).toHaveCount(1);
  await expect(editor.locator('sealpixel-nav [part="history"]')).toHaveCount(0);
  await expect(editor.locator('sealpixel-nav [part="export"]')).toHaveCount(0);
  await expect(editor.locator('sealpixel-nav [part="download"]')).toContainText('Save avatar');
  await expect(page.getByTestId('config')).toContainText('"shape": "circle"');
  // Redaction desk: three tools, German interface.
  await page.locator('[data-config="redaction"]').click();
  await expect(editor.locator('sealpixel-toolbar [data-tool]')).toHaveCount(3);
  await expect(editor.locator('sealpixel-nav [part="download"]')).toContainText('Herunterladen');
  // Studio: every tool, timeline back.
  await page.locator('[data-config="studio"]').click();
  await expect(editor.locator('sealpixel-toolbar [data-tool]')).toHaveCount(9);
  await expect(editor.locator('sealpixel-nav [part="history"]')).toHaveCount(1);
});
