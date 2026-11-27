// Emits src/ to dist/ with tsc and copies the wasm binary next to the glue.
// Idempotent: tsc and cp overwrite with identical content.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const generated = join(here, 'src', 'generated');
if (!existsSync(join(generated, 'sealpixel_core_bg.wasm'))) {
  console.error(
    'error: src/generated/sealpixel_core_bg.wasm is missing. Run pnpm build:wasm first.',
  );
  process.exit(1);
}
// What a render manifest records about this build: the package version and
// the sha256 of the binary that ships with it. Written before tsc, so the
// loaders import it as a module.
const version = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8')).version;
const binarySha256 = createHash('sha256')
  .update(readFileSync(join(generated, 'sealpixel_core_bg.wasm')))
  .digest('hex');
writeFileSync(
  join(generated, 'package-info.ts'),
  `// Written by build.mjs. Do not edit.\nexport const PACKAGE_VERSION = '${version}';\nexport const BINARY_SHA256 = '${binarySha256}';\n`,
);
// Start from an empty directory so renamed or removed binaries never linger in the tarball.
rmSync(join(here, 'dist', 'generated'), { recursive: true, force: true });
execFileSync(
  process.execPath,
  [join(here, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', join(here, 'tsconfig.json')],
  { stdio: 'inherit', cwd: here },
);
mkdirSync(join(here, 'dist', 'generated'), { recursive: true });
for (const name of [
  'sealpixel_core_bg.wasm',
  'sealpixel_core_bg.wasm.d.ts',
  'sealpixel_core.d.ts',
]) {
  copyFileSync(join(generated, name), join(here, 'dist', 'generated', name));
}
console.log('@sealpixel/wasm: dist ready');
