import { expect, test } from '@playwright/test';

test('customize: presets, tokens, parts, locale and tool selection restyle the editor live', async ({
  page,
}) => {
  await page.goto('/customize');
  const editor = page.locator('sealpixel-editor');
  await expect(editor.locator('sealpixel-stage canvas')).toBeVisible();
  const accentOf = () =>
    editor.evaluate((el) =>
      getComputedStyle(el).getPropertyValue('--sealpixel-color-accent').trim(),
    );
  expect(await accentOf()).toBe('#ff6f4c');

  // Preset swaps the whole palette through a stylesheet.
  await page.locator('[data-preset="nocturne"]').click();
  await expect.poll(accentOf).toBe('#b48cff');
  await expect(page.getByTestId('css-output')).toContainText(
    "@import '@sealpixel/ui/themes/nocturne.css'",
  );

  // A token override wins over the preset and lands in the generated CSS.
  await page.locator('#radius').fill('0');
  await expect
    .poll(() =>
      editor.evaluate((el) => getComputedStyle(el).getPropertyValue('--sealpixel-radius').trim()),
    )
    .toBe('0px');
  await expect(page.getByTestId('css-output')).toContainText('--sealpixel-radius: 0px;');

  // Mode toggles the reflected attribute.
  await page.locator('[data-mode="light"]').click();
  await expect(editor).toHaveAttribute('theme', 'light');

  // Locale swaps the labels.
  await page.locator('#locale').selectOption('de');
  await expect(editor.locator('sealpixel-nav [part="download"]')).toContainText('Herunterladen');

  // Tool selection removes plugins; the toolbar follows.
  await expect(editor.locator('sealpixel-toolbar [data-tool]')).toHaveCount(9);
  await page.locator('#tools [data-tool="sticker"]').uncheck();
  await page.locator('#tools [data-tool="watermark"]').uncheck();
  await expect(editor.locator('sealpixel-toolbar [data-tool]')).toHaveCount(7);
  await expect(editor.locator('sealpixel-toolbar [data-tool="sticker"]')).toHaveCount(0);

  // ::part hooks reach into the shadow tree. The pill rule has to arrive at
  // the tool rail and at the icon chip inside it, not only in the printed CSS.
  const radiusOf = (sel: string) =>
    editor
      .locator(sel)
      .first()
      .evaluate((el) => getComputedStyle(el).borderRadius);
  const before = await radiusOf('sealpixel-toolbar [part="tool"]');
  expect(before).not.toBe('999px');
  await page.locator('#part-pill').check();
  await expect.poll(() => radiusOf('sealpixel-toolbar [part="tool"]')).toBe('999px');
  await expect.poll(() => radiusOf('sealpixel-toolbar [part="tool"] .icon')).toBe('999px');
  await expect(page.getByTestId('css-output')).toContainText('sealpixel-editor::part(tool)');
  await page.locator('#part-pill').uncheck();
  await expect.poll(() => radiusOf('sealpixel-toolbar [part="tool"]')).toBe(before);
  await page.locator('#part-no-export').check();
  await expect(editor.locator('sealpixel-nav [part="export"]')).toBeHidden();
  await expect(page.getByTestId('css-output')).toContainText('sealpixel-editor::part(export)');

  // Export hands the result to the page and confirms it with a toast.
  //
  // The toast clears itself five seconds after the export resolves, and five
  // seconds is also the default expect timeout. That left the assertion no
  // margin: on a loaded runner the export alone outlasted the window, so the
  // toast was reported as never found. The wait has to cover the export, not
  // just the toast — the assertion polls from the click, so it still matches
  // the moment the toast appears.
  await page.locator('#part-no-export').uncheck();
  await editor.locator('sealpixel-nav [part="export"]').click();
  await expect(editor.locator('[part="toast"]')).toContainText(/PNG.*1600 × 1067/, {
    timeout: 30_000,
  });
  await expect(editor.locator('[part="toast"] code')).toHaveText(/^[0-9a-f]{12}$/);
  await expect(page.getByTestId('processed')).toContainText('image/png 1600×1067');

  // Reset restores the defaults.
  await page.locator('#reset').click();
  await expect.poll(accentOf).toBe('#ff6f4c');
  await expect(editor.locator('sealpixel-toolbar [data-tool]')).toHaveCount(9);
  await expect(editor.locator('sealpixel-nav [part="export"]')).toBeVisible();
});

test('customize: dials follow the preset, three colours make a palette, edits survive a change of tools, attributes and strings reach the snippet', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/customize');
  const editor = page.locator('sealpixel-editor');
  await expect(editor.locator('sealpixel-stage canvas')).toBeVisible();
  const token = (name: string) =>
    editor.evaluate((el, n) => getComputedStyle(el).getPropertyValue(n).trim(), name);
  /** The op types in the log, or null while the session has no image (a reload is under way). */
  const ops = () =>
    editor.evaluate((el) => {
      const session = (
        el as unknown as {
          getSession: () => {
            getState: () => { status: string };
            getEditLog: () => { log: { ops: { type: string }[] } };
          };
        }
      ).getSession();
      if (session.getState().status !== 'ready') return null;
      return session.getEditLog().log.ops.map((op) => op.type);
    });
  const css = page.getByTestId('css-output');
  const html = page.getByTestId('html-snippet');

  // An untouched dial shows the preset's value, and can then be set to the
  // page's own default: 12 px on Nocturne is a change and lands in the CSS.
  await page.locator('[data-preset="nocturne"]').click();
  await expect(page.locator('#radius')).toHaveValue('16');
  await expect(page.locator('#accent')).toHaveValue('#b48cff');
  await page.locator('#radius').fill('12');
  await expect.poll(() => token('--sealpixel-radius')).toBe('12px');
  await expect(css).toContainText('--sealpixel-radius: 12px;');
  // A touched dial keeps its value across presets; the font label names the preset's family.
  await page.locator('[data-preset="studio"]').click();
  await expect(page.locator('#radius')).toHaveValue('12');
  await expect(page.locator('#font option[value=""]')).toHaveText('Theme default (Georgia)');
  // The mode moves the colour inputs too.
  await page.locator('[data-preset="graphite"]').click();
  await page.locator('[data-mode="light"]').click();
  await expect(page.locator('#accent')).toHaveValue('#c2410c');
  await page.locator('[data-mode="dark"]').click();

  // Three colours make the palette: a light background under the dark mode
  // gets dark text and a light colour scheme, not the dark mode's light text.
  await page.locator('#bg').fill('#f4f4f6');
  await page.locator('#surface').fill('#ffffff');
  await expect.poll(() => token('--sealpixel-color-fg')).toBe('#1a1a1f');
  expect(await editor.evaluate((el) => getComputedStyle(el).colorScheme)).toBe('light');
  await expect(css).toContainText('--sealpixel-color-fg-muted:');
  await expect(css).toContainText('color-scheme: light;');
  await page.locator('#reset').click();
  await expect.poll(() => token('--sealpixel-color-fg')).toBe('#eef0f6');
  await expect(page.locator('#radius')).toHaveValue('12');

  // Motion, panel, attributes and strings reach the editor and the snippet.
  await page.locator('#motion').selectOption('none');
  await page.locator('#panel').fill('160');
  await page.locator('#show-history').selectOption('buttons');
  await page.locator('#download-label').fill('Save');
  await page.locator('#export-label').fill('Send to CMS');
  await expect.poll(() => token('--sealpixel-duration')).toBe('0ms');
  await expect.poll(() => token('--sealpixel-panel-size')).toBe('160px');
  await expect(editor.locator('sealpixel-nav input[type="range"]')).toHaveCount(0);
  await expect(editor.locator('sealpixel-nav [part="download"]')).toContainText('Save');
  await expect(editor.locator('sealpixel-nav [part="export"]')).toContainText('Send to CMS');
  await expect(html).toContainText('show-history="buttons"');
  await expect(html).toContainText('download-label="Save"');
  await expect(html).toContainText("editor.dictionary = { 'nav.export': 'Send to CMS' };");
  await page.locator('#show-download').selectOption('never');
  await expect(editor.locator('sealpixel-nav [part="download"]')).toBeHidden();
  await page.locator('#reset').click();
  await expect(editor.locator('sealpixel-nav input[type="range"]')).toHaveCount(1);
  await expect(html).toHaveText('<sealpixel-editor theme="dark" locale="en"></sealpixel-editor>');

  // Edits survive a change of tools. The starting log holds a finetune op;
  // add a filter, drop finetune: the image stays, the filter stays, the
  // finetune op leaves with its plugin. Before, the log named a plugin the
  // new session did not have, the load failed and the editor stood empty.
  await editor.locator('sealpixel-toolbar [data-tool="filter"]').click();
  await editor.locator('[data-preset="sepia"]').click();
  await expect.poll(ops).toEqual(['finetune.set', 'filter.set']);
  await page.locator('#tools [data-tool="finetune"]').uncheck();
  await expect.poll(ops).toEqual(['filter.set']);
  await expect(editor.locator('sealpixel-stage canvas')).toBeVisible();
  await expect(editor.locator('sealpixel-toolbar [data-tool="finetune"]')).toHaveCount(0);
  await expect(page.getByTestId('editor-error')).toBeEmpty();
  await expect(html).toContainText(
    "editor.plugins = allPlugins.filter((p) => !['finetune'].includes(p.id));",
  );
  await page.locator('#reset').click();
  await expect(editor.locator('sealpixel-toolbar [data-tool]')).toHaveCount(9);
  // The reload that brings finetune back has to land before the next dispatch.
  await expect.poll(ops).not.toBeNull();

  // Edits the new options refuse: the sample starts over and the page says so.
  await editor.evaluate((el) =>
    (el as unknown as { getSession: () => { dispatch: (op: unknown) => void } })
      .getSession()
      .dispatch({
        type: 'crop.set',
        id: 't-turned',
        rect: { x: 0, y: 0, width: 1, height: 0.5 },
        rotation: 0.3,
      }),
  );
  await expect.poll(ops).toContain('crop.set');
  await page.locator('#opt-crop-square').check();
  await expect(page.getByTestId('editor-error')).toContainText(
    'started over with the sample image',
  );
  await expect.poll(ops).toEqual(['finetune.set']);
  await expect(editor.locator('sealpixel-stage canvas')).toBeVisible();

  // An option the plugin refuses shows its message; Reset clears it.
  await page.locator('#plugin-options').fill('{"crop": {"rotationStep": -1}}');
  await page.locator('#plugin-options').blur();
  await expect(page.locator('#plugin-options-error')).toContainText('rotationStep');
  await page.locator('#reset').click();
  await expect(page.locator('#plugin-options-error')).toBeEmpty();
  await expect(page.getByTestId('editor-error')).toBeEmpty();

  // Copy writes the generated text and says so.
  await page.locator('#radius').fill('4');
  await page.locator('#copy').click();
  await expect(page.locator('#copied')).toHaveText('CSS copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    '--sealpixel-radius: 4px;',
  );
  await page.locator('#copy-html').click();
  await expect(page.locator('#copied')).toHaveText('HTML copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('<sealpixel-editor');
});
