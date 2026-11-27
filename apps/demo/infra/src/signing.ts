/**
 * C2PA signing for the demo: the manifest definition of the edit log, from
 * `@sealpixel/c2pa`, signed into the rendered file by `@sealpixel/c2pa-sign`
 * with a test certificate the endpoint holds. The original is the parent, so
 * the manifest's `c2pa.opened` names the file every action was applied to.
 *
 * This is demo code. The certificate is a test chain made by
 * `scripts/make-c2pa-test-chain.mjs` and set as two SST secrets; a validator
 * reports its signer as unknown, which is the validator's trust policy and
 * not a defect of the file. A product signs with its own key, in its own
 * pipeline, with `@sealpixel/c2pa-sign` where the key is.
 */
import { X509Certificate } from 'node:crypto';
import { manifestDefinition } from '@sealpixel/c2pa';
import { type C2paSign, loadC2paSign, type Signer } from '@sealpixel/c2pa-sign';
import { localSigner } from '@sealpixel/c2pa-sign/local';
import signPackage from '@sealpixel/c2pa-sign/package.json' with { type: 'json' };
import type { AnyPlugin } from '@sealpixel/core';
import type { SealpixelWasm } from '@sealpixel/wasm';

export interface DemoSigningOptions {
  /** The signing key as PEM. */
  privateKey: string;
  /** The certificate chain as PEM, end-entity first. */
  certificates: string;
  /** The plugins the renderer has: the definition names what they did. */
  plugins: readonly AnyPlugin[];
  /** The core that builds the definition. The handler loads it once. */
  wasm?: SealpixelWasm;
  /** Where `sealpixel_c2pa_sign_bg.wasm` is. Omit it when node_modules resolves the package. */
  module?: string;
  /** An RFC 3161 authority for a trusted signing time. Off by default. */
  timestampAuthority?: string;
}

export interface SignRequest {
  /** The rendered file and its format. */
  image: Uint8Array;
  format: string;
  /** The edit log and the index the file was rendered from. */
  log: unknown;
  upTo?: number;
  /** The original, as the `parentOf` ingredient. The package reads its format from the bytes. */
  parent: { bytes: Uint8Array; title: string };
  /** The title of the signed file. */
  title: string;
}

export interface DemoSigning {
  sign(request: SignRequest): Promise<Uint8Array>;
  /** The module's reading side, for tests and checks. */
  c2pa: C2paSign;
}

/**
 * The claim generator is the product that signs, which here is this demo.
 * The definition carries no `claim_generator_info` on purpose, because that
 * is the host's name; without it a viewer falls back to the certificate's
 * subject, "Sealpixel test signer", as the app that made the file.
 */
export const CLAIM_GENERATOR = { name: 'Sealpixel demo', version: signPackage.version };

/**
 * c2pa-rs writes a version 2 claim by default. The public Content Credentials
 * Verify site shows the claim generator only for a version 1 claim; for a
 * version 2 claim it falls back to the subject of the certificate. A version 1
 * claim validates the same and carries the same actions, so the demo writes
 * one, as a product that cares about that viewer would.
 */
export const CLAIM_VERSION = 1;

/**
 * The last moment the signing certificate is valid: the first certificate of
 * the chain, which is the end-entity. c2pa-rs refuses to sign after it, so
 * the handler logs it at init.
 */
export function signingCertificateValidTo(certificates: string): Date {
  return new X509Certificate(certificates).validToDate;
}

/** Loads the signing module once and returns a signer bound to the key. */
export async function createDemoSigning(options: DemoSigningOptions): Promise<DemoSigning> {
  const c2pa = await loadC2paSign(options.module === undefined ? {} : { module: options.module });
  const signer: Signer = localSigner({
    privateKey: options.privateKey,
    certificates: options.certificates,
    alg: 'es256',
    ...(options.timestampAuthority === undefined
      ? {}
      : { timestampAuthority: options.timestampAuthority }),
  });
  return {
    c2pa,
    async sign(request) {
      const { definition } = await manifestDefinition({
        log: request.log,
        ...(request.upTo === undefined ? {} : { index: request.upTo }),
        plugins: options.plugins,
        title: request.title,
        ...(options.wasm === undefined ? {} : { wasm: options.wasm }),
      });
      const { bytes } = await c2pa.sign({
        image: request.image,
        format: request.format,
        definition: {
          ...definition,
          claim_generator_info: [CLAIM_GENERATOR],
          claim_version: CLAIM_VERSION,
        },
        parent: request.parent,
        signer,
      });
      return bytes;
    },
  };
}
