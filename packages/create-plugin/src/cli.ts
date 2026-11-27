#!/usr/bin/env node
/**
 * npm create @sealpixel/plugin <name> -- [--kernel js|wasm-rust] [--id acme.thing] [--dir <path>] [--force]
 *
 * Copies a template, substitutes placeholders, and refuses to write into an
 * existing directory unless --force is given. --force overwrites only the
 * files of the template and keeps every other file. Running twice with
 * --force yields the same files.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface ScaffoldOptions {
  name: string;
  dir: string;
  kernel: 'js' | 'wasm-rust';
  id: string;
  force: boolean;
}

const here = dirname(fileURLToPath(import.meta.url));
const templates = join(here, '..', 'templates');
/** Written by scripts/stamp-versions.mjs at build time. Resolves from src/ and from dist/. */
const versionsFile = join(here, '..', 'dist', 'versions.json');
/** Written by scripts/stamp-versions.mjs at build time, next to versions.json. */
const kernelCrateFile = join(here, '..', 'dist', 'kernel-crate.json');

export function parseArgs(argv: string[]): ScaffoldOptions {
  const [name, ...rest] = argv;
  if (!name || name.startsWith('-')) {
    throw new Error(
      'usage: npm create @sealpixel/plugin <name> -- [--kernel js|wasm-rust] [--id <plugin.id>] [--dir <path>] [--force]',
    );
  }
  const opts: ScaffoldOptions = {
    name,
    dir: join(process.cwd(), name),
    kernel: 'js',
    id: name.replace(/[^a-z0-9.-]/gi, '-').toLowerCase(),
    force: false,
  };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--force') opts.force = true;
    else if (a === '--kernel') {
      const k = rest[++i];
      if (k !== 'js' && k !== 'wasm-rust') throw new Error('--kernel must be js or wasm-rust');
      opts.kernel = k;
    } else if (a === '--id') {
      opts.id = rest[++i] ?? opts.id;
    } else if (a === '--dir') {
      const dir = rest[++i];
      if (dir) opts.dir = resolve(dir);
    } else throw new Error(`unknown flag ${a}`);
  }
  if (!/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/.test(opts.id)) {
    throw new Error(`plugin id "${opts.id}" must be lowercase dot-separated segments`);
  }
  return opts;
}

/**
 * The `@sealpixel/*` ranges that the scaffold's package.json uses: one caret
 * range per package, stamped from the workspace versions at build time.
 */
export function sealpixelRanges(): Record<string, string> {
  if (!existsSync(versionsFile)) {
    throw new Error(`${versionsFile} is missing; build @sealpixel/create-plugin first`);
  }
  return JSON.parse(readFileSync(versionsFile, 'utf8'));
}

/**
 * The git source of the `sealpixel-kernel` crate that the wasm-rust template
 * depends on: the repository and the release tag `v<version>`, stamped at
 * build time. The crate is not on crates.io.
 */
export function kernelCrate(): { git: string; tag: string } {
  if (!existsSync(kernelCrateFile)) {
    throw new Error(`${kernelCrateFile} is missing; build @sealpixel/create-plugin first`);
  }
  return JSON.parse(readFileSync(kernelCrateFile, 'utf8'));
}

export function scaffold(opts: ScaffoldOptions): string[] {
  if (existsSync(opts.dir) && !opts.force) {
    throw new Error(`${opts.dir} exists; pass --force to overwrite the template files in it`);
  }
  const ranges = sealpixelRanges();
  const crate = kernelCrate();
  // Template files keyed by their path in the scaffold. The wasm-rust files
  // are laid over the js files.
  const sources = new Map<string, string>();
  const layers = opts.kernel === 'wasm-rust' ? ['js', 'wasm-rust'] : ['js'];
  for (const layer of layers) {
    const root = join(templates, layer);
    for (const file of walk(root)) sources.set(relative(root, file), file);
  }
  const vars: Record<string, string> = {
    PLUGIN_NAME: opts.name,
    PLUGIN_ID: opts.id,
    PLUGIN_ID_SNAKE: opts.id.replace(/[.-]/g, '_'),
    PLUGIN_STAGE_ORDER: '150',
    KERNEL_KIND: opts.kernel,
    SEALPIXEL_KERNEL_GIT: crate.git,
    SEALPIXEL_KERNEL_TAG: crate.tag,
  };
  const written: string[] = [];
  for (const [path, source] of sources) {
    const file = join(opts.dir, path);
    let text = readFileSync(source, 'utf8');
    for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`__${k}__`, v);
    if (opts.kernel === 'js') {
      text = text.replace(/\/\/ WASM-ONLY-START[\s\S]*?\/\/ WASM-ONLY-END\n?/g, '');
    } else {
      text = text.replace(/\/\/ JS-ONLY-START[\s\S]*?\/\/ JS-ONLY-END\n?/g, '');
    }
    text = text.replace(/\/\/ (WASM|JS)-ONLY-(START|END)\n?/g, '');
    // Suppressions that only the template in this repository needs.
    text = text.replace(
      /^[ \t]*\/\/ biome-ignore (lint\/suspicious\/noDuplicateObjectKeys|format):.*\n/gm,
      '',
    );
    if (path === 'package.json') text = stampPackageJson(text, ranges, opts.kernel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    written.push(file);
  }
  return written.sort();
}

/** Sets every `@sealpixel/*` range, and makes the wasm-rust scripts build the kernel and ship it. */
function stampPackageJson(
  text: string,
  ranges: Record<string, string>,
  kernel: ScaffoldOptions['kernel'],
): string {
  const pkg = JSON.parse(text);
  for (const section of ['dependencies', 'peerDependencies', 'devDependencies']) {
    const deps: Record<string, string> | undefined = pkg[section];
    for (const name of Object.keys(deps ?? {})) {
      if (!name.startsWith('@sealpixel/') || !deps) continue;
      const range = ranges[name];
      if (!range)
        throw new Error(`no version stamped for ${name}; rebuild @sealpixel/create-plugin`);
      deps[name] = range;
    }
  }
  if (kernel === 'wasm-rust') {
    // The plugin loads ./kernel.wasm next to its module, in src/ for the tests
    // and in dist/ once published.
    pkg.scripts.build =
      'bash build-kernel.sh && tsc -p tsconfig.build.json && cp src/kernel.wasm dist/kernel.wasm';
    pkg.scripts.test = 'bash build-kernel.sh && vitest run';
    pkg.scripts['test:update-goldens'] =
      'bash build-kernel.sh && SEALPIXEL_UPDATE_GOLDENS=1 vitest run';
  }
  return `${JSON.stringify(pkg, null, 2)}\n`;
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const p = join(dir, entry);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/** True when Node runs this file, also through the symlink that npm puts in node_modules/.bin. */
function isMain(): boolean {
  const script = process.argv[1];
  if (!script) return false;
  return realpathSync(script) === realpathSync(fileURLToPath(import.meta.url));
}

if (isMain()) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const files = scaffold(opts);
    console.log(`created ${opts.name} (${opts.kernel} kernel) with ${files.length} files`);
    const target = relative(process.cwd(), opts.dir);
    const cd = target === '' ? '' : `cd ${target} && `;
    console.log(`next: ${cd}pnpm install && pnpm test`);
  } catch (error) {
    console.error(`error: ${(error as Error).message}`);
    process.exit(1);
  }
}
