import * as glue from './generated/sealpixel_c2pa_sign.js';
import type { C2paSign, LoadOptions } from './types.js';
import { once, wrap } from './wrap.js';

export type * from './types.js';
export { pemToDer } from './wrap.js';

const defaultLoad = once(async () => {
  await glue.default({
    module_or_path: new URL('./generated/sealpixel_c2pa_sign_bg.wasm', import.meta.url),
  });
  return wrap(glue);
});

/**
 * Loads the signing module in browsers and workers. Signing belongs on a
 * server, where the key is; this entry exists so a bundle resolves.
 */
export async function loadC2paSign(options: LoadOptions = {}): Promise<C2paSign> {
  if (options.module === undefined) return defaultLoad();
  await glue.default({ module_or_path: options.module });
  return wrap(glue);
}
