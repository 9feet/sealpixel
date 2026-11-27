/**
 * Browser parity harness. Bundled by `browser/build.mjs` into `harness.js` so
 * the page needs no import map or bundler-specific wasm handling.
 */
import { createAssetResolver, createRegistry, render } from '@sealpixel/core';
import { DEFAULT_FONT } from '@sealpixel/plugin-annotate';
import { allPlugins } from '@sealpixel/plugins';
import { type GoldenOutcome, type GoldensFile, runGoldens } from '@sealpixel/testing';
import { loadSealpixelWasm } from '@sealpixel/wasm';
import { createInvertWasmPlugin } from '@sealpixel-examples/invert';
import { spotlightPlugin } from '@sealpixel-examples/spotlight';

declare global {
  interface Window {
    __sealpixelParity: Promise<{ coreVersion: string; outcomes: GoldenOutcome[] }>;
  }
}

const reader = {
  readImage: async (name: string) => {
    const res = await fetch(`/fixtures/images/${name}`);
    if (!res.ok) throw new Error(`fixture ${name}: ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  },
};

const status = document.getElementById('status') as HTMLElement;
const out = document.getElementById('out') as HTMLElement;

const invert = createInvertWasmPlugin(() =>
  WebAssembly.compileStreaming(
    fetch(new URL('/examples/plugins/acme-invert/src/kernel.wasm', location.origin)),
  ),
);
const defaultRegistry = createRegistry([...allPlugins, invert, spotlightPlugin]);

window.__sealpixelParity = (async () => {
  const goldens = (await (await fetch('/fixtures/goldens.json')).json()) as GoldensFile;
  const wasm = await loadSealpixelWasm({
    module: new URL('/packages/wasm/dist/generated/sealpixel_core_bg.wasm', location.origin),
  });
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
  const outcomes = await runGoldens(goldens, reader, (image, log, options) =>
    render(image, log, { ...options, wasm, registry: defaultRegistry, assets }),
  );
  out.textContent = JSON.stringify(outcomes, null, 2);
  status.textContent = outcomes.every((o) => o.ok) ? 'ok' : 'failed';
  return { coreVersion: wasm.version(), outcomes };
})().catch((error: Error) => {
  status.textContent = `error: ${error.name}: ${error.message}`;
  throw error;
});
