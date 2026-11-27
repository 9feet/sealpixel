import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as glue from './generated/sealpixel_core.js';
import type { LoadOptions, SealpixelWasm } from './types.js';
import { initialiser, once, sourceSha256 } from './wrap.js';

export type * from './types.js';

const initialise = initialiser(glue);

const defaultLoad = once(async () => {
  const bytes = await readBinary();
  // Hashed from the bytes, not taken from build.mjs: a bundler may have
  // replaced the binary next to this glue. Lazily, on the first identity().
  return initialise(bytes, () => glue.sha256_hex(bytes));
});

/**
 * The binary sits next to the glue in the published package. Bundlers that
 * inline this module move `import.meta.url`, so fall back to resolving the
 * package export `@sealpixel/wasm/sealpixel_core_bg.wasm` from node_modules.
 */
async function readBinary(): Promise<Uint8Array> {
  const local = new URL('./generated/sealpixel_core_bg.wasm', import.meta.url);
  try {
    return await readFile(fileURLToPath(local));
  } catch (error) {
    if ((error as { code?: string }).code !== 'ENOENT') throw error;
    const resolved = import.meta.resolve('@sealpixel/wasm/sealpixel_core_bg.wasm');
    return readFile(fileURLToPath(resolved));
  }
}

/**
 * Loads the Sealpixel core on Node, Deno and Bun by reading the binary from disk.
 * Works with esbuild bundling when `.wasm` files are copied as assets.
 */
export async function loadSealpixelWasm(options: LoadOptions = {}): Promise<SealpixelWasm> {
  if (options.module === undefined) return defaultLoad();
  const source =
    typeof options.module === 'string' ? await readFile(options.module) : options.module;
  return initialise(source, () => sourceSha256(glue, source));
}
