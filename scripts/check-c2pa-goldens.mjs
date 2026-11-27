// The C2PA manifest definition of every golden log, three ways: through
// @sealpixel/c2pa (the wasm core on Node), through the native CLI, and
// against the hashes recorded in fixtures/c2pa-goldens.json. Then every
// definition is signed twice with a test certificate chain made here: with
// c2patool, and with @sealpixel/c2pa-sign through a Node signer; both files
// are validated by c2patool, and the actions are read back.
// Requires `cargo build -p sealpixel-cli --release`, `pnpm build`, c2patool
// and openssl on PATH. `--update` rewrites the fixture.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { manifestDefinition } from '@sealpixel/c2pa';
import { loadC2paSign } from '@sealpixel/c2pa-sign';
import { localSigner } from '@sealpixel/c2pa-sign/local';
import { compileCorePlan, createRegistry } from '@sealpixel/core';
import { createRenderer } from '@sealpixel/render';
import { testPlugins } from '@sealpixel/testing';
import { testCertificateChain } from '@sealpixel/testing/node';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'target', 'release', 'sealpixel');
const fixturePath = join(root, 'fixtures', 'c2pa-goldens.json');
const update = process.argv.includes('--update');
const tmp = mkdtempSync(join(tmpdir(), 'sealpixel-c2pa-'));
const font = join(root, 'fixtures', 'assets', 'Roboto-Regular.ttf');
const checker = join(root, 'fixtures', 'images', 'rgba-checker-32x32.png');
const registry = createRegistry(testPlugins);
const renderer = createRenderer({
  plugins: testPlugins,
  assets: [
    { id: 'font.roboto', bytes: readFileSync(font) },
    { id: 'sticker.checker', bytes: readFileSync(checker) },
  ],
});
let failures = 0;
let count = 0;
const fail = (message) => {
  failures++;
  console.error(message);
};

// What the run needs, said once, before any case.
if (!existsSync(cli)) {
  console.error(`${cli} is missing: cargo build -p sealpixel-cli --release`);
  rmSync(tmp, { recursive: true, force: true });
  process.exit(1);
}
for (const tool of ['c2patool', 'openssl']) {
  try {
    execFileSync(tool, [tool === 'openssl' ? 'version' : '--version'], { stdio: 'pipe' });
  } catch {
    console.error(`${tool} is not on the PATH`);
    rmSync(tmp, { recursive: true, force: true });
    process.exit(1);
  }
}

const goldens = JSON.parse(readFileSync(join(root, 'fixtures', 'goldens.json'), 'utf8'));
const recorded = existsSync(fixturePath)
  ? JSON.parse(readFileSync(fixturePath, 'utf8'))
  : { version: 1, cases: [] };
const recordedById = new Map(recorded.cases.map((c) => [c.id, c]));
const next = [];

const settings = signerSettings();
const c2paSign = await loadC2paSign();
const signer = localSigner({
  privateKey: readFileSync(join(tmp, 'certs', 'key.pem'), 'utf8'),
  certificates:
    readFileSync(join(tmp, 'certs', 'ee.pem'), 'utf8') +
    readFileSync(join(tmp, 'certs', 'ca.pem'), 'utf8'),
  alg: 'es256',
});

try {
  for (const c of goldens.cases) {
    const log = registry.parseEditLog(c.log);
    const { plan } = compileCorePlan(log, registry);
    const { json } = await manifestDefinition({
      log: c.log,
      plugins: testPlugins,
      title: `${c.id}.jpg`,
      softwareAgent: { name: 'sealpixel', version: 'golden' },
    });
    const hash = createHash('sha256').update(json).digest('hex');
    next.push({ id: c.id, hash });
    count++;
    const was = recordedById.get(c.id);
    if (!update && was?.hash !== hash) {
      fail(`${c.id}: definition ${hash} != golden ${was?.hash ?? '(none)'}`);
    }

    // The native CLI writes the same bytes for a plan that runs in the core.
    if (plan) {
      const planPath = join(tmp, 'plan.json');
      writeFileSync(planPath, JSON.stringify(plan));
      const out = join(tmp, `${c.id.replace(/\//g, '_')}.jpg`);
      const def = join(tmp, 'cli.c2pa.json');
      execFileSync(cli, [
        'render',
        join(root, 'fixtures', 'images', c.image),
        planPath,
        out,
        '--asset',
        `font.roboto=${font}`,
        '--asset',
        `sticker.checker=${checker}`,
        '--c2pa',
        def,
      ]);
      const fromCli = JSON.parse(readFileSync(def, 'utf8'));
      const mine = JSON.parse(json);
      // The CLI names its own agent and titles; the actions are the mapping.
      const strip = (d) =>
        JSON.stringify({
          ...d,
          title: undefined,
          assertions: d.assertions.map((a) => ({
            ...a,
            data: { ...a.data, softwareAgents: undefined },
          })),
        });
      count++;
      if (strip(fromCli) !== strip(mine)) {
        fail(
          `${c.id}: the CLI's definition differs from the wasm core's\n${strip(fromCli)}\n${strip(mine)}`,
        );
      }
    }

    // Signed with c2patool and the test chain, validated, actions read back.
    const original = join(root, 'fixtures', 'images', c.image);
    const rendered = await renderer.render({
      original: readFileSync(original),
      editLog: c.log,
      output: { format: 'image/jpeg' },
    });
    const unsigned = join(tmp, 'unsigned.jpg');
    const signed = join(tmp, 'signed.jpg');
    const defPath = join(tmp, 'def.json');
    writeFileSync(unsigned, rendered.bytes);
    writeFileSync(defPath, json);
    const expected = JSON.parse(json).assertions[0].data.actions.map((a) => a.action);
    count++;
    try {
      execFileSync(
        'c2patool',
        [
          unsigned,
          '--manifest',
          defPath,
          '--parent',
          original,
          '--output',
          signed,
          '--force',
          '--settings',
          settings,
        ],
        { stdio: 'pipe' },
      );
      const { state, codes, actions } = validateSigned(signed);
      if (state !== 'Valid' || codes.length > 0) {
        fail(`${c.id}: c2patool validation ${state}, failures ${JSON.stringify(codes)}`);
      } else if (JSON.stringify(actions) !== JSON.stringify(expected)) {
        fail(
          `${c.id}: actions read back ${JSON.stringify(actions)} != ${JSON.stringify(expected)}`,
        );
      }
    } catch (error) {
      fail(`${c.id}: c2patool failed: ${error.stdout ?? ''}${error.stderr ?? ''}${error.message}`);
    }

    // The same definition signed by @sealpixel/c2pa-sign, validated by the
    // independent tool.
    count++;
    try {
      const { bytes } = await c2paSign.sign({
        image: rendered.bytes,
        format: 'image/jpeg',
        definition: json,
        parent: { bytes: readFileSync(original), title: c.image },
        signer,
      });
      const ours = join(tmp, 'ours-signed.jpg');
      writeFileSync(ours, bytes);
      const { state, codes, actions } = validateSigned(ours);
      if (state !== 'Valid' || codes.length > 0) {
        fail(
          `${c.id}: c2patool on the package's file: ${state}, failures ${JSON.stringify(codes)}`,
        );
      } else if (JSON.stringify(actions) !== JSON.stringify(expected)) {
        fail(
          `${c.id}: actions read back from the package's file ${JSON.stringify(actions)} != ${JSON.stringify(expected)}`,
        );
      }
    } catch (error) {
      fail(
        `${c.id}: @sealpixel/c2pa-sign failed: ${error.stdout ?? ''}${error.stderr ?? ''}${error.message}`,
      );
    }
  }

  if (update) {
    writeFileSync(fixturePath, `${JSON.stringify({ version: 1, cases: next }, null, 2)}\n`);
    console.log(`c2pa goldens: wrote ${next.length} case(s)`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
if (failures > 0) {
  console.error(`c2pa goldens: ${failures} of ${count} check(s) failed`);
  process.exit(1);
}
console.log(`c2pa goldens: ${count} check(s) pass`);

/**
 * c2patool's report of a signed file: the validation state, the failure codes
 * other than the untrusted test chain, and the actions of the active manifest
 * without the `c2pa.opened` the Builder adds for the parent in front.
 */
function validateSigned(path) {
  const report = JSON.parse(
    execFileSync('c2patool', [path, '--settings', settings], { encoding: 'utf8', stdio: 'pipe' }),
  );
  const active = report.manifests[report.active_manifest];
  const codes = (report.validation_results?.activeManifest?.failure ?? [])
    .map((f) => f.code)
    .filter((code) => code !== 'signingCredential.untrusted');
  const actions = active.assertions
    .find((a) => a.label.startsWith('c2pa.actions'))
    ?.data.actions.map((a) => a.action)
    .filter((a, i) => !(i === 0 && a === 'c2pa.opened'));
  return { state: report.validation_state, codes, actions };
}

/** A c2patool settings file over a chain made on the spot; nothing of it is committed. */
function signerSettings() {
  const dir = join(tmp, 'certs');
  mkdirSync(dir, { recursive: true });
  const chain = testCertificateChain(dir);
  const path = join(dir, 'settings.toml');
  writeFileSync(
    path,
    `[signer.local]\nalg = "es256"\nsign_cert = """${chain.certificates}"""\nprivate_key = """${chain.privateKeyPkcs8}"""\n`,
  );
  return path;
}
