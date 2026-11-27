// Makes the test certificate the demo endpoint signs with: a CA and an ES256
// signing certificate under it, with openssl, into a directory git ignores.
// Prints the two `sst secret set` commands that put them into the stage.
// Needs `pnpm build` (the helper is in @sealpixel/testing) and openssl.
//
// The signing certificate is valid for 365 days. c2pa-rs refuses to sign with
// a certificate that is not valid at the time of signing, so the endpoint
// signs nothing after that day. Make a new chain and deploy before then.
import { X509Certificate } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { testCertificateChain } from '@sealpixel/testing/node';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '.c2pa');
mkdirSync(dir, { recursive: true });
const DAYS = 365;
const chain = testCertificateChain(dir, { days: DAYS });
writeFileSync(join(dir, 'chain.pem'), chain.certificates);
const validTo = new X509Certificate(chain.certificates).validToDate.toISOString();
console.log(`A test CA and a signing certificate are in ${dir}.
The signing certificate is valid for ${DAYS} days, until ${validTo}.
Set them as the secrets of the stage, then deploy:

  cd apps/demo/infra
  pnpm exec sst secret set C2paSigningKey --stage demo < .c2pa/key.pem
  pnpm exec sst secret set C2paCertificates --stage demo < .c2pa/chain.pem
  pnpm run deploy

A validator reports this signer as unknown: the chain is on no trust list.`);
