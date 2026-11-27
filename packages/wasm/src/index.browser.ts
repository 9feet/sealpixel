import { BINARY_SHA256 } from './generated/package-info.js';
import * as glue from './generated/sealpixel_core.js';
import type { LoadOptions, SealpixelWasm } from './types.js';
import { initialiser, once, sourceSha256 } from './wrap.js';

export type * from './types.js';

const initialise = initialiser(glue);

// Streamed from its URL, so the bytes are never in hand: the hash is the
// one build.mjs recorded for the binary that ships next to this glue.
const defaultLoad = once(() =>
  initialise(new URL('./generated/sealpixel_core_bg.wasm', import.meta.url), () => BINARY_SHA256),
);

/**
 * Loads the Sealpixel core in browsers and workers. Bundlers resolve the
 * `new URL(..., import.meta.url)` reference and emit the binary as an asset.
 */
export async function loadSealpixelWasm(options: LoadOptions = {}): Promise<SealpixelWasm> {
  if (options.module === undefined) return defaultLoad();
  const source = options.module;
  return initialise(source, () => sourceSha256(glue, source));
}
