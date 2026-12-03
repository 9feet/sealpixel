// Every @sealpixel/* dependency a starter lists must be a publishable workspace
// package, because StackBlitz installs the starters from npm.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Run as a script, not on import: the test imports compareVersions.
if (import.meta.url === pathToFileURL(process.argv[1]).href) main();

function main() {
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
      // A range above the workspace version matches nothing on npm yet: the
      // linked versions share a number only for the packages a release changes.
      // The workspace version stands in for npm: a release publishes it.
      const floor = /^\^(\d+\.\d+\.\d+(?:-[\w.-]+)?)$/.exec(range)?.[1];
      if (!floor && !range.startsWith('workspace:')) {
        failures++;
        console.error(
          `${name}: ${dep} has the range ${range}; use a caret range such as ^${current}`,
        );
      } else if (current && floor && compareVersions(floor, current) > 0) {
        failures++;
        console.error(
          `${name}: ${dep} is at ${current}, but the range is ${range}; npm has no matching version`,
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
}

/** Compares two versions of the form 1.2.3 or 1.2.3-rc.4. */
export function compareVersions(a, b) {
  const parse = (v) => {
    const dash = v.indexOf('-');
    const core = dash === -1 ? v : v.slice(0, dash);
    const pre = dash === -1 ? undefined : v.slice(dash + 1);
    return { core: core.split('.').map(Number), pre: pre?.split('.') };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i];
  if (!x.pre || !y.pre) return (x.pre ? -1 : 0) + (y.pre ? 1 : 0);
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const [p, q] = [x.pre[i], y.pre[i]];
    if (p === undefined || q === undefined) return p === undefined ? -1 : 1;
    if (p === q) continue;
    const [m, n] = [Number(p), Number(q)];
    if (!Number.isNaN(m) && !Number.isNaN(n)) return m - n;
    return p < q ? -1 : 1;
  }
  return 0;
}
