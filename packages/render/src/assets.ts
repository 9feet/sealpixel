import {
  type AnyPlugin,
  type AssetResolver,
  type EditLog,
  SealpixelError,
  staticAssetResolver,
} from '@sealpixel/core';

/** The bytes of one font or image, under the id that the ops use. */
export interface AssetBytes {
  id: string;
  bytes: Uint8Array;
}

/** An asset that a render can need. */
export interface AssetInfo {
  id: string;
  /** The sha256 that the bytes must have. */
  sha256: string;
  /** Where the declaration says the bytes are. Information for the host only. */
  url?: string;
}

/**
 * Lists the assets that a render can need: the declarations of the plugins,
 * then the entries of `editLog.assets`. A plugin declaration wins over a log
 * entry with the same id. Pure: it reads and fetches nothing.
 */
export function assetDeclarations(
  plugins: readonly AnyPlugin[],
  editLog?: Pick<EditLog, 'assets'> | null,
): AssetInfo[] {
  const byId = new Map<string, AssetInfo>();
  for (const decl of [...plugins.flatMap((p) => p.assets ?? []), ...(editLog?.assets ?? [])]) {
    if (byId.has(decl.id)) continue;
    byId.set(decl.id, {
      id: decl.id,
      sha256: decl.hash,
      ...(decl.url === undefined ? {} : { url: decl.url }),
    });
  }
  return [...byId.values()];
}

/**
 * A resolver over bytes the host passed. It never loads anything. An id
 * without bytes is `MISSING_ASSET`. Bytes whose sha256 differs from the
 * declaration are `SOURCE_MISMATCH`. Both carry `details.assetId`.
 */
export function passedAssetResolver(
  passed: ReadonlyMap<string, Uint8Array>,
  declarations: readonly AssetInfo[],
  hashOf: (bytes: Uint8Array) => string,
): AssetResolver {
  const declared = new Map(declarations.map((d) => [d.id, d.sha256]));
  return {
    declarations: () =>
      declarations.filter((d) => passed.has(d.id)).map((d) => ({ id: d.id, hash: d.sha256 })),
    async resolve(id) {
      const bytes = passed.get(id);
      if (bytes === undefined) {
        throw new SealpixelError('MISSING_ASSET', `asset "${id}" was not passed to the renderer`, {
          assetId: id,
        });
      }
      const expected = declared.get(id);
      const actual = hashOf(bytes);
      if (expected !== undefined && actual !== expected) {
        throw new SealpixelError(
          'SOURCE_MISMATCH',
          `asset "${id}" has sha256 ${actual}, the declaration expects ${expected}`,
          { assetId: id },
        );
      }
      // Only the asset asked for is hashed, not every one the host passed.
      return staticAssetResolver([{ declaration: { id, hash: actual }, bytes }], hashOf).resolve(
        id,
      );
    },
  };
}

/**
 * The passed assets whose bytes match their declared sha256, or that have no
 * declaration. The renderer puts these into the core before the render, so the
 * pipeline runs once. A mismatched asset stays out: when the render needs it,
 * the resolver throws `SOURCE_MISMATCH`.
 */
export function verifiedAssets(
  passed: ReadonlyMap<string, Uint8Array>,
  declarations: readonly AssetInfo[],
  hashOf: (bytes: Uint8Array) => string,
): [id: string, bytes: Uint8Array][] {
  const declared = new Map(declarations.map((d) => [d.id, d.sha256]));
  return [...passed].filter(([id, bytes]) => {
    const expected = declared.get(id);
    return expected === undefined || hashOf(bytes) === expected;
  });
}
