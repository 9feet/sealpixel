import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { manifestDefinition } from '@sealpixel/c2pa';
import type { EditLog } from '@sealpixel/core';
import { defaultPlugins } from '@sealpixel/plugins';
import { createRenderer } from '@sealpixel/render';
import { testCertificateChain } from '@sealpixel/testing/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadC2paSign, pemToDer } from '../src/index.node.js';
import { localSigner } from '../src/local.js';

const fixtures = join(import.meta.dirname, '..', '..', '..', 'fixtures');
const goldens = JSON.parse(readFileSync(join(fixtures, 'goldens.json'), 'utf8')) as {
  cases: { id: string; image: string; log: EditLog }[];
};
const golden = (id: string) => {
  const c = goldens.cases.find((x) => x.id === id);
  if (!c) throw new Error(`no golden ${id}`);
  return c;
};

const dir = mkdtempSync(join(tmpdir(), 'sealpixel-sign-'));
let chain: { certificates: string; privateKey: string };
beforeAll(() => {
  chain = testCertificateChain(dir);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const c2pa = await loadC2paSign();
const renderer = createRenderer({ plugins: defaultPlugins });

async function rendered(id: string) {
  const c = golden(id);
  const original = readFileSync(join(fixtures, 'images', c.image));
  const result = await renderer.render({
    original,
    editLog: c.log,
    output: { format: 'image/jpeg' },
  });
  const { definition } = await manifestDefinition({
    log: c.log,
    plugins: defaultPlugins,
    title: 'test.jpg',
  });
  return { c, original, result, definition };
}

const actionsOf = (report: ReturnType<typeof c2pa.read>) => {
  const active = report?.active_manifest ? report.manifests[report.active_manifest] : undefined;
  const assertions = (active?.['assertions'] ?? []) as {
    label: string;
    data: { actions: { action: string }[] };
  }[];
  return (
    assertions.find((a) => a.label.startsWith('c2pa.actions'))?.data.actions.map((a) => a.action) ??
    []
  );
};

describe('sign', () => {
  it('signs a render through a signer the module never gets the key of', async () => {
    const { c, original, result, definition } = await rendered('ops/redact-then-crop-and-filter');
    let calls = 0;
    const seen: Uint8Array[] = [];
    const inner = localSigner({
      privateKey: chain.privateKey,
      certificates: chain.certificates,
      alg: 'es256',
    });
    const signer = {
      ...inner,
      sign: (bytes: Uint8Array) => {
        calls++;
        seen.push(bytes);
        return inner.sign(bytes);
      },
    };
    const { bytes } = await c2pa.sign({
      image: result.bytes,
      format: 'image/jpeg',
      definition,
      parent: { bytes: original, format: 'image/png', title: c.image },
      signer,
    });
    expect(calls).toBe(1);
    expect(seen[0]?.length).toBeGreaterThan(0);
    expect(bytes.length).toBeGreaterThan(result.bytes.length);
    const report = c2pa.read(bytes, 'image/jpeg');
    if (!report) throw new Error('no manifest in the signed file');
    expect(report.validation_state).toBe('Valid');
    const actions = actionsOf(report);
    expect(actions[0]).toBe('c2pa.opened');
    expect(actions).toContain('c2pa.edited');
    expect(actions).toContain('c2pa.cropped');
    const failures = (
      (report.validation_results as { activeManifest?: { failure?: { code: string }[] } })
        .activeManifest?.failure ?? []
    ).map((f) => f.code);
    expect(failures).toEqual(['signingCredential.untrusted']);
  });

  it('takes the definition as text and the chain as DER, and skips the post-sign check on request', async () => {
    const { original, result, definition } = await rendered('ops/full-pipeline');
    const signer = localSigner({
      privateKey: chain.privateKey,
      certificates: chain.certificates,
      alg: 'es256',
    });
    const { bytes } = await c2pa.sign({
      image: result.bytes,
      format: 'image/jpeg',
      definition: JSON.stringify(definition),
      parent: { bytes: original },
      signer: { ...signer, certificates: pemToDer(chain.certificates) },
      verifyAfterSign: false,
    });
    expect(c2pa.read(bytes, 'image/jpeg')?.validation_state).toBe('Valid');
  });

  it('reports the signer, the chain and the definition it cannot use', async () => {
    const { original, result, definition } = await rendered('ops/full-pipeline');
    const good = localSigner({
      privateKey: chain.privateKey,
      certificates: chain.certificates,
      alg: 'es256',
    });
    const parent = { bytes: original };
    await expect(
      c2pa.sign({
        image: result.bytes,
        parent,
        format: 'image/jpeg',
        definition,
        signer: {
          ...good,
          sign: () => {
            throw new Error('no key today');
          },
        },
      }),
    ).rejects.toThrow(/no key today/);
    await expect(
      c2pa.sign({
        image: result.bytes,
        parent,
        format: 'image/jpeg',
        definition,
        signer: { ...good, certificates: [] },
      }),
    ).rejects.toMatchObject({ name: 'INVALID_REQUEST' });
    await expect(
      c2pa.sign({
        image: result.bytes,
        parent,
        format: 'image/jpeg',
        definition: '{"assertions": 3}',
        signer: good,
      }),
    ).rejects.toMatchObject({ name: 'INVALID_REQUEST' });
    await expect(
      c2pa.sign({
        image: result.bytes,
        format: 'image/jpeg',
        definition,
        parent: { bytes: new Uint8Array(0), format: 'image/png' },
        signer: good,
      }),
    ).rejects.toMatchObject({ name: 'INVALID_REQUEST' });
    expect(c2pa.c2paVersion()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('reads a file without a manifest as undefined, and a broken one as an error', () => {
    expect(
      c2pa.read(readFileSync(join(fixtures, 'images', 'landscape-120x80.png')), 'image/png'),
    ).toBeUndefined();
    expect(() => c2pa.read(new Uint8Array([1, 2, 3]), 'image/png')).toThrow();
  });

  it('refuses a file that only points at a remote manifest, naming the URL', () => {
    // An XMP packet with dcterms:provenance in an APP1 segment right after SOI.
    const url = 'https://example.com/manifests/1.c2pa';
    const xmp =
      '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/">' +
      '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" ' +
      `xmlns:dcterms="http://purl.org/dc/terms/" dcterms:provenance="${url}"/></rdf:RDF></x:xmpmeta>` +
      '<?xpacket end="w"?>';
    const payload = new TextEncoder().encode(`http://ns.adobe.com/xap/1.0/\0${xmp}`);
    const jpeg = readFileSync(join(fixtures, 'images', 'landscape-120x80.jpg'));
    const length = payload.length + 2;
    const file = new Uint8Array([
      ...jpeg.subarray(0, 2),
      0xff,
      0xe1,
      length >> 8,
      length & 0xff,
      ...payload,
      ...jpeg.subarray(2),
    ]);
    expect(() => c2pa.read(file, 'image/jpeg')).toThrow(
      expect.objectContaining({ name: 'REMOTE_MANIFEST', message: expect.stringContaining(url) }),
    );
  });

  // Needs the network: `SEALPIXEL_TSA=http://timestamp.digicert.com pnpm test`.
  const tsa = process.env['SEALPIXEL_TSA'] ?? '';
  it.runIf(tsa !== '')(
    'timestamps the signature through the authority in SEALPIXEL_TSA',
    async () => {
      const { original, result, definition } = await rendered('ops/full-pipeline');
      const { bytes } = await c2pa.sign({
        image: result.bytes,
        format: 'image/jpeg',
        definition,
        parent: { bytes: original },
        signer: localSigner({
          privateKey: chain.privateKey,
          certificates: chain.certificates,
          alg: 'es256',
          timestampAuthority: tsa,
        }),
      });
      const report = c2pa.read(bytes, 'image/jpeg');
      if (!report) throw new Error('no manifest in the signed file');
      expect(report.validation_state).toBe('Valid');
      const info = report.manifests[report.active_manifest ?? '']?.['signature_info'] as
        | { time?: string }
        | undefined;
      expect(info?.time).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    },
  );
});
