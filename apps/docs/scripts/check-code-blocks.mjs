// Checks the code blocks of the documentation and of the package READMEs
// against the current packages. A reader, or an AI assistant, copies these
// blocks. A block that does not compile gives every copy the same error.
//
//   node scripts/check-code-blocks.mjs
//
// It needs `pnpm build`, because the blocks import the built packages.
//
// The rules:
//
//  1. Each `ts`, `tsx` and `js` block compiles on its own, as one module, with
//     `strict` on. It imports every name it uses from a package.
//  2. A block may use the placeholders in `code-block-placeholders.d.ts`
//     without a declaration. They stand for values the reader supplies, such
//     as `file` or `original`. Add a placeholder only for such a value.
//  3. Each `json` block parses. A block with `version`, `source` and `ops` is
//     an edit log. It must pass `parseEditLog` with all plugins registered.
//  4. A block that cannot compile on its own (an object property, a part of a
//     function) has the comment `<!-- no-check: <reason> -->` on the line
//     before its fence. The reason is required.
//
// Other languages (html, vue, svelte, astro, sh) are counted, not checked.
//
// Exit codes: 0 no findings, 1 findings, 2 the check could not run.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const docs = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(docs, '..', '..');
const work = join(docs, '.code-blocks');

const typed = { ts: 'ts', tsx: 'tsx', js: 'js' };
const noCheck = /^<!--\s*no-check:\s*(.*?)\s*-->$/;

let findings = 0;
function report(source, line, message) {
  findings++;
  console.error(`${source}:${line}: ${message}`);
}

const blocks = sources().flatMap(extract);

rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
try {
  await checkJson(blocks.filter((block) => block.lang === 'json' && !block.skip));
  checkTypes(blocks.filter((block) => typed[block.lang] && !block.skip));
} finally {
  rmSync(work, { recursive: true, force: true });
}

const checked = blocks.filter(
  (block) => !block.skip && (typed[block.lang] || block.lang === 'json'),
);
const skipped = blocks.filter((block) => block.skip);
const other = blocks.filter((block) => !typed[block.lang] && block.lang !== 'json');
console.log(
  `check-code-blocks: ${checked.length} checked, ${skipped.length} marked no-check, ` +
    `${other.length} in other languages (${[...new Set(other.map((b) => b.lang))].sort().join(', ')}).`,
);
if (findings) {
  console.error(`check-code-blocks: ${findings} finding(s).`);
  process.exit(1);
}
console.log('check-code-blocks: no findings.');

/** The Markdown files a reader copies from. The generated API pages are left out. */
function sources() {
  const files = [join(root, 'README.md')];
  walk(
    docs,
    files,
    (dir) => !['node_modules', 'api', '.vitepress', 'public', '.code-blocks'].includes(dir),
  );
  walk(join(root, 'packages'), files, (dir) => !['node_modules', 'dist', 'src'].includes(dir));
  return files.filter((file) => file.endsWith('.md') && !file.endsWith('CHANGELOG.md'));
}

function walk(dir, files, enter) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (enter(entry.name)) walk(join(dir, entry.name), files, enter);
    } else files.push(join(dir, entry.name));
  }
}

function extract(file) {
  const source = relative(root, file);
  const lines = readFileSync(file, 'utf8').split('\n');
  const found = [];
  for (let i = 0; i < lines.length; i++) {
    const open = /^(\s*)(`{3,}|~{3,})(\w*)/.exec(lines[i]);
    if (!open) continue;
    const [, indent, fence, lang] = open;
    // CommonMark: the closing fence uses the same character, at least as many times.
    const close = new RegExp(`^${fence[0]}{${fence.length},}$`);
    const end = lines.findIndex((line, j) => j > i && close.test(line.trim()));
    if (end === -1) {
      report(source, i + 1, 'code block without a closing fence');
      break;
    }
    const marker = noCheck.exec(lines[i - 1]?.trim() ?? '');
    if (marker && !marker[1]) report(source, i, 'no-check needs a reason');
    found.push({
      source,
      line: i + 1,
      lang: lang || 'text',
      skip: Boolean(marker),
      code: lines
        .slice(i + 1, end)
        .map((line) => (line.startsWith(indent) ? line.slice(indent.length) : line))
        .join('\n'),
    });
    i = end;
  }
  return found;
}

async function checkJson(jsonBlocks) {
  const require = createRequire(join(docs, 'package.json'));
  let registry;
  try {
    const { createRegistry } = await import(require.resolve('@sealpixel/core'));
    const { allPlugins } = await import(require.resolve('@sealpixel/plugins'));
    registry = createRegistry(allPlugins);
  } catch (error) {
    fail(`Cannot load the built packages. Run pnpm build first (${error.message}).`);
  }
  for (const block of jsonBlocks) {
    let value;
    try {
      value = JSON.parse(block.code);
    } catch (error) {
      report(block.source, block.line, `JSON does not parse (${error.message})`);
      continue;
    }
    if (
      value &&
      typeof value === 'object' &&
      'version' in value &&
      'source' in value &&
      'ops' in value
    ) {
      try {
        registry.parseEditLog(value);
      } catch (error) {
        report(block.source, block.line, `edit log does not parse (${error.message})`);
      }
    }
  }
}

function checkTypes(codeBlocks) {
  // A block that augments a module or the global scope gets a program of its
  // own. Otherwise its declarations would reach the other blocks, and a block
  // could pass only because another one declares what it uses.
  const augments = (block) => /\bdeclare\s+(module|global)\b/.test(block.code);
  const groups = [
    codeBlocks.filter((block) => !augments(block)),
    ...codeBlocks.filter(augments).map((block) => [block]),
  ];
  groups.forEach((group, index) => {
    if (group.length) compile(group, join(work, `program-${index}`));
  });
}

function compile(codeBlocks, dir) {
  mkdirSync(dir, { recursive: true });
  // The reader's own tool module, as `pnpm create @sealpixel/plugin` writes it.
  // A relative module cannot be declared in the placeholders file.
  writeFileSync(
    join(dir, 'tool.d.ts'),
    "export declare const tool: import('@sealpixel/core').ToolDef;\n",
  );
  const files = codeBlocks.map((block, index) => {
    const name = `block-${index}.${typed[block.lang]}`;
    // `export {}` makes every block a module, so top-level await works and no
    // two blocks share a scope. It goes after the code, so line numbers stay.
    writeFileSync(join(dir, name), `${block.code}\nexport {};\n`);
    return { name, block };
  });
  writeFileSync(
    join(dir, 'tsconfig.json'),
    JSON.stringify({
      // The settings of a new strict project, not this repository's stricter ones.
      compilerOptions: {
        target: 'ES2022',
        lib: ['ES2022', 'DOM', 'DOM.Iterable'],
        module: 'ESNext',
        moduleResolution: 'bundler',
        jsx: 'react-jsx',
        strict: true,
        allowJs: true,
        checkJs: true,
        noEmit: true,
        skipLibCheck: true,
        types: ['node'],
      },
      files: [
        join(docs, 'scripts', 'code-block-placeholders.d.ts'),
        ...files.map((file) => file.name),
      ],
    }),
  );
  const require = createRequire(join(docs, 'package.json'));
  const result = spawnSync(
    process.execPath,
    [require.resolve('typescript/bin/tsc'), '-p', join(dir, 'tsconfig.json'), '--pretty', 'false'],
    { encoding: 'utf8' },
  );
  if (result.error) fail(`Cannot run tsc (${result.error.message}).`);
  const byName = new Map(files.map((file) => [file.name, file.block]));
  let matched = 0;
  let current = false;
  for (const line of result.stdout.split('\n')) {
    const match = /^(?:.*[\\/])?(block-\d+\.\w+)\((\d+),\d+\): error (TS\d+: .*)$/.exec(line);
    if (match) {
      const block = byName.get(match[1]);
      matched++;
      current = true;
      report(block.source, block.line + Number(match[2]), match[3]);
    } else if (/error TS\d+/.test(line)) {
      // An error outside the blocks: the setup is wrong, so no block was checked.
      fail(`tsc could not check the blocks: ${line.trim()}`);
    } else if (line.trim() && current) {
      console.error(`  ${line.trim()}`);
    }
  }
  // tsc reports no type error while any file has a syntax error.
  if (/error TS1\d{3}:/.test(result.stdout))
    console.error(
      'check-code-blocks: syntax errors hide type errors. Run the check again after the fix.',
    );
  if (result.status !== 0 && !matched)
    fail(`tsc stopped with exit code ${result.status}.\n${result.stdout}${result.stderr}`);
}

function fail(message) {
  console.error(`check-code-blocks: ${message}`);
  rmSync(work, { recursive: true, force: true });
  process.exit(2);
}
