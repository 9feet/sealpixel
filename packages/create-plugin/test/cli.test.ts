import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  kernelCrate,
  parseArgs,
  type ScaffoldOptions,
  scaffold,
  sealpixelRanges,
} from '../src/cli.js';

const pkgRoot = join(import.meta.dirname, '..');
const cli = join(pkgRoot, 'dist', 'cli.js');
const require = createRequire(import.meta.url);

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tempDir(): string {
  // realpath: macOS reports /var for a directory that process.cwd() reports as /private/var.
  const d = realpathSync(mkdtempSync(join(tmpdir(), 'sealpixel-create-plugin-')));
  dirs.push(d);
  return d;
}

/** Runs the built CLI as `npm create` does: through a symlink in node_modules/.bin. */
function runBin(cwd: string, args: string[]) {
  const bin = join(cwd, 'node_modules', '.bin');
  mkdirSync(bin, { recursive: true });
  const link = join(bin, 'create-plugin');
  if (!existsSync(link)) symlinkSync(cli, link);
  return spawnSync(process.execPath, [link, ...args], { cwd, encoding: 'utf8' });
}

function run(cwd: string, script: string, args: string[]) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
  return { ...result, output: `${result.stdout}${result.stderr}` };
}

/** Scaffolds into a temp directory whose node_modules resolves to this package's workspace dependencies. */
function scaffoldLinked(kernel: ScaffoldOptions['kernel'], id: string): string {
  const base = tempDir();
  const dir = join(base, 'plugin');
  scaffold({ ...parseArgs(['plugin', '--id', id, '--kernel', kernel, '--dir', dir]) });
  symlinkSync(join(pkgRoot, 'node_modules'), join(dir, 'node_modules'), 'dir');
  return dir;
}

describe('the create-plugin bin', () => {
  it('scaffolds when npm runs it through a symlink', () => {
    const cwd = tempDir();
    const result = runBin(cwd, ['my-plugin', '--id', 'acme.thing']);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('created my-plugin');
    expect(existsSync(join(cwd, 'my-plugin', 'src', 'index.ts'))).toBe(true);
  });

  it('prints the --dir path in the next step', () => {
    const cwd = tempDir();
    const result = runBin(cwd, ['my-plugin', '--dir', join('plugins', 'thing')]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`next: cd ${join('plugins', 'thing')} && pnpm install`);
    expect(existsSync(join(cwd, 'plugins', 'thing', 'package.json'))).toBe(true);
    expect(existsSync(join(cwd, 'my-plugin'))).toBe(false);
  });
});

describe('--force', () => {
  it('overwrites the template files and keeps every other file', () => {
    const cwd = tempDir();
    mkdirSync(join(cwd, '.git'));
    writeFileSync(join(cwd, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    writeFileSync(join(cwd, 'notes.txt'), 'mine\n');
    writeFileSync(join(cwd, 'package.json'), '{"name":"old"}\n');
    const opts = { ...parseArgs(['plugin', '--id', 'acme.thing', '--dir', cwd]), force: true };
    const files = scaffold(opts);
    expect(readFileSync(join(cwd, '.git', 'HEAD'), 'utf8')).toBe('ref: refs/heads/main\n');
    expect(readFileSync(join(cwd, 'notes.txt'), 'utf8')).toBe('mine\n');
    expect(JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')).name).toBe('plugin');
    expect(files).not.toContain(join(cwd, 'notes.txt'));
    expect(scaffold(opts)).toEqual(files);
  });
});

describe('the stamped @sealpixel ranges', () => {
  it('are a caret range on the current workspace version of each package', () => {
    const ranges = sealpixelRanges();
    expect(Object.keys(ranges).sort()).toEqual([
      '@sealpixel/core',
      '@sealpixel/plugin-sdk',
      '@sealpixel/plugin-testing',
      '@sealpixel/plugins',
      '@sealpixel/wasm',
    ]);
    for (const [name, range] of Object.entries(ranges)) {
      const { version } = require(`${name}/package.json`) as { version: string };
      expect(range, name).toBe(`^${version}`);
    }
  });

  it('are the ranges in the scaffolded package.json', () => {
    const dir = join(tempDir(), 'plugin');
    scaffold(parseArgs(['plugin', '--dir', dir]));
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    const ranges = sealpixelRanges();
    for (const section of ['dependencies', 'peerDependencies', 'devDependencies']) {
      for (const [name, range] of Object.entries(pkg[section] as Record<string, string>)) {
        if (name.startsWith('@sealpixel/')) expect(range, name).toBe(ranges[name]);
      }
    }
  });
});

describe('a scaffolded plugin', () => {
  const tsc = require.resolve('typescript/bin/tsc');

  it.each([
    ['js', 'acme.thing'],
    ['js', 'my-plugin'],
    ['wasm-rust', 'acme.rusty-kernel'],
  ] as const)(
    'type-checks with a %s kernel and the id %s',
    (kernel, id) => {
      const dir = scaffoldLinked(kernel, id);
      const result = run(dir, tsc, ['-p', 'tsconfig.json', '--noEmit']);
      expect(result.output).toBe('');
      expect(result.status).toBe(0);
    },
    60_000,
  );

  it('builds and passes its own tests with a js kernel', () => {
    const dir = scaffoldLinked('js', 'acme.thing');
    const build = run(dir, tsc, ['-p', 'tsconfig.build.json']);
    expect(build.output).toBe('');
    expect(existsSync(join(dir, 'dist', 'index.js'))).toBe(true);
    const test = run(dir, join(pkgRoot, 'node_modules', 'vitest', 'vitest.mjs'), ['run']);
    expect(test.status, test.output).toBe(0);
    expect(
      Object.keys(JSON.parse(readFileSync(join(dir, 'test', 'goldens.json'), 'utf8'))),
    ).toEqual(['amount-0.3', 'amount-1']);
  }, 120_000);

  it('ships kernel.wasm in dist with a wasm-rust kernel', () => {
    const dir = join(tempDir(), 'rusty');
    scaffold(parseArgs(['rusty', '--kernel', 'wasm-rust', '--dir', dir]));
    const { scripts } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    expect(scripts.build).toBe(
      'bash build-kernel.sh && tsc -p tsconfig.build.json && cp src/kernel.wasm dist/kernel.wasm',
    );
    expect(scripts.test).toMatch(/^bash build-kernel\.sh && /);
  });

  it('takes the sealpixel-kernel crate from the release tag of the Cargo workspace', () => {
    const dir = join(tempDir(), 'rusty');
    scaffold(parseArgs(['rusty', '--kernel', 'wasm-rust', '--dir', dir]));
    const toml = readFileSync(join(pkgRoot, '..', '..', 'Cargo.toml'), 'utf8');
    const version = /\[workspace\.package\][\s\S]*?\nversion = "([^"]+)"/.exec(toml)?.[1];
    const repository = /\[workspace\.package\][\s\S]*?\nrepository = "([^"]+)"/.exec(toml)?.[1];
    expect(kernelCrate()).toEqual({ git: repository, tag: `v${version}` });
    const cargo = readFileSync(join(dir, 'kernel', 'Cargo.toml'), 'utf8');
    expect(cargo).toContain(`sealpixel-kernel = { git = "${repository}", tag = "v${version}" }\n`);
    expect(cargo).not.toContain('"0.1"');
    expect(cargo).not.toContain('__SEALPIXEL_KERNEL_');
  });
});
