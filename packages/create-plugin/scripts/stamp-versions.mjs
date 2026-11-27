// Writes dist/versions.json: a caret range on the current workspace version of
// every @sealpixel package that the template's package.json names. The
// scaffold stamps these ranges, so a fresh plugin installs the release line
// that this build of create-plugin belongs to.
//
// Also writes dist/kernel-crate.json: the git repository and the release tag
// `v<version>` of the Cargo workspace. The sealpixel-kernel crate is not on
// crates.io, so the wasm-rust template takes it from that tag.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const packagesDir = join(pkgRoot, '..');
const repoRoot = join(packagesDir, '..');

/** Workspace package names under packages/ and packages/plugins/, mapped to their versions. */
function workspaceVersions() {
  const versions = new Map();
  for (const dir of [packagesDir, join(packagesDir, 'plugins')]) {
    for (const entry of readdirSync(dir)) {
      const manifest = join(dir, entry, 'package.json');
      if (!existsSync(manifest)) continue;
      const { name, version } = JSON.parse(readFileSync(manifest, 'utf8'));
      versions.set(name, version);
    }
  }
  return versions;
}

const template = JSON.parse(readFileSync(join(pkgRoot, 'templates', 'js', 'package.json'), 'utf8'));
const names = new Set(
  ['dependencies', 'peerDependencies', 'devDependencies'].flatMap((section) =>
    Object.keys(template[section] ?? {}).filter((name) => name.startsWith('@sealpixel/')),
  ),
);
const versions = workspaceVersions();
const ranges = {};
for (const name of [...names].sort()) {
  const version = versions.get(name);
  if (!version) throw new Error(`stamp-versions: ${name} is not a workspace package`);
  ranges[name] = `^${version}`;
}
mkdirSync(join(pkgRoot, 'dist'), { recursive: true });
writeFileSync(join(pkgRoot, 'dist', 'versions.json'), `${JSON.stringify(ranges, null, 2)}\n`);

/** The git repository and the release tag of the sealpixel-kernel crate, from the Cargo workspace. */
function kernelCrate() {
  const toml = readFileSync(join(repoRoot, 'Cargo.toml'), 'utf8');
  const section = /\[workspace\.package\]([\s\S]*?)(?:\n\[|$)/.exec(toml)?.[1] ?? '';
  const version = /\nversion = "([^"]+)"/.exec(section)?.[1];
  const git = /\nrepository = "([^"]+)"/.exec(section)?.[1];
  if (!version || !git) {
    throw new Error('stamp-versions: Cargo.toml has no [workspace.package] version or repository');
  }
  return { git, tag: `v${version}` };
}
const crate = kernelCrate();
writeFileSync(join(pkgRoot, 'dist', 'kernel-crate.json'), `${JSON.stringify(crate, null, 2)}\n`);
console.log(`stamp-versions: ${Object.keys(ranges).length} ranges, sealpixel-kernel ${crate.tag}`);
