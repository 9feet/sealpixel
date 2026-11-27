/** The default render worker: the default first-party plugins, loaded by `@sealpixel/element`. */
import { startSealpixelWorker } from '@sealpixel/core/worker';
import { defaultPlugins } from '@sealpixel/plugins';

startSealpixelWorker({ plugins: defaultPlugins });
