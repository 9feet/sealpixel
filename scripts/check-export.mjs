// Checks a tree before it becomes public. It runs two checks:
//
//  1. gitleaks, with its default rules, for credentials and private keys.
//  2. A scan for terms that are legal in this repository but must not become
//     public. Built-in patterns cover Paddle keys and ids, AWS account ids in
//     ARNs, and e-mail addresses outside an allow list. The private terms
//     (names, account ids) come from outside the repository, because the list
//     itself is not public.
//
// The script checks a tree, not the history. Give it a git ref, and it checks
// the tree of that ref. Give it a directory, and it checks that directory.
//
//   node scripts/check-export.mjs --ref v1.0.0
//   node scripts/check-export.mjs --dir /path/to/export
//
// The private terms come from `--terms <file>` or from the environment
// variable EXPORT_FORBIDDEN_TERMS. Each line is one regular expression,
// matched case-insensitively. Empty lines and lines that start with `#` are
// ignored. Keep the terms file outside the repository. Without terms, the
// script fails, so a missing secret cannot pass as a clean result.
//
// gitleaks comes from the environment variable GITLEAKS or from the PATH.
//
// A finding prints the file, the line and the rule. It does not print the
// matched text, so the log does not repeat what the check protects.
import { execFileSync, spawnSync } from 'node:child_process';
import { lstatSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { parseArgs } from 'node:util';

/** Temporary directories. fail() removes them too, because process.exit skips `finally`. */
const temporary = [];
function cleanup() {
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
}

let values;
try {
  ({ values } = parseArgs({
    options: {
      ref: { type: 'string' },
      dir: { type: 'string' },
      terms: { type: 'string' },
    },
  }));
} catch (error) {
  fail(error.message);
}

if (Boolean(values.ref) === Boolean(values.dir)) {
  fail('Give exactly one of --ref <git ref> or --dir <path>.');
}
// A value that starts with `-` would reach git as an option.
if (values.ref?.startsWith('-')) fail('A ref cannot start with "-".');

/** E-mail addresses that may be public. */
const allowedEmails = [
  /^git@github\.com$/i,
  /^hello@9feet\.io$/i,
  /@example\.(com|org|net)$/i,
  /@users\.noreply\.github\.com$/i,
];

/** Patterns that are not secret themselves, so they can live in this file. */
const builtInRules = [
  { id: 'paddle-api-key', pattern: /\bpdl_(?:live|sdbx)_\w+/ },
  { id: 'paddle-client-token', pattern: /\b(?:live|test)_[0-9a-f]{27}\b/ },
  {
    id: 'paddle-entity-id',
    // Paddle ids are a prefix and a ULID that starts with 01, so a snake_case
    // name such as add_<26 letters> does not match.
    pattern: /\b(?:pro|pri|ctm|sub|txn|add|biz|dsc|adj|ntfset|ntf)_01[0-9a-z]{24}\b/,
  },
  { id: 'aws-account-id', pattern: /\barn:aws[\w-]*:[\w-]*:[\w-]*:\d{12}:/ },
];

// The first label of the domain has two or more characters. Random bytes in
// compressed image data otherwise give matches such as `QIFq@l.iq`.
const emailPattern = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]{2,}(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
/** An asset name such as `icon@2x.png` looks like an address but is none. */
const fileExtension = /\.(png|jpe?g|webp|gif|avif|svg|ico)$/i;

const terms = loadTerms();
const gitleaks = process.env.GITLEAKS || 'gitleaks';

let root = values.dir;
if (values.ref) root = extract(values.ref);

let findings = 0;
try {
  runGitleaks(root);
  scanTerms(root);
} finally {
  cleanup();
}

if (findings) {
  console.error(`check-export: ${findings} finding(s). Do not publish this tree.`);
  process.exit(1);
}
console.log('check-export: no findings.');

// Writes every file of the ref's tree. `git archive` would apply the
// export-ignore and export-subst attributes and so check a different tree
// than the one a push publishes. read-tree and checkout-index do not.
function extract(ref) {
  const dir = mkdtempSync(join(tmpdir(), 'sealpixel-export-'));
  temporary.push(dir);
  const indexDir = mkdtempSync(join(tmpdir(), 'sealpixel-export-index-'));
  temporary.push(indexDir);
  const env = { ...process.env, GIT_INDEX_FILE: join(indexDir, 'index') };
  try {
    // checkout-index writes nothing for a submodule, so its files would go
    // unchecked. Refuse a tree that has one.
    const entries = execFileSync('git', ['ls-tree', '-r', '--full-tree', ref], {
      encoding: 'utf8',
      maxBuffer: 1 << 28,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const submodule = entries.split('\n').find((line) => line.startsWith('160000 '));
    if (submodule) fail(`The tree holds a submodule (${submodule.split('\t')[1]}).`);
    execFileSync('git', ['read-tree', ref], { env, stdio: ['ignore', 'ignore', 'pipe'] });
    execFileSync('git', ['checkout-index', '--all', '--force', `--prefix=${dir}/`], {
      env,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
  } catch (error) {
    fail(`Cannot read the tree of ${ref} (${String(error.stderr ?? error.message).trim()}).`);
  }
  return dir;
}

function loadTerms() {
  let text = process.env.EXPORT_FORBIDDEN_TERMS;
  if (values.terms) {
    try {
      text = readFileSync(values.terms, 'utf8');
    } catch (error) {
      fail(`Cannot read the terms file (${error.code ?? error.message}).`);
    }
  }
  if (!text) fail('No private terms. Give --terms <file> or set EXPORT_FORBIDDEN_TERMS.');
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
  if (!lines.length) fail('The private terms list is empty.');
  return lines.map((line, index) => {
    try {
      return { id: `private-term-${index + 1}`, pattern: new RegExp(line, 'i') };
    } catch {
      return fail(`Private term ${index + 1} is not a valid regular expression.`);
    }
  });
}

function runGitleaks(dir) {
  // The default rules only. gitleaks would take its rules from a
  // .gitleaks.toml in the scanned tree or from GITLEAKS_CONFIG(_TOML), and
  // its ignore list from a .gitleaksignore in the -i directory. The scanned
  // tree must not weaken its own check, so the script refuses a config or an
  // ignore file there, clears the variables and points -i at an empty
  // directory.
  // --ignore-gitleaks-allow: an inline allow comment does not hide a finding
  // either. --redact keeps the secret out of the log, --verbose prints the
  // file and line. Exit code 3 means findings, so an error (1) is not one.
  // gitleaks also reads <dir>/.gitleaksignore, whatever -i says.
  for (const file of walk(dir)) {
    const name = basename(file);
    if (name === '.gitleaks.toml' || name === '.gitleaksignore')
      fail(`The tree holds ${relative(dir, file)}, which would change the gitleaks rules.`);
  }
  const emptyDir = mkdtempSync(join(tmpdir(), 'sealpixel-export-empty-'));
  temporary.push(emptyDir);
  const { GITLEAKS_CONFIG, GITLEAKS_CONFIG_TOML, ...env } = process.env;
  const result = spawnSync(
    gitleaks,
    [
      'dir',
      dir,
      '--no-banner',
      '--redact',
      '--verbose',
      '--ignore-gitleaks-allow',
      '-i',
      emptyDir,
      '--exit-code',
      '3',
    ],
    { stdio: 'inherit', env },
  );
  if (result.error)
    fail(`Cannot run gitleaks (${result.error.message}). Install it or set GITLEAKS.`);
  if (result.status === 3) {
    findings++;
    console.error('gitleaks: findings above.');
  } else if (result.status !== 0) fail(`gitleaks stopped with exit code ${result.status}.`);
}

function scanTerms(dir) {
  for (const file of walk(dir)) {
    const path = relative(dir, file);
    // The path is published too, so a name in a file or folder name counts.
    scanLine(path, 0, path);
    const buffer = lstatSync(file).isSymbolicLink()
      ? Buffer.from(readlinkSync(file))
      : readFileSync(file);
    textLines(buffer).forEach((line, index) => {
      scanLine(path, index + 1, line);
    });
  }
}

function scanLine(path, lineNumber, line) {
  for (const rule of [...builtInRules, ...terms]) {
    if (rule.pattern.test(line)) report(path, lineNumber, rule.id);
  }
  for (const email of line.match(emailPattern) ?? []) {
    if (fileExtension.test(email)) continue;
    if (!allowedEmails.some((allowed) => allowed.test(email)))
      report(path, lineNumber, 'email-address');
  }
}

// The text of a file. UTF-16 with a byte order mark is decoded. A binary file
// (a NUL byte near the start) gives its printable runs of six or more
// characters, like `strings`, so a name in image metadata (EXIF, XMP) or in a
// PDF is still found. Shorter runs occur by chance in compressed data and
// match short terms. A name shorter than six characters that stands alone in
// a binary file is therefore missed. For a binary file the line number counts
// runs.
function textLines(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return buffer.toString('utf16le').split('\n');
  if (buffer[0] === 0xfe && buffer[1] === 0xff) {
    const swapped = Buffer.from(buffer.subarray(0, buffer.length - (buffer.length % 2)));
    return swapped.swap16().toString('utf16le').split('\n');
  }
  if (!buffer.subarray(0, 8000).includes(0)) return buffer.toString('utf8').split('\n');
  return buffer.toString('latin1').match(/[\x20-\x7e]{6,}/g) ?? [];
}

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (entry === '.git') continue;
    const path = join(dir, entry);
    // lstat: a symlink is not followed. A link to `..` would never end, and a
    // link out of the tree would scan files that are not part of it. The
    // link's own target text is scanned, because it is part of the tree.
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (stat?.isDirectory()) yield* walk(path);
    else if (stat?.isFile() || stat?.isSymbolicLink()) yield path;
  }
}

function report(path, line, rule) {
  findings++;
  console.error(`${path}:${line}: ${rule}`);
}

function fail(message) {
  console.error(`check-export: ${message}`);
  cleanup();
  process.exit(2);
}
