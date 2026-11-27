// pnpm publishes `workspace:*` as the exact version and `workspace:^` as a
// caret range. An exact version is wrong where the consumer picks the version:
//
//  * A peer dependency. The host installs @sealpixel/core. An exact peer on
//    the previous release conflicts with the core of the next one.
//  * A dependency of @sealpixel/plugin-testing. A scaffolded plugin installs
//    it with a caret range next to its own core, plugins and wasm. An exact
//    pin can install a second copy of core.
//
// This script fails when one of these uses `workspace:*` or `workspace:~`.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
/** Published packages whose `dependencies` must also be caret ranges. */
const caretDependencies = new Set(['@sealpixel/plugin-testing']);

let failures = 0;
for (const dir of ['packages', 'packages/plugins']) {
  for (const entry of readdirSync(join(root, dir))) {
    const file = join(root, dir, entry, 'package.json');
    if (!existsSync(file)) continue;
    const pkg = JSON.parse(readFileSync(file, 'utf8'));
    if (pkg.private) continue;
    const sections = ['peerDependencies'];
    if (caretDependencies.has(pkg.name)) sections.push('dependencies');
    for (const section of sections) {
      for (const [dep, range] of Object.entries(pkg[section] ?? {})) {
        if (range.startsWith('workspace:') && range !== 'workspace:^') {
          failures++;
          console.error(
            `${pkg.name}: ${section}.${dep} is ${range}, which publishes an exact version or a tilde range; use workspace:^`,
          );
        }
      }
    }
  }
}
if (failures) process.exit(1);
console.log('workspace ranges: peer dependencies publish as caret ranges');
