import { z } from 'zod';
import { canonicalJson } from './canonical-json.js';
import { SealpixelError } from './errors.js';
import type { RenderPlan } from './plan.js';
import type { EditLog } from './types.js';

/**
 * The render manifest: what a render was made from and the hash of what it
 * produced, so that anyone with the original can check the result later.
 *
 * Version 1. `render({ manifest: true })` writes it, `verify()` in
 * `@sealpixel/render` and `sealpixel verify` in the native CLI read it. The
 * fields are public API: a field is added with a default, never renamed or
 * removed, and an incompatible change bumps `version`. The native CLI's
 * `sealpixel_core::manifest` is the same format.
 */
export const MANIFEST_VERSION = 1;

/** Which build produced the pixels. `kind` is `wasm` here, `native` for the CLI. */
export interface RendererIdentity {
  kind: 'wasm' | 'native';
  version: string;
  /** sha256 of the WebAssembly binary or the native executable, when the loader saw its bytes. */
  binarySha256: string | null;
}

export interface RenderManifest {
  version: 1;
  source: {
    /** The size after EXIF orientation, as the edit log states it. */
    width: number;
    height: number;
    /** sha256 of the original's bytes. */
    hash: string;
    mimeType?: string;
  };
  /** `{ log, index }` as the editor keeps it. Absent in a manifest the native CLI wrote. */
  editLog?: { log: EditLog; index: number };
  /** sha256 of `editLog` in canonical JSON: the text `embedEditLog` stores in a file. */
  editLogHash?: string;
  /** The core plan, when every stage of the render ran in the core. */
  plan?: RenderPlan;
  /** The stages that ran outside the core, when any did: then there is no `plan`. */
  kernels?: string[];
  /** The plugin versions the log was compiled with. */
  plugins: Record<string, number>;
  renderer: RendererIdentity;
  output: {
    /** The encoder options in the core's form: `{ "format": "png", ... }`, never with `embed`. */
    options: Record<string, unknown>;
    /** The file holds the edit log, as `embedEditLog: true` stores it. */
    embedEditLog?: boolean;
    width: number;
    height: number;
    /** sha256 over the rendered pixels, before encoding. Survives any change to the file. */
    pixelHash: string;
    /** sha256 of the encoded bytes as the renderer wrote them. */
    byteHash: string;
  };
  /** One id for this render. See `renderHash()`. */
  renderHash: string;
}

const sha256 = z.string().regex(/^[0-9a-f]{64}$/);

/**
 * The manifest as untrusted input: the shape, the hashes and the numbers. The
 * edit log inside it is only an object here; `verify()` parses it with the
 * registry, and the core checks the plan when it renders.
 */
export const RenderManifestSchema = z.object({
  version: z.literal(1),
  source: z.object({
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    hash: sha256,
    mimeType: z.string().optional(),
  }),
  editLog: z
    .object({
      log: z.record(z.string(), z.unknown()),
      index: z.number().int().nonnegative(),
    })
    .optional(),
  editLogHash: sha256.optional(),
  plan: z.record(z.string(), z.unknown()).optional(),
  kernels: z.array(z.string()).optional(),
  plugins: z.record(z.string(), z.number().int()),
  renderer: z.object({
    kind: z.enum(['wasm', 'native']),
    version: z.string(),
    binarySha256: sha256.nullable(),
  }),
  output: z.object({
    options: z.record(z.string(), z.unknown()),
    embedEditLog: z.boolean().optional(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    pixelHash: sha256,
    byteHash: sha256,
  }),
  renderHash: sha256,
});

/** Parses an untrusted manifest. Throws `INVALID_REQUEST` with the first problem. */
export function parseRenderManifest(input: unknown): RenderManifest {
  const result = RenderManifestSchema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new SealpixelError(
      'INVALID_REQUEST',
      `manifest: ${issue ? `${issue.path.join('.') || '(root)'}: ${issue.message}` : 'invalid'}`,
    );
  }
  return result.data as unknown as RenderManifest;
}

/**
 * The id of a render: a sha256 over the facts the manifest states, in a
 * fixed text form that every runtime builds with string operations alone,
 * so no canonical-JSON rules are needed to agree on it. `verify` does not
 * recompute it; it checks the facts.
 *
 * ```text
 * sealpixel-render/1
 * <source hash>
 * <edit log hash, or the plan hash for a manifest without a log>
 * <plugins as id@version, sorted by id, joined by ','>
 * <renderer kind> <renderer version> <binary sha256 or '-'>
 * <pixel hash>
 * <byte hash>
 * ```
 */
export function renderHash(
  sha256Hex: (bytes: Uint8Array) => string,
  facts: {
    sourceHash: string;
    editsHash: string;
    plugins: Record<string, number>;
    renderer: RendererIdentity;
    pixelHash: string;
    byteHash: string;
  },
): string {
  const plugins = Object.keys(facts.plugins)
    .sort(byCodePoint)
    .map((id) => `${id}@${facts.plugins[id]}`)
    .join(',');
  const renderer = `${facts.renderer.kind} ${facts.renderer.version} ${facts.renderer.binarySha256 ?? '-'}`;
  const text = [
    `sealpixel-render/${MANIFEST_VERSION}`,
    facts.sourceHash,
    facts.editsHash,
    plugins,
    renderer,
    facts.pixelHash,
    facts.byteHash,
  ].join('\n');
  return sha256Hex(new TextEncoder().encode(text));
}

/**
 * Code point order, which is the byte order of UTF-8 and the order a Rust
 * `BTreeMap<String, _>` iterates in. JavaScript's default sort compares
 * UTF-16 code units, which differs for characters outside the basic plane.
 */
function byCodePoint(a: string, b: string): number {
  const x = Array.from(a, (c) => c.codePointAt(0) ?? 0);
  const y = Array.from(b, (c) => c.codePointAt(0) ?? 0);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d;
  }
  return x.length - y.length;
}

/** The hash `editLogHash` and the embedded log share: canonical JSON of `{ log, index }`. */
export function editLogHash(
  sha256Hex: (bytes: Uint8Array) => string,
  log: EditLog,
  index: number,
): string {
  return sha256Hex(new TextEncoder().encode(canonicalJson({ log, index })));
}
