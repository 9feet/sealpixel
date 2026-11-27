import { startSealpixelWorker } from '@sealpixel/core/worker';
import { allPlugins } from '@sealpixel/plugins';
import { loadSealpixelWasm } from '@sealpixel/wasm';
import { createInvertWasmPlugin } from '@sealpixel-examples/invert';
import { spotlightPlugin } from '@sealpixel-examples/spotlight';

const invert = createInvertWasmPlugin(() =>
  WebAssembly.compileStreaming(
    fetch(new URL('/examples/plugins/acme-invert/src/kernel.wasm', location.origin)),
  ),
);

startSealpixelWorker({
  plugins: [...allPlugins, invert, spotlightPlugin],
  wasm: loadSealpixelWasm({
    module: new URL('/packages/wasm/dist/generated/sealpixel_core_bg.wasm', location.origin),
  }),
});
