// Tests for scripts/check-export.mjs. gitleaks is replaced by a stub that
// exits with the code in FAKE_GITLEAKS_EXIT, so the tests need no gitleaks
// binary and test the script's own rules and failure cases.
//
//   node --test scripts/check-export.test.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), 'check-export.mjs');
const work = mkdtempSync(join(tmpdir(), 'check-export-test-'));
after(() => rmSync(work, { recursive: true, force: true }));

const gitleaks = join(work, 'gitleaks');
// biome-ignore lint/suspicious/noTemplateCurlyInString: a shell variable, not a template
writeFileSync(gitleaks, '#!/bin/sh\nexit "${FAKE_GITLEAKS_EXIT:-0}"\n');
chmodSync(gitleaks, 0o755);

const terms = join(work, 'terms.txt');
writeFileSync(terms, '# test terms\nacme-news\n');

let counter = 0;
function tree(files) {
  const dir = join(work, `tree-${counter++}`);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

function run(args, { gitleaksExit = 0, cwd = work, env = {} } = {}) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GITLEAKS: gitleaks, FAKE_GITLEAKS_EXIT: String(gitleaksExit), ...env },
  });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

function exportDirs() {
  return readdirSync(tmpdir()).filter((name) => name.startsWith('sealpixel-export-'));
}

test('a clean tree passes', () => {
  const dir = tree({
    'a.md': 'Mail hello@9feet.io, a@example.com, git@github.com, icon@2x.png.\n',
  });
  const { status, out } = run(['--dir', dir, '--terms', terms]);
  assert.equal(status, 0, out);
  assert.match(out, /no findings/);
});

test('built-in rules, private terms and e-mail addresses are findings', () => {
  // The fixtures are joined at run time. As literals, they would be findings
  // when the check scans this repository.
  const dir = tree({
    'a.ts': [
      `const key = '${['pdl', 'live', 'apikey', '01abc'].join('_')}';`,
      `const price = '${['pri', '01hv8x3k9m2n4p6q8r0s2t4v6w'].join('_')}';`,
      `const arn = '${['arn:aws:iam:', '123456789012:role/x'].join(':')}';`,
      `// ${['jane.doe', 'acme.de'].join('@')}`,
      '// a note for Acme-News',
      'const add_abcdefghijklmnopqrstuvwxyz = 1; // snake_case, not a Paddle id',
    ].join('\n'),
  });
  const { status, out } = run(['--dir', dir, '--terms', terms]);
  assert.equal(status, 1, out);
  for (const rule of [
    'a.ts:1: paddle-api-key',
    'a.ts:2: paddle-entity-id',
    'a.ts:3: aws-account-id',
    'a.ts:4: email-address',
    'a.ts:5: private-term-1',
  ]) {
    assert.ok(out.includes(rule), `missing ${rule} in:\n${out}`);
  }
  assert.ok(!out.includes('a.ts:6:'), out);
  assert.ok(!out.includes('acme-news'), 'the log must not repeat a private term');
});

test('a term in a file or folder name is a finding', () => {
  const dir = tree({ 'docs/acme-news/notes.md': 'nothing here\n' });
  const { status, out } = run(['--dir', dir, '--terms', terms]);
  assert.equal(status, 1, out);
  assert.match(out, /notes\.md:0: private-term-1/);
});

test('a term in the metadata of a binary file is a finding', () => {
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
    Buffer.from('tEXtArtist\0Acme-News photo desk'),
  ]);
  const dir = tree({ 'photo.png': png });
  const { status, out } = run(['--dir', dir, '--terms', terms]);
  assert.equal(status, 1, out);
  assert.match(out, /photo\.png:\d+: private-term-1/);
});

test('a term in a UTF-16 file is a finding', () => {
  const text = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('ACME-NEWS\n', 'utf16le')]);
  const dir = tree({ 'notes.txt': text });
  const { status, out } = run(['--dir', dir, '--terms', terms]);
  assert.equal(status, 1, out);
  assert.match(out, /notes\.txt:1: private-term-1/);
});

test('a gitleaks finding (exit 3) is a finding, a gitleaks error (exit 1) stops the check', () => {
  const dir = tree({ 'a.md': 'clean\n' });
  const found = run(['--dir', dir, '--terms', terms], { gitleaksExit: 3 });
  assert.equal(found.status, 1, found.out);
  const error = run(['--dir', dir, '--terms', terms], { gitleaksExit: 1 });
  assert.equal(error.status, 2, error.out);
});

for (const name of ['.gitleaksignore', '.gitleaks.toml', 'sub/.gitleaksignore']) {
  test(`a tree with ${name} is refused`, () => {
    const dir = tree({ 'a.md': 'clean\n', [name]: 'x\n' });
    const { status, out } = run(['--dir', dir, '--terms', terms]);
    assert.equal(status, 2, out);
    assert.match(out, /would change the gitleaks rules/);
  });
}

test('wrong arguments, missing terms and a missing gitleaks stop with exit 2', () => {
  const dir = tree({ 'a.md': 'clean\n' });
  for (const [args, env] of [
    [[], {}],
    [['--ref', 'HEAD', '--dir', dir, '--terms', terms], {}],
    [['--ref', '--index-output=/tmp/x', '--terms', terms], {}],
    [['--ref=--index-output=/tmp/x', '--terms', terms], {}],
    [['--unknown', '--terms', terms], {}],
    [['--dir', dir], { EXPORT_FORBIDDEN_TERMS: '' }],
    [['--dir', dir, '--terms', join(work, 'missing.txt')], {}],
    [['--dir', dir, '--terms', terms], { GITLEAKS: join(work, 'no-such-gitleaks') }],
  ]) {
    const { status, out } = run(args, { env });
    assert.equal(status, 2, `${args.join(' ')}\n${out}`);
    assert.doesNotMatch(out, /ReferenceError|\n\s+at /, out);
  }
});

function repo(files) {
  const dir = tree(files);
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
      cwd: dir,
      stdio: 'ignore',
    });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'x');
  return { dir, git };
}

test('--ref checks every file of the tree, export-ignore included, and cleans up', () => {
  const before = exportDirs().length;
  const { dir } = repo({
    '.gitattributes': 'notes/ export-ignore\n',
    'notes/x.md': 'for acme-news\n',
    'a.md': 'clean\n',
  });
  const { status, out } = run(['--ref', 'HEAD', '--terms', terms], { cwd: dir });
  assert.equal(status, 1, out);
  assert.match(out, /notes\/x\.md:1: private-term-1/);
  assert.equal(exportDirs().length, before);
});

test('--ref refuses a tree with a submodule and cleans up', () => {
  const before = exportDirs().length;
  const { dir, git } = repo({ 'a.md': 'clean\n' });
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
  git('update-index', '--add', '--cacheinfo', `160000,${head},vendor/lib`);
  git('commit', '-q', '-m', 'submodule');
  const { status, out } = run(['--ref', 'HEAD', '--terms', terms], { cwd: dir });
  assert.equal(status, 2, out);
  assert.match(out, /submodule \(vendor\/lib\)/);
  assert.equal(exportDirs().length, before);
});
