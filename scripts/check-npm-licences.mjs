// The licences of the npm packages that the published packages depend on at
// run time. A licence that about.toml does not accept fails the check, so the
// npm side and the Rust side share one list.
//
//   node scripts/check-npm-licences.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const about = readFileSync(join(root, 'about.toml'), 'utf8');
const list = /^accepted = \[([\s\S]*?)\]/m.exec(about)?.[1];
if (!list) {
  console.error('check-npm-licences: no top-level `accepted` list in about.toml');
  process.exit(2);
}
const accepted = new Set([...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]));

const json = execFileSync(
  'pnpm',
  ['licenses', 'list', '--prod', '--json', '--filter', './packages/**'],
  { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
);
const byLicence = JSON.parse(json);

/** True when an SPDX expression can be met with accepted licences only. */
function allowed(expression) {
  const text = expression.replace(/^\((.*)\)$/, '$1');
  if (accepted.has(text)) return true;
  if (/ OR /.test(text)) return text.split(/ OR /).some((part) => allowed(part.trim()));
  if (/ AND /.test(text)) return text.split(/ AND /).every((part) => allowed(part.trim()));
  return false;
}

let failures = 0;
let count = 0;
for (const [licence, packages] of Object.entries(byLicence)) {
  for (const pkg of packages) {
    count++;
    if (!allowed(licence)) {
      failures++;
      console.error(
        `${pkg.name}@${pkg.versions.join(', ')}: ${licence} is not accepted in about.toml`,
      );
    }
  }
}
if (failures) process.exit(1);
console.log(`check-npm-licences: ${count} packages, every licence is accepted`);
