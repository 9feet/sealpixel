// Every @sealpixel/* dependency a starter lists must be a publishable workspace
// package, because StackBlitz installs the starters from npm.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const published = new Set();
/** Package name -> the version the workspace currently carries. */
const versions = new Map();
for (const dir of ['packages', 'packages/plugins']) {
  for (const name of readdirSync(join(root, dir))) {
    const file = join(root, dir, name, 'package.json');
    if (!existsSync(file)) continue;
    const pkg = JSON.parse(readFileSync(file, 'utf8'));
    if (!pkg.private) {
      published.add(pkg.name);
      versions.set(pkg.name, pkg.version);
    }
  }
}
let failures = 0;
for (const name of readdirSync(join(root, 'examples', 'starters'))) {
  const file = join(root, 'examples', 'starters', name, 'package.json');
  if (!existsSync(file)) continue;
  const pkg = JSON.parse(readFileSync(file, 'utf8'));
  for (const [dep, range] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
    if (!dep.startsWith('@sealpixel/')) continue;
    if (!published.has(dep)) {
      failures++;
      console.error(`${name}: ${dep} is not a published workspace package`);
    }
    // A prerelease version needs a range that admits prereleases: npm resolves
    // `^1.0.0` against 1.0.0-rc.1 as no match, so a starter pinned that way
    // cannot be installed at all while the release candidate is current. This
    // only surfaced as a changesets warning before, which nothing enforced.
    const current = versions.get(dep);
    if (current?.includes('-') && !range.includes('-')) {
      failures++;
      console.error(
        `${name}: ${dep} is at ${current}, a prerelease, but the range is ${range}; use ^${current} or npm will not resolve it`,
      );
    }
    if (range.startsWith('workspace:')) {
      failures++;
      console.error(
        `${name}: ${dep} uses ${range}; starters must use a semver range so StackBlitz can install them`,
      );
    }
  }
}
if (failures) process.exit(1);
console.log('starters: dependencies resolve to published packages');
