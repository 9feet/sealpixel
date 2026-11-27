// Fails when the Cargo workspace version differs from the npm version of
// @sealpixel/wasm, the package that ships the binary. The core compiles its
// version into the binary and the native CLI, and the render manifest records
// it as the renderer's version, so the two must agree.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const npm = JSON.parse(readFileSync(join(root, 'packages/wasm/package.json'), 'utf8')).version;
const toml = readFileSync(join(root, 'Cargo.toml'), 'utf8');
const cargo = /\[workspace\.package\][\s\S]*?\nversion = "([^"]+)"/.exec(toml)?.[1];
if (cargo !== npm) {
  console.error(
    `crate version ${cargo} differs from @sealpixel/wasm ${npm}: run node scripts/sync-crate-version.mjs`,
  );
  process.exit(1);
}
console.log(`crate version ${cargo} matches @sealpixel/wasm`);
