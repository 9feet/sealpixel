// The licences of the npm packages that the published packages need at run
// time: their production dependencies and their peer dependencies. A licence
// that about.toml does not accept fails the check, so the npm side and the
// Rust side share one list.
//
//   node scripts/check-npm-licences.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Run as a script, not on import: the test imports satisfies.
if (import.meta.url === pathToFileURL(process.argv[1]).href) main();

function main() {
  const accepted = acceptedLicences(readFileSync(join(root, 'about.toml'), 'utf8'));

  const published = [];
  for (const dir of ['packages', 'packages/plugins']) {
    for (const name of readdirSync(join(root, dir))) {
      const file = join(root, dir, name, 'package.json');
      if (!existsSync(file)) continue;
      const pkg = JSON.parse(readFileSync(file, 'utf8'));
      if (!pkg.private) published.push({ dir: join(root, dir, name), pkg });
    }
  }

  // Production dependencies, resolved by pnpm.
  const filters = published.flatMap(({ dir }) => ['--filter', `./${relative(root, dir)}`]);
  const json = execFileSync('pnpm', ['licenses', 'list', '--prod', '--json', ...filters], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    shell: process.platform === 'win32',
  });
  const found = [];
  for (const [licence, packages] of Object.entries(JSON.parse(json))) {
    for (const p of packages) found.push({ name: p.name, version: p.versions.join(', '), licence });
  }

  // Peer dependencies: pnpm does not list them. Each package installs its peers
  // as dev dependencies, so read the licence from its node_modules.
  let failures = 0;
  for (const { dir, pkg } of published) {
    for (const peer of Object.keys(pkg.peerDependencies ?? {})) {
      if (peer.startsWith('@sealpixel/')) continue;
      const file = join(dir, 'node_modules', peer, 'package.json');
      if (!existsSync(file)) {
        failures++;
        console.error(`${pkg.name}: the peer ${peer} is not installed, so its licence is unknown`);
        continue;
      }
      const meta = JSON.parse(readFileSync(file, 'utf8'));
      found.push({ name: peer, version: meta.version, licence: meta.license ?? 'UNKNOWN' });
    }
  }

  const seen = new Set();
  for (const { name, version, licence } of found) {
    const key = `${name}@${version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!satisfies(licence, accepted)) {
      failures++;
      console.error(`${key}: ${licence} is not accepted in about.toml`);
    }
  }
  if (failures) process.exit(1);
  console.log(`check-npm-licences: ${seen.size} packages, every licence is accepted`);
}

/** The top-level `accepted` list of about.toml, without comments. */
export function acceptedLicences(toml) {
  const list = /^accepted = \[([\s\S]*?)\]/m.exec(toml)?.[1];
  if (!list) {
    console.error('check-npm-licences: no top-level `accepted` list in about.toml');
    process.exit(2);
  }
  const code = list
    .split('\n')
    .map((line) => line.replace(/#.*$/, ''))
    .join('\n');
  return new Set([...code.matchAll(/"([^"]+)"/g)].map((m) => m[1]));
}

/**
 * True when the SPDX expression can be met with accepted licences only. AND
 * binds tighter than OR. An expression that does not parse is rejected.
 */
export function satisfies(expression, accepted) {
  const tokens = expression.match(/\(|\)|[^\s()]+/g) ?? [];
  let i = 0;
  const fail = () => {
    throw new Error('bad expression');
  };
  const primary = () => {
    const token = tokens[i++];
    if (token === '(') {
      const value = or();
      if (tokens[i++] !== ')') fail();
      return value;
    }
    if (token === undefined || token === ')' || token === 'AND' || token === 'OR') fail();
    // `X WITH exception` is accepted only as a whole, as about.toml lists it.
    if (tokens[i] === 'WITH') {
      const exception = tokens[i + 1];
      if (exception === undefined) fail();
      i += 2;
      return accepted.has(`${token} WITH ${exception}`);
    }
    return accepted.has(token);
  };
  const and = () => {
    let value = primary();
    while (tokens[i] === 'AND') {
      i++;
      value = primary() && value;
    }
    return value;
  };
  const or = () => {
    let value = and();
    while (tokens[i] === 'OR') {
      i++;
      value = and() || value;
    }
    return value;
  };
  try {
    const value = or();
    return i === tokens.length && value;
  } catch {
    return false;
  }
}
