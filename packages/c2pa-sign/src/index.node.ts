import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as glue from './generated/sealpixel_c2pa_sign.js';
import type { C2paSign, LoadOptions } from './types.js';
import { once, wrap } from './wrap.js';

export type * from './types.js';
export { pemToDer } from './wrap.js';

const defaultLoad = once(async () => {
  await glue.default({ module_or_path: await readBinary() });
  return wrap(glue);
});

/**
 * The binary sits next to the glue in the published package. Bundlers that
 * inline this module move `import.meta.url`, so fall back to resolving the
 * package export from node_modules.
 */
async function readBinary(): Promise<Uint8Array> {
  const local = new URL('./generated/sealpixel_c2pa_sign_bg.wasm', import.meta.url);
  try {
    return await readFile(fileURLToPath(local));
  } catch (error) {
    if ((error as { code?: string }).code !== 'ENOENT') throw error;
    const resolved = import.meta.resolve('@sealpixel/c2pa-sign/sealpixel_c2pa_sign_bg.wasm');
    return readFile(fileURLToPath(resolved));
  }
}

/** Loads the signing module on Node, Deno and Bun by reading the binary from disk. */
export async function loadC2paSign(options: LoadOptions = {}): Promise<C2paSign> {
  if (options.module === undefined) return defaultLoad();
  const source =
    typeof options.module === 'string' ? await readFile(options.module) : options.module;
  await glue.default({ module_or_path: source });
  return wrap(glue);
}
