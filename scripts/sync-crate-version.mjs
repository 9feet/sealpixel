// Writes the npm version of @sealpixel/wasm into the Cargo workspace, so the
// core reports the version of the package that ships its binary, which is
// the version a render manifest records as the renderer's. Changesets runs it after
// `changeset version` (see `version-packages` in package.json), and
// `check-crate-version.mjs` fails CI when the two drift.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(readFileSync(join(root, 'packages/wasm/package.json'), 'utf8')).version;

const cargo = join(root, 'Cargo.toml');
const toml = readFileSync(cargo, 'utf8');
const next = toml.replace(
  /(\[workspace\.package\][\s\S]*?\nversion = ")[^"]+(")/,
  `$1${version}$2`,
);
if (next === toml && !toml.includes(`version = "${version}"`)) {
  console.error('sync-crate-version: [workspace.package] version not found in Cargo.toml');
  process.exit(1);
}
writeFileSync(cargo, next);

// The lock file records every workspace member's version. Rewrite the
// entries of the members that take the workspace version, so a `--locked`
// build does not fail on a stale lock. A member with a version of its own,
// such as the example kernel, keeps it.
const lockPath = join(root, 'Cargo.lock');
const lock = readFileSync(lockPath, 'utf8');
let updated = lock;
for (const name of workspaceVersionMembers()) {
  updated = updated.replace(
    new RegExp(`(\\[\\[package\\]\\]\\nname = "${name}"\\nversion = ")[^"]+(")`, 'g'),
    `$1${version}$2`,
  );
}
writeFileSync(lockPath, updated);
console.log(`crate version: ${version}`);

/** The crates under `members` whose Cargo.toml says `version.workspace = true`. */
function workspaceVersionMembers() {
  const globs = [...toml.matchAll(/members = \[([^\]]*)\]/g)].flatMap((m) =>
    [...m[1].matchAll(/"([^"]+)"/g)].map((g) => g[1]),
  );
  const names = [];
  for (const pattern of globs) {
    for (const dir of expand(pattern)) {
      const manifest = join(root, dir, 'Cargo.toml');
      if (!existsSync(manifest)) continue;
      const text = readFileSync(manifest, 'utf8');
      const name = /\nname = "([^"]+)"/.exec(text)?.[1];
      if (name && /\nversion\.workspace = true/.test(text)) names.push(name);
    }
  }
  return names;
}

/** One level of `*` in a member glob, as the workspace uses it. */
function expand(pattern) {
  let paths = [''];
  for (const part of pattern.split('/')) {
    paths = paths.flatMap((base) =>
      part === '*'
        ? readdirSync(join(root, base), { withFileTypes: true })
            .filter((d) => d.isDirectory())
            .map((d) => join(base, d.name))
        : [join(base, part)],
    );
  }
  return paths;
}
