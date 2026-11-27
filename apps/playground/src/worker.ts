/** Playground worker: first-party plugins plus the example plugins. */
import { startSealpixelWorker } from '@sealpixel/core/worker';
import { allPlugins } from '@sealpixel/plugins';
import { createInvertWasmPlugin } from '@sealpixel-examples/invert';
import { spotlightPlugin } from '@sealpixel-examples/spotlight';

const invert = createInvertWasmPlugin(() =>
  WebAssembly.compileStreaming(
    fetch(new URL('../../../examples/plugins/acme-invert/src/kernel.wasm', import.meta.url)),
  ),
);

startSealpixelWorker({ plugins: [...allPlugins, invert, spotlightPlugin] });
