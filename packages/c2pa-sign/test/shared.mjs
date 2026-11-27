// Runtime smoke shared by the Deno and Bun tests: sign a fixture through the
// built package with the local signer over `node:crypto`, read the file back
// and return what the test asserts. The chain is made on the spot with
// openssl; nothing of it is committed.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { manifestDefinition } from '@sealpixel/c2pa';
import { defaultPlugins } from '@sealpixel/plugins';
import { testCertificateChain } from '@sealpixel/testing/node';
import { loadC2paSign } from '../dist/index.node.js';
import { localSigner } from '../dist/local.js';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'fixtures');

export async function smoke() {
  const goldens = JSON.parse(readFileSync(join(fixtures, 'goldens.json'), 'utf8'));
  const c = goldens.cases.find((x) => x.id === 'ops/redact-then-crop-and-filter');
  const { definition } = await manifestDefinition({
    log: c.log,
    plugins: defaultPlugins,
    title: 'smoke.jpg',
  });
  const dir = mkdtempSync(join(tmpdir(), 'sealpixel-sign-smoke-'));
  try {
    const chain = testCertificateChain(dir);
    const c2pa = await loadC2paSign();
    const { bytes } = await c2pa.sign({
      image: readFileSync(join(fixtures, 'images', 'landscape-120x80.jpg')),
      format: 'image/jpeg',
      definition,
      parent: { bytes: readFileSync(join(fixtures, 'images', c.image)) },
      signer: localSigner({
        privateKey: chain.privateKey,
        certificates: chain.certificates,
        alg: 'es256',
      }),
    });
    const report = c2pa.read(bytes, 'image/jpeg');
    const active = report?.manifests[report.active_manifest];
    const actions =
      active?.assertions
        .find((a) => a.label.startsWith('c2pa.actions'))
        ?.data.actions.map((a) => a.action) ?? [];
    const failures = (report?.validation_results?.activeManifest?.failure ?? []).map((f) => f.code);
    return { state: report?.validation_state, actions, failures, version: c2pa.c2paVersion() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
