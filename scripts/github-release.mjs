// Creates one git tag and one GitHub Release per published version.
//
// The packages are linked in .changeset/config.json, so a release carries one
// version, and that version names the tag: `v1.0.0-rc.15`. The release notes
// are the CHANGELOG.md sections of that version, grouped by package.
//
// Neither changesets/action nor `changeset publish` does this here. The action
// learns what was published from `changeset publish`, and in pre mode
// scripts/publish.mjs runs `pnpm -r publish` instead (see its header). After
// `changeset pre exit`, `changeset publish` would write one tag per package,
// 24 per release. release.yml therefore switches the action's tags and
// releases off, and this script owns both in every mode.
//
// A release belongs to the commit that changed the versions: the merged
// "Release: version packages" pull request. Any other push to main publishes
// nothing new and gets no tag. A re-run of the same commit finds its release
// and stops, so the step is safe to repeat.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

/** Compares two semver versions by precedence, prerelease identifiers included. */
function compareVersions(a, b) {
  const [coreA, preA] = a.split(/-(.*)/s);
  const [coreB, preB] = b.split(/-(.*)/s);
  const numsA = coreA.split('.').map(Number);
  const numsB = coreB.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (numsA[i] !== numsB[i]) return numsA[i] - numsB[i];
  }
  if (!preA || !preB) return (preA ? -1 : 0) - (preB ? -1 : 0);
  const idsA = preA.split('.');
  const idsB = preB.split('.');
  for (let i = 0; i < Math.max(idsA.length, idsB.length); i += 1) {
    if (idsA[i] === undefined) return -1;
    if (idsB[i] === undefined) return 1;
    const numA = /^\d+$/.test(idsA[i]);
    const numB = /^\d+$/.test(idsB[i]);
    if (numA && numB && Number(idsA[i]) !== Number(idsB[i]))
      return Number(idsA[i]) - Number(idsB[i]);
    if (numA !== numB) return numA ? -1 : 1;
    if (!numA && idsA[i] !== idsB[i]) return idsA[i] < idsB[i] ? -1 : 1;
  }
  return 0;
}

/** The `version` of a package.json at `ref`, or null when the file did not exist there. */
function versionAt(root, ref, packageDir) {
  const path = relative(root, join(packageDir, 'package.json'));
  const show = spawnSync('git', ['show', `${ref}:${path}`], { cwd: root, encoding: 'utf8' });
  if (show.status !== 0) return null;
  return JSON.parse(show.stdout).version ?? null;
}

/** The `## <version>` section of a CHANGELOG.md, without its heading, or null. */
function changelogSection(packageDir, version) {
  const file = join(packageDir, 'CHANGELOG.md');
  if (!existsSync(file)) return null;
  const lines = readFileSync(file, 'utf8').split('\n');
  const start = lines.indexOf(`## ${version}`);
  if (start === -1) return null;
  let end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
  if (end === -1) end = lines.length;
  return lines
    .slice(start + 1, end)
    .join('\n')
    .trim();
}

/** Builds the release notes: full sections first, dependency-only packages in one line. */
function releaseNotes(released, version) {
  const sections = [];
  const dependencyOnly = [];
  for (const { name, dir } of released) {
    const section = changelogSection(dir, version);
    const ownEntry = section
      ?.split('\n')
      .some((line) => line.startsWith('- ') && !line.startsWith('- Updated dependencies'));
    if (ownEntry) sections.push(`## ${name}\n\n${section.replace(/^### /gm, '#### ')}`);
    else dependencyOnly.push(`\`${name}\``);
  }
  if (dependencyOnly.length > 0) {
    sections.push(`## Dependency updates only\n\n${dependencyOnly.join(', ')}`);
  }
  return `${sections.join('\n\n')}\n`;
}

/**
 * Tags HEAD and creates its GitHub Release when HEAD changed the versions.
 * Returns false when a step failed. Needs `gh` with GH_TOKEN, except in a dry
 * run, which only prints the tag and the notes.
 */
export function createGithubRelease(root, packages, { dryRun }) {
  const released = packages.filter(
    (p) => versionAt(root, 'HEAD', p.path) !== versionAt(root, 'HEAD^', p.path),
  );
  if (released.length === 0) {
    console.log('github-release: this commit changes no version, so no tag and no release');
    return true;
  }

  const version = released
    .map((p) => p.version)
    .sort(compareVersions)
    .at(-1);
  const tag = `v${version}`;
  const sha = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  }).stdout.trim();
  const notes = releaseNotes(
    released.filter((p) => p.version === version).map((p) => ({ name: p.name, dir: p.path })),
    version,
  );
  const prerelease = version.includes('-');

  if (dryRun) {
    console.log(
      `github-release: would create ${tag} at ${sha}${prerelease ? ' as a prerelease' : ''}`,
    );
    console.log(notes);
    return true;
  }

  if (spawnSync('gh', ['release', 'view', tag], { cwd: root, stdio: 'ignore' }).status === 0) {
    console.log(`github-release: ${tag} already exists`);
    return true;
  }

  const notesFile = join(mkdtempSync(join(tmpdir(), 'sealpixel-release-')), 'notes.md');
  writeFileSync(notesFile, notes);
  const args = [
    'release',
    'create',
    tag,
    '--target',
    sha,
    '--title',
    tag,
    '--notes-file',
    notesFile,
  ];
  if (prerelease) args.push('--prerelease');
  const create = spawnSync('gh', args, { cwd: root, stdio: 'inherit' });
  if (create.status !== 0) {
    console.error(`github-release: could not create ${tag}`);
    return false;
  }
  console.log(`github-release: created ${tag} at ${sha}`);
  return true;
}
