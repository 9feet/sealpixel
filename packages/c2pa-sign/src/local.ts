import {
  constants,
  createPrivateKey,
  createSign,
  type KeyObject,
  sign as signOnce,
} from 'node:crypto';
import type { Signer, SigningAlg } from './types.js';

/**
 * A signer over a private key this process holds, through `node:crypto`. For
 * development and tests: in production the key belongs in a KMS or an HSM,
 * and the signer calls it. Deno and Bun provide `node:crypto` too.
 */
export function localSigner(options: {
  /** The private key as PEM (PKCS#8 or SEC1) or a `KeyObject`. */
  privateKey: string | KeyObject;
  /** The certificate chain as PEM, end-entity first. */
  certificates: string;
  alg: SigningAlg;
  timestampAuthority?: string;
}): Signer {
  const key =
    typeof options.privateKey === 'string'
      ? createPrivateKey(options.privateKey)
      : options.privateKey;
  const digest = {
    es256: 'sha256',
    es384: 'sha384',
    es512: 'sha512',
    ps256: 'sha256',
    ps384: 'sha384',
    ps512: 'sha512',
  }[options.alg as Exclude<SigningAlg, 'ed25519'>];
  return {
    alg: options.alg,
    certificates: options.certificates,
    ...(options.timestampAuthority === undefined
      ? {}
      : { timestampAuthority: options.timestampAuthority }),
    sign(bytes) {
      if (options.alg === 'ed25519') return new Uint8Array(signOnce(null, bytes, key));
      const s = createSign(digest ?? 'sha256');
      s.update(bytes);
      // COSE wants the fixed-width r || s for ECDSA and PSS padding for RSA.
      return new Uint8Array(
        options.alg.startsWith('es')
          ? s.sign({ key, dsaEncoding: 'ieee-p1363' })
          : s.sign({
              key,
              padding: constants.RSA_PKCS1_PSS_PADDING,
              saltLength: constants.RSA_PSS_SALTLEN_DIGEST,
            }),
      );
    },
  };
}
