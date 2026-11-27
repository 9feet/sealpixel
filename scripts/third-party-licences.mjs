// Writes THIRD_PARTY_LICENSES.txt for the packages that ship a WebAssembly
// binary. Each binary contains compiled Rust crates, and their licences (MIT,
// BSD, Zlib, Unicode-3.0, IJG and others) require the copyright notice and the
// licence text to travel with the binary.
//
// cargo-about resolves the crates that the wasm32 build compiles in, and their
// licence texts with the copyright lines. `about.toml` holds the list of
// accepted licences: a crate under another licence stops this script. The
// crates of this repository are the licensed work itself, so the list leaves
// them out.
//
//   node scripts/third-party-licences.mjs           writes the files
//   node scripts/third-party-licences.mjs --check   checks the licences only
//
// The files are generated, not committed. scripts/publish.mjs runs this
// script before every publish, so the files always match Cargo.lock.
// Needs cargo-about 0.9 (`cargo install cargo-about --locked --features cli`).
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');

/** The binaries: the crate that wasm-pack builds, and the package that ships it. */
const targets = [
  { crate: 'crates/sealpixel-wasm', pkg: 'packages/wasm' },
  { crate: 'crates/sealpixel-c2pa-sign', pkg: 'packages/c2pa-sign' },
];

/** Code-point order, so the output does not depend on the machine's locale. */
const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** The sentence the IJG licence requires in the documentation of a binary. */
const ijgSentence = 'This software is based in part on the work of the Independent JPEG Group.';

// The Rust standard library is compiled into every binary too, but it is not
// in the Cargo graph that cargo-about reads. Its parts in a wasm32 build:
// core, alloc, std, compiler_builtins and the dlmalloc allocator. All are
// MIT OR Apache-2.0. This file uses them under MIT.
const toolchain = readFileSync(join(root, 'rust-toolchain.toml'), 'utf8').match(
  /channel\s*=\s*"([^"]+)"/,
)?.[1];
const standardLibrary = {
  id: 'MIT',
  crates: [`Rust standard library ${toolchain} (core, alloc, std, compiler_builtins, dlmalloc)`],
  text: `Copyright (c) The Rust Project Contributors

Permission is hereby granted, free of charge, to any
person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the
Software without restriction, including without
limitation the rights to use, copy, modify, merge,
publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software
is furnished to do so, subject to the following
conditions:

The above copyright notice and this permission notice
shall be included in all copies or substantial portions
of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF
ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED
TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT
SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR
IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
DEALINGS IN THE SOFTWARE.`,
};

// cargo-about would otherwise ask an online service (ClearlyDefined) about
// licences. --offline keeps the result a function of Cargo.lock alone, so the
// sources are fetched first.
function fetchSources() {
  const result = spawnSync('cargo', ['fetch', '--locked'], { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) {
    console.error('third-party-licences: cargo fetch failed');
    process.exit(1);
  }
}

function resolve(crate) {
  const result = spawnSync(
    'cargo',
    [
      'about',
      'generate',
      '--offline',
      // Without --fail, a crate whose licence cargo-about cannot read is only a
      // warning, and the list would leave its notice out.
      '--fail',
      '--format',
      'json',
      '-m',
      join(root, crate, 'Cargo.toml'),
    ],
    { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 },
  );
  if (result.error) {
    console.error(`third-party-licences: cannot run cargo about (${result.error.message})`);
    process.exit(2);
  }
  if (result.status !== 0) {
    process.stderr.write(result.stderr);
    console.error(`third-party-licences: cargo about failed for ${crate}`);
    process.exit(1);
  }
  return JSON.parse(result.stdout);
}

function render(about, pkgName) {
  // A crate of this repository is a path crate: cargo-about gives it no
  // source. It is the licensed work itself, not third party.
  const licences = about.licenses
    .map((licence) => ({
      id: licence.id,
      text: licence.text.trim(),
      crates: licence.used_by
        .filter(({ crate }) => crate.source != null)
        .map(({ crate }) => `${crate.name} ${crate.version}`)
        .sort(byCodePoint),
    }))
    .filter((licence) => licence.crates.length > 0);
  const crateCount = new Set(licences.flatMap((licence) => licence.crates)).size;
  licences.push(standardLibrary);
  licences.sort((a, b) => byCodePoint(a.id, b.id) || byCodePoint(a.crates[0], b.crates[0]));

  const parts = [
    `Third-party software in ${pkgName}`,
    '',
    `This package contains a WebAssembly binary. The Rust standard library and`,
    `${crateCount} third-party Rust crates are compiled into it. Each licence text`,
    'below names the code that uses it.',
  ];
  if (licences.some((licence) => licence.id === 'IJG')) parts.push('', ijgSentence);
  for (const licence of licences) {
    parts.push(
      '',
      '='.repeat(80),
      licence.id,
      '',
      'Used by:',
      ...licence.crates.map((crate) => `- ${crate}`),
      '',
      licence.text,
    );
  }
  return `${parts.join('\n')}\n`;
}

if (!toolchain) {
  console.error('third-party-licences: no channel in rust-toolchain.toml');
  process.exit(1);
}
fetchSources();
let failed = false;
for (const { crate, pkg } of targets) {
  // --check renders the file too and throws it away, so a problem in render()
  // shows in CI and not first in the release.
  const { name } = JSON.parse(readFileSync(join(root, pkg, 'package.json'), 'utf8'));
  const text = render(resolve(crate), name);
  // The README is the documentation that the IJG licence means. It must carry
  // the sentence exactly when the binary contains IJG code.
  const readme = readFileSync(join(root, pkg, 'README.md'), 'utf8');
  if (text.includes(ijgSentence) !== readme.includes(ijgSentence)) {
    console.error(
      `third-party-licences: ${pkg}/README.md must ${text.includes(ijgSentence) ? '' : 'not '}contain "${ijgSentence}"`,
    );
    failed = true;
    continue;
  }
  if (check) {
    console.log(`third-party-licences: ${crate} ok`);
    continue;
  }
  writeFileSync(join(root, pkg, 'THIRD_PARTY_LICENSES.txt'), text);
  console.log(`third-party-licences: wrote ${pkg}/THIRD_PARTY_LICENSES.txt`);
}
if (failed) process.exit(1);
