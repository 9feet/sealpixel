import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A test CA and an ES256 signing certificate under it, made with openssl in
 * `dir`: c2pa-rs refuses a self-signed signing certificate, and the signing
 * certificate needs `digitalSignature` and an extended key usage. For tests
 * only; nothing of it is committed.
 *
 * The signing certificate is valid for `days` days, one by default, and the CA
 * for one day more. c2pa-rs refuses to sign with a certificate that is not
 * valid at the time of signing, so a chain that a deployed endpoint keeps
 * needs more than the default.
 */
export function testCertificateChain(
  dir: string,
  options: { days?: number } = {},
): {
  /** The chain as PEM, end-entity first. */
  certificates: string;
  /** The signing key as PEM (SEC1). */
  privateKey: string;
  /** The signing key as PKCS#8 PEM, as c2patool's settings want it. */
  privateKeyPkcs8: string;
} {
  const days = options.days ?? 1;
  if (!Number.isInteger(days) || days < 1) {
    throw new RangeError(`days must be a positive integer, got ${days}`);
  }
  const ssl = (args: string[]) => execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' });
  writeFileSync(
    join(dir, 'ca.cnf'),
    '[req]\ndistinguished_name = dn\nx509_extensions = ext\nprompt = no\n[dn]\nCN = Sealpixel test CA\n[ext]\nbasicConstraints = critical, CA:TRUE\nkeyUsage = critical, keyCertSign, cRLSign\nsubjectKeyIdentifier = hash\n',
  );
  writeFileSync(
    join(dir, 'ee.cnf'),
    '[req]\ndistinguished_name = dn\nprompt = no\n[dn]\nCN = Sealpixel test signer\nO = test, not trusted\n[ext]\nbasicConstraints = CA:FALSE\nkeyUsage = critical, digitalSignature\nextendedKeyUsage = emailProtection\nsubjectKeyIdentifier = hash\nauthorityKeyIdentifier = keyid:always\n',
  );
  ssl(['ecparam', '-genkey', '-name', 'prime256v1', '-noout', '-out', 'ca-key.pem']);
  ssl([
    'req',
    '-new',
    '-x509',
    '-key',
    'ca-key.pem',
    '-days',
    String(days + 1),
    '-config',
    'ca.cnf',
    '-out',
    'ca.pem',
  ]);
  ssl(['ecparam', '-genkey', '-name', 'prime256v1', '-noout', '-out', 'key.pem']);
  ssl(['req', '-new', '-key', 'key.pem', '-config', 'ee.cnf', '-out', 'ee.csr']);
  ssl([
    'x509',
    '-req',
    '-in',
    'ee.csr',
    '-CA',
    'ca.pem',
    '-CAkey',
    'ca-key.pem',
    '-CAcreateserial',
    '-days',
    String(days),
    '-extfile',
    'ee.cnf',
    '-extensions',
    'ext',
    '-out',
    'ee.pem',
  ]);
  ssl(['pkcs8', '-topk8', '-nocrypt', '-in', 'key.pem', '-out', 'key8.pem']);
  const read = (name: string) => readFileSync(join(dir, name), 'utf8');
  return {
    certificates: read('ee.pem') + read('ca.pem'),
    privateKey: read('key.pem'),
    privateKeyPkcs8: read('key8.pem'),
  };
}
