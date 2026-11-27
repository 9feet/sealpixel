import { createAssetResolver, createRegistry, WorkerRenderer, withAssets } from '@sealpixel/core';
import { DEFAULT_FONT } from '@sealpixel/plugin-annotate';
import { allPlugins } from '@sealpixel/plugins';
import type { GoldensFile } from '@sealpixel/testing';
import { createInvertWasmPlugin } from '@sealpixel-examples/invert';
import { spotlightPlugin } from '@sealpixel-examples/spotlight';

declare global {
  interface Window {
    __sealpixelWorker: Promise<{ id: string; hash: string; expected: string }[]>;
  }
}

const status = document.getElementById('status') as HTMLElement;

const defaultRegistry = createRegistry([
  ...allPlugins,
  createInvertWasmPlugin(() =>
    WebAssembly.compileStreaming(
      fetch(new URL('/examples/plugins/acme-invert/src/kernel.wasm', location.origin)),
    ),
  ),
  spotlightPlugin,
]);

window.__sealpixelWorker = (async () => {
  const worker = new Worker('/packages/testing/browser/worker.js', { type: 'module' });
  const renderer = new WorkerRenderer(worker);
  await renderer.init();
  const assets = createAssetResolver({
    assets: [
      { ...DEFAULT_FONT, url: '/fixtures/assets/Roboto-Regular.ttf' },
      {
        id: 'sticker.checker',
        hash: 'd0d40a599602d58bd993c72baa6e843df236f76a96821688d4ae59ad50462a5d',
        url: '/fixtures/images/rgba-checker-32x32.png',
      },
    ],
    baseUrl: location.origin,
  });
  const goldens = (await (await fetch('/fixtures/goldens.json')).json()) as GoldensFile;
  const results: { id: string; hash: string; expected: string }[] = [];
  let loaded = '';
  for (const c of goldens.cases) {
    if (c.image !== loaded) {
      const bytes = new Uint8Array(
        await (await fetch(`/fixtures/images/${c.image}`)).arrayBuffer(),
      );
      await renderer.load(bytes, c.log.source.id);
      loaded = c.image;
    }
    const log = defaultRegistry.parseEditLog(c.log);
    const out = await withAssets(
      () => renderer.export({ log, output: c.output }),
      assets,
      (id, bytes) => renderer.putAsset(id, bytes),
    );
    results.push({ id: c.id, hash: out.hash, expected: c.hash });
  }
  renderer.dispose();
  status.textContent = results.every((r) => r.hash === r.expected) ? 'ok' : 'failed';
  return results;
})().catch((error: Error) => {
  status.textContent = `error: ${error.name}: ${error.message}`;
  throw error;
});
