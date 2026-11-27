// Generates markdown API docs for the public packages into apps/docs/api/<pkg>/.
// Idempotent: TypeDoc rewrites files with identical content.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const out = join(root, 'apps', 'docs', 'api');
const typedoc = join(root, 'apps', 'docs', 'node_modules', '.bin', 'typedoc');
const packages = [
  ['core', 'packages/core/src/index.ts'],
  ['render', 'packages/render/src/index.ts'],
  ['c2pa', 'packages/c2pa/src/index.ts'],
  ['c2pa-sign', 'packages/c2pa-sign/src/index.ts'],
  ['plugin-sdk', 'packages/plugin-sdk/src/index.ts'],
];
for (const [name, entry] of packages) {
  mkdirSync(join(out, name), { recursive: true });
  execFileSync(
    typedoc,
    [
      '--plugin',
      'typedoc-plugin-markdown',
      '--out',
      join(out, name),
      '--tsconfig',
      join(root, dirname(entry), '..', 'tsconfig.build.json'),
      '--readme',
      'none',
      '--entryFileName',
      'index',
      '--hidePageHeader',
      '--hideBreadcrumbs',
      '--skipErrorChecking',
      join(root, entry),
    ],
    { stdio: 'inherit', cwd: root },
  );
  if (!existsSync(join(out, name, 'index.md')))
    throw new Error(`typedoc produced no index for ${name}`);
}
console.log('api docs: generated');
