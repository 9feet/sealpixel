import type { SealpixelWasm } from '@sealpixel/wasm';
import { SealpixelError } from './errors.js';
import type { AssetDeclaration } from './plugin.js';

/** Supplies asset bytes by id. Implementations verify the declared hash. */
export interface AssetResolver {
  resolve(id: string): Promise<Uint8Array>;
  /** Declared assets, used to pre-load and to verify hashes. */
  declarations(): readonly AssetDeclaration[];
}

export interface AssetResolverOptions {
  assets: readonly AssetDeclaration[];
  /** Resolves relative `url`s. Defaults to the document location in browsers. */
  baseUrl?: string | URL;
  fetch?: typeof fetch;
  /** Computes sha256 for verification. Defaults to WebCrypto. */
  sha256?: (bytes: Uint8Array) => Promise<string> | string;
}

/**
 * Fetch-based resolver. Every asset must be declared with a hash; bytes whose
 * hash differs are rejected, so client and server render the same glyphs.
 */
export function createAssetResolver(options: AssetResolverOptions): AssetResolver {
  const byId = new Map(options.assets.map((a) => [a.id, a]));
  const cache = new Map<string, Promise<Uint8Array>>();
  const doFetch = options.fetch ?? fetch;
  const sha = options.sha256 ?? webCryptoSha256;
  return {
    declarations: () => options.assets,
    resolve(id) {
      const cached = cache.get(id);
      if (cached) return cached;
      const decl = byId.get(id);
      if (!decl)
        return Promise.reject(new SealpixelError('MISSING_ASSET', `asset "${id}" is not declared`));
      const pending = (async () => {
        if (!decl.url) throw new SealpixelError('MISSING_ASSET', `asset "${id}" has no url`);
        const url = options.baseUrl ? new URL(decl.url, options.baseUrl).toString() : decl.url;
        const res = await doFetch(url);
        if (!res.ok)
          throw new SealpixelError(
            'MISSING_ASSET',
            `asset "${id}": HTTP ${res.status} from ${url}`,
          );
        const bytes = new Uint8Array(await res.arrayBuffer());
        return verify(id, decl, bytes, sha);
      })().catch((error) => {
        cache.delete(id);
        throw error;
      });
      cache.set(id, pending);
      return pending;
    },
  };
}

/** Resolver over in-memory bytes (tests, servers with preloaded assets). */
export function staticAssetResolver(
  entries: readonly { declaration: AssetDeclaration; bytes: Uint8Array }[],
  sha256: (bytes: Uint8Array) => Promise<string> | string = webCryptoSha256,
): AssetResolver {
  const map = new Map(entries.map((e) => [e.declaration.id, e]));
  return {
    declarations: () => entries.map((e) => e.declaration),
    async resolve(id) {
      const e = map.get(id);
      if (!e) throw new SealpixelError('MISSING_ASSET', `asset "${id}" is not declared`);
      return verify(id, e.declaration, e.bytes, sha256);
    },
  };
}

async function verify(
  id: string,
  decl: AssetDeclaration,
  bytes: Uint8Array,
  sha256: (bytes: Uint8Array) => Promise<string> | string,
): Promise<Uint8Array> {
  const actual = await sha256(bytes);
  if (actual !== decl.hash) {
    throw new SealpixelError(
      'MISSING_ASSET',
      `asset "${id}" hash mismatch: expected ${decl.hash}, got ${actual}`,
    );
  }
  return bytes;
}

export async function webCryptoSha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Id of the asset a `MISSING_ASSET` error refers to, if the error carries it. */
export function missingAssetId(error: unknown): string | null {
  if (!(error instanceof Error) || error.name !== 'MISSING_ASSET') return null;
  const details = (error as { details?: { assetId?: unknown } }).details;
  if (details && typeof details.assetId === 'string') return details.assetId;
  const m = /asset "([^"]+)"/.exec(error.message);
  return m?.[1] ?? null;
}

/**
 * Runs `fn`, and whenever it fails with `MISSING_ASSET`, resolves that asset,
 * stores it with `put`, and retries. Gives up after `limit` distinct assets.
 */
export async function withAssets<T>(
  fn: () => Promise<T>,
  resolver: AssetResolver | undefined,
  put: (id: string, bytes: Uint8Array) => Promise<void> | void,
  limit = 16,
): Promise<T> {
  const loaded = new Set<string>();
  for (;;) {
    try {
      return await fn();
    } catch (error) {
      const id = missingAssetId(error);
      if (!id || !resolver || loaded.has(id) || loaded.size >= limit) throw error;
      const bytes = await resolver.resolve(id);
      await put(id, bytes);
      loaded.add(id);
    }
  }
}

/** Uses a loaded core to hash, so the value equals the core's own sha256. */
export function wasmSha256(wasm: SealpixelWasm): (bytes: Uint8Array) => string {
  return (bytes) => wasm.sha256Hex(bytes);
}
