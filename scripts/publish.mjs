// Publishes the workspace packages.
//
// In changesets' pre mode this goes through `pnpm -r publish` rather than
// `changeset publish`, for two reasons found the hard way while shipping
// 1.0.0-rc.1:
//
//  1. `changeset publish` picks the dist tag per package in getReleaseTag().
//     A package whose only published versions are prereleases of the current
//     pre tag counts as "only-pre", and those go to `latest` so that a bare
//     `npm install` resolves. npm refuses to put a prerelease on `latest`
//     ("You must specify a tag using --tag"), and changesets then crashes in
//     isAlreadyPublishedError() before reporting the real error. Passing
//     --tag is refused too: "Releasing under custom tag is not allowed in
//     pre mode".
//  2. pnpm rewrites the `workspace:*` protocol to the concrete version when
//     it packs. `npm publish` does not, and packages published that way are
//     not installable at all — `npm install` fails with EUNSUPPORTEDPROTOCOL.
//     That is what happened to 1.0.0-rc.0.
//
// `pnpm -r publish` covers exactly the 26 non-private workspace packages,
// skips versions already on the registry, and takes an explicit tag. Once
// `changeset pre exit` has run and pre.json is gone, this defers to
// `changeset publish`, which then correctly targets `latest`.
//
// In both modes the git tag and the GitHub Release come from
// scripts/github-release.mjs, after the packages are on the registry.
//
// Checked again against @changesets/cli 3.0.3, because a major is the moment
// this could stop being necessary. Both reasons still hold: getReleaseTag()
// returns "latest" for an "only-pre" package, a package counts as only-pre
// while every published version carries the pre tag, and publish still exits
// on `--tag` in pre mode. Version 3 does move the pre state — the consumed
// changesets go to .changeset/pre/ and pre.json keeps only mode and tag —
// which this script survives, because mode and tag are all it reads.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGithubRelease } from './github-release.mjs';

/** Sleeps without pulling in a library; this script is synchronous throughout. */
function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * The versions the registry lists for `name`, or null when it cannot say.
 *
 * Deliberately not waited on: this answers one question, whether a stable
 * release already owns `latest`, and a stable release is never seconds old.
 * A stale answer is fine for that; an answer that has to be fresh is what
 * kept going wrong (see moveLatest).
 *
 * A package the registry does not know is an empty list, not a failure: a
 * brand-new package is 404 for a while after its first publish, which is
 * exactly when `latest` has to be set for it. 1.0.0-rc.20 stopped here on
 * @sealpixel/c2pa-sign, with every package published and `latest` moved for
 * two of them. The tag command in moveLatest waits for the registry itself.
 */
function publishedVersions(name) {
  const view = spawnSync('npm', ['view', name, 'versions', '--json'], { encoding: 'utf8' });
  if (view.status !== 0) return /E404\b/.test(`${view.stderr}${view.stdout}`) ? [] : null;
  try {
    const parsed = JSON.parse(view.stdout);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return null;
  }
}

/**
 * Moves `latest` to `name@version`, retrying while the registry catches up.
 *
 * Three releases in a row tripped over the gap between publishing a version
 * and the registry listing it. First `latest` stayed on the old candidate
 * because the check ran too early and skipped every package without a word;
 * then the check was given a wait, and rc.3 still lost to it — the wait ran
 * out after forty seconds while the version was already installable.
 *
 * So the tag command is the test now. It fails while the version is not
 * there and succeeds the moment it is, which is the same question asked of
 * the thing that has to answer it, rather than of `npm view` next door.
 */
function moveLatest(name, version, attempts = 30) {
  for (let i = 0; i < attempts; i += 1) {
    const tag = spawnSync('npm', ['dist-tag', 'add', `${name}@${version}`, 'latest'], {
      encoding: 'utf8',
    });
    if (tag.status === 0) {
      console.log(`publish: latest -> ${name}@${version}`);
      return true;
    }
    if (i === 0) console.log(`publish: waiting for ${name}@${version} to be taggable`);
    sleep(6000);
  }
  return false;
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const preStatePath = join(root, '.changeset', 'pre.json');
const dryRun = process.argv.includes('--dry-run');

// The WebAssembly packages must ship the licences of the Rust crates compiled
// into them. npm skips a missing entry of `files` without an error, so write
// the files here, fresh from Cargo.lock, and stop when that fails. A dry run
// tries the same, but goes on with a warning, so it also works without
// cargo-about.
const licences = spawnSync('node', [join(root, 'scripts', 'third-party-licences.mjs')], {
  cwd: root,
  stdio: 'inherit',
});
if (licences.status !== 0) {
  if (!dryRun) {
    console.error('publish: cannot write THIRD_PARTY_LICENSES.txt; nothing was published');
    process.exit(1);
  }
  console.warn(
    'publish: dry run without fresh THIRD_PARTY_LICENSES.txt; the tarballs may miss it or hold an old copy',
  );
}

let args;
if (existsSync(preStatePath)) {
  const preState = JSON.parse(readFileSync(preStatePath, 'utf8'));
  if (preState.mode !== 'pre' || !preState.tag) {
    console.error(`publish: pre.json exists but mode is "${preState.mode}"; refusing to guess`);
    process.exit(1);
  }
  console.log(`publish: pre mode, publishing with dist tag "${preState.tag}" via pnpm`);
  args = ['-r', 'publish', '--tag', preState.tag, '--access', 'public', '--no-git-checks'];
} else {
  console.log('publish: no pre state, handing over to changeset publish');
  args = ['exec', 'changeset', 'publish'];
}

if (dryRun) args.push('--dry-run');

const result = spawnSync('pnpm', args, { cwd: root, stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status ?? 1);

// `pnpm -r list` also reports the private workspace members — the demo, the
// docs site, the playground, the example plugins and the starters. They are
// never published, so asking the registry for them only ever times out.
const packages = JSON.parse(
  spawnSync('pnpm', ['-r', 'list', '--depth', '-1', '--json'], { cwd: root, encoding: 'utf8' })
    .stdout || '[]',
).filter((p) => p.name && p.version && !p.private);

// `pnpm publish --tag rc` sets only that tag. While no stable version exists,
// `latest` would keep pointing at whatever it was set to before — after
// 1.0.0-rc.1 that was the broken, deprecated rc.0, so a bare `npm install`
// would have handed people the broken one and npmjs.com would show the whole
// package as deprecated. changesets moves `latest` along for exactly this
// case; doing it here keeps that behaviour without changesets.
//
// Guarded: only when every published version is a prerelease. Once 1.0.0 is
// out, `latest` belongs to it and a release candidate must not take it over.
if (existsSync(preStatePath)) {
  for (const { name, version } of packages) {
    const list = publishedVersions(name);
    if (list === null) {
      console.error(`publish: cannot read the published versions of ${name}; latest not moved`);
      process.exit(1);
    }
    if (list.some((v) => !v.includes('-'))) continue; // a stable release owns `latest`
    // A dry run reads the registry but never writes to it. Reporting the move
    // keeps what the run is for — seeing which packages it would touch —
    // without `npm dist-tag add` doing it. Reaching for --dry-run is also what
    // one does while unsure, which is when the working tree most likely holds
    // versions that were never published: each of those would fail the tag and
    // be retried for three minutes before the script gave up.
    if (dryRun) {
      console.log(`publish: would move latest -> ${name}@${version}`);
      continue;
    }
    if (!moveLatest(name, version)) {
      console.error(`publish: could not move latest to ${name}@${version}`);
      process.exit(1);
    }
  }
}

if (!createGithubRelease(root, packages, { dryRun })) process.exit(1);

process.exit(0);
