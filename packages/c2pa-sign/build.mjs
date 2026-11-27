// Emits src/ to dist/ with tsc and copies the wasm binary next to the glue.
// Idempotent: tsc and cp overwrite with identical content.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const generated = join(here, 'src', 'generated');
if (!existsSync(join(generated, 'sealpixel_c2pa_sign_bg.wasm'))) {
  console.error(
    'error: src/generated/sealpixel_c2pa_sign_bg.wasm is missing. Run pnpm build:c2pa-sign first.',
  );
  process.exit(1);
}
// Start from an empty directory so renamed or removed binaries never linger in the tarball.
rmSync(join(here, 'dist', 'generated'), { recursive: true, force: true });
execFileSync(
  process.execPath,
  [join(here, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', join(here, 'tsconfig.build.json')],
  { stdio: 'inherit', cwd: here },
);
mkdirSync(join(here, 'dist', 'generated'), { recursive: true });
for (const name of [
  'sealpixel_c2pa_sign_bg.wasm',
  'sealpixel_c2pa_sign_bg.wasm.d.ts',
  'sealpixel_c2pa_sign.d.ts',
]) {
  copyFileSync(join(generated, name), join(here, 'dist', 'generated', name));
}
console.log('@sealpixel/c2pa-sign: dist ready');
