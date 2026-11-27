/** A signing algorithm c2pa-rs supports. The key and the certificates must match it. */
export type SigningAlg = 'es256' | 'es384' | 'es512' | 'ps256' | 'ps384' | 'ps512' | 'ed25519';

/**
 * The host's signer. The key stays with the host: `sign` receives the bytes
 * to sign and returns the raw signature, which may come from a KMS, a
 * subprocess or a file key. For ES256 that is the fixed-width `r || s`, not
 * DER; Node gives it with `dsaEncoding: 'ieee-p1363'`.
 */
export interface Signer {
  alg: SigningAlg;
  /** The certificate chain, end-entity first: PEM text, or DER as bytes. c2pa-rs refuses a self-signed signing certificate, so a CA and a certificate under it is the minimum. */
  certificates: string | readonly Uint8Array[];
  sign(bytes: Uint8Array): Promise<Uint8Array> | Uint8Array;
  /** An RFC 3161 timestamp authority, such as `http://timestamp.digicert.com`. Reached with `fetch`. */
  timestampAuthority?: string;
  /** Bytes reserved for the signature. The default fits every algorithm, with a timestamp. */
  reserveSize?: number;
}

export interface SignInput {
  /** The rendered file, as `render()` returned it. */
  image: Uint8Array;
  /** The file's format: `image/jpeg`, `image/png` or `image/webp`. */
  format: string;
  /** The manifest definition from `@sealpixel/c2pa`, as an object or as its JSON text. */
  definition: Record<string, unknown> | string;
  /**
   * The original the log was rendered from, attached as the `parentOf`
   * ingredient; c2pa-rs adds `c2pa.opened` for it. Required: a manifest
   * without it would name the rendered file as its own original. The format
   * is sniffed from the bytes when absent.
   */
  parent: { bytes: Uint8Array; format?: string; title?: string };
  signer: Signer;
  /** Validate the manifest after signing, as c2pa-rs does by default. Off where the host validates anyway: it costs a pass over the file. */
  verifyAfterSign?: boolean;
}

export interface SignResult {
  /** The signed file, backed by a plain `ArrayBuffer`. */
  bytes: Uint8Array<ArrayBuffer>;
}

/** The report of a manifest store, as c2pa-rs's `Reader` writes it: the manifests, the active one, the validation state and results. */
export interface ManifestReport {
  active_manifest?: string;
  manifests: Record<string, Record<string, unknown>>;
  validation_state?: 'Valid' | 'Invalid' | 'Trusted';
  validation_results?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface C2paSign {
  /** Signs the definition into the file. */
  sign(input: SignInput): Promise<SignResult>;
  /**
   * Reads a file's manifest store, for the host's own checks. `undefined` for
   * a file that carries none. A file that only points at a remote manifest
   * throws `REMOTE_MANIFEST` with the URL: the module reads nothing over the
   * network. A broken store throws `C2PA`.
   */
  read(image: Uint8Array, format: string): ManifestReport | undefined;
  /** The c2pa-rs version compiled into the module. */
  c2paVersion(): string;
}

/** Input accepted by the loaders when the caller supplies the binary itself. */
export type WasmSource = WebAssembly.Module | BufferSource | URL | Response | string;

export interface LoadOptions {
  /** Pre-fetched binary, compiled module, URL or path. When omitted, the loader locates `sealpixel_c2pa_sign_bg.wasm` next to the glue. */
  module?: WasmSource;
}
