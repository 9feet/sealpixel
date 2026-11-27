// Installs missing toolchain pieces and verifies versions. Idempotent: every
// step checks before acting and running twice changes nothing.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const cargoBin = join(homedir(), '.cargo', 'bin');
process.env['PATH'] = `${cargoBin}:${process.env['PATH']}`;
const isMac = process.platform === 'darwin';

function has(cmd) {
  return spawnSync(cmd, ['--version'], { stdio: 'ignore' }).status === 0;
}
function version(cmd, args = ['--version']) {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8' }).trim().split('\n')[0];
  } catch {
    return 'missing';
  }
}
function output(cmd, args) {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8' });
  } catch {
    return '';
  }
}
function sh(cmd) {
  console.log(`$ ${cmd}`);
  execFileSync('sh', ['-c', cmd], { stdio: 'inherit' });
}
function brew(formula) {
  if (!isMac) throw new Error(`install ${formula} manually on ${process.platform}`);
  if (!has('brew')) throw new Error('Homebrew is required on macOS: https://brew.sh');
  sh(`brew list --formula ${formula} >/dev/null 2>&1 || brew install ${formula}`);
}

const steps = [
  {
    name: 'rustup + Rust toolchain',
    ok: () => has('rustup') && has('cargo'),
    install: () =>
      sh(
        "curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --no-modify-path --profile minimal",
      ),
  },
  {
    name: 'wasm32 target',
    ok: () =>
      output('rustup', ['target', 'list', '--installed']).includes('wasm32-unknown-unknown'),
    install: () => sh('rustup target add wasm32-unknown-unknown'),
  },
  { name: 'wasm-pack', ok: () => has('wasm-pack'), install: () => brew('wasm-pack') },
  { name: 'wasm-opt (binaryen)', ok: () => has('wasm-opt'), install: () => brew('binaryen') },
  { name: 'brotli', ok: () => has('brotli'), install: () => brew('brotli') },
  { name: 'deno', ok: () => has('deno'), install: () => brew('deno') },
  { name: 'bun', ok: () => has('bun'), install: () => brew('oven-sh/bun/bun') },
];

let changed = 0;
for (const step of steps) {
  if (step.ok()) continue;
  console.log(`setup: installing ${step.name}`);
  step.install();
  changed++;
  if (!step.ok()) {
    console.error(`setup: ${step.name} is still missing after install`);
    process.exit(1);
  }
}

console.log('\nsetup: toolchain summary');
for (const [label, cmd, args] of [
  ['node', 'node'],
  ['pnpm', 'pnpm'],
  ['rustc', 'rustc'],
  ['cargo', 'cargo'],
  ['wasm-pack', 'wasm-pack'],
  ['wasm-opt', 'wasm-opt'],
  ['brotli', 'brotli'],
  ['deno', 'deno'],
  ['bun', 'bun'],
]) {
  console.log(`  ${label.padEnd(10)} ${version(cmd, args)}`);
}
if (!existsSync(join(process.cwd(), 'node_modules'))) {
  console.log('\nsetup: run pnpm install next');
}
console.log(
  changed === 0 ? '\nsetup: nothing to do' : `\nsetup: installed ${changed} component(s)`,
);
