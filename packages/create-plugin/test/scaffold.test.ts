import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseArgs, scaffold } from '../src/cli.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('@sealpixel/create-plugin', () => {
  it('scaffolds a JS plugin with placeholders substituted and refuses to overwrite', () => {
    const base = mkdtempSync(join(tmpdir(), 'sealpixel-scaffold-'));
    dirs.push(base);
    const opts = parseArgs(['my-plugin', '--id', 'acme.thing', '--dir', join(base, 'my-plugin')]);
    const files = scaffold(opts);
    expect(files.some((f) => f.endsWith('src/index.ts'))).toBe(true);
    const index = readFileSync(join(base, 'my-plugin', 'src', 'index.ts'), 'utf8');
    expect(index).toContain("id: 'acme.thing'");
    expect(index).toContain("kind: 'js'");
    expect(index).not.toContain('WASM-ONLY');
    expect(index).not.toContain('biome-ignore');
    expect(index).not.toContain("kind: 'wasm'");
    expect(existsSync(join(base, 'my-plugin', 'kernel'))).toBe(false);
    expect(() => scaffold(opts)).toThrow(/--force/);
    const again = scaffold({ ...opts, force: true });
    expect(again).toEqual(files);
  });

  it('scaffolds a Rust wasm kernel variant', () => {
    const base = mkdtempSync(join(tmpdir(), 'sealpixel-scaffold-'));
    dirs.push(base);
    const opts = parseArgs([
      'rusty',
      '--kernel',
      'wasm-rust',
      '--id',
      'acme.rusty',
      '--dir',
      join(base, 'rusty'),
    ]);
    scaffold(opts);
    const index = readFileSync(join(base, 'rusty', 'src', 'index.ts'), 'utf8');
    expect(index).toContain("kind: 'wasm'");
    expect(index).not.toContain("kind: 'js'");
    expect(readFileSync(join(base, 'rusty', 'kernel', 'Cargo.toml'), 'utf8')).toContain(
      'acme_rusty_kernel',
    );
    expect(() => parseArgs(['x', '--id', 'Bad.Name'])).toThrow(/lowercase/);
    expect(() => parseArgs(['x', '--kernel', 'go'])).toThrow(/--kernel/);
  });
});
