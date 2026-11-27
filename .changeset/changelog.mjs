// The changelog format of @changesets/changelog-git, without commit hashes.
// The changelogs ship in the npm packages and are public. A hash would point
// at a commit that the public source repository does not have.

/** @type {import('@changesets/types').ChangelogFunctions} */
export default {
  getReleaseLine: async (changeset) => {
    const [firstLine, ...futureLines] = changeset.summary.split('\n').map((line) => line.trimEnd());
    let line = `- ${firstLine}`;
    if (futureLines.length > 0) line += `\n${futureLines.map((l) => `  ${l}`).join('\n')}`;
    return line;
  },
  getDependencyReleaseLine: async (_changesets, dependenciesUpdated) => {
    if (dependenciesUpdated.length === 0) return '';
    const list = dependenciesUpdated.map(
      (dependency) => `  - ${dependency.name}@${dependency.newVersion}`,
    );
    return ['- Updated dependencies', ...list].join('\n');
  },
};
