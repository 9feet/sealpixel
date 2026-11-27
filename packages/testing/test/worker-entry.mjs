// Node worker_threads entry used by worker.test.ts.
import { parentPort } from 'node:worker_threads';
import { startSealpixelWorker } from '@sealpixel/core/worker';
import { allPlugins } from '@sealpixel/plugins';
import { invertWasmPlugin } from '@sealpixel-examples/invert';
import { spotlightPlugin } from '@sealpixel-examples/spotlight';

startSealpixelWorker({
  plugins: [...allPlugins, invertWasmPlugin, spotlightPlugin],
  transport: {
    postMessage: (message, transfer) => parentPort.postMessage(message, transfer),
    onMessage: (handler) => parentPort.on('message', handler),
    close: () => parentPort.close(),
  },
});
