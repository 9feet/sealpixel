// Puts the runtime and the model the /assist page loads on activation into
// public/, verified against assist-assets.json. Runs before dev and build.
// Another app passes its own directory as the first argument; the script then
// reads that app's assist-assets.json and node_modules and writes into it.
// Idempotent: a second run copies and downloads nothing. A hash mismatch is an
// error, never a silent overwrite.
import { createHash } from 'node:crypto';
import { access, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.argv[2]
  ? resolve(process.argv[2])
  : join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(await readFile(join(root, 'assist-assets.json'), 'utf8'));

const exists = (p) =>
  access(p).then(
    () => true,
    () => false,
  );
const sha256 = async (p) =>
  createHash('sha256')
    .update(await readFile(p))
    .digest('hex');

async function verify(path, expected, label) {
  const actual = await sha256(path);
  if (actual !== expected) {
    console.error(`${label}: hashes to ${actual}, expected ${expected}`);
    process.exit(1);
  }
}

// The runtime: the installed version, from node_modules.
const ortDir = join(root, 'node_modules', 'onnxruntime-web');
const installed = JSON.parse(await readFile(join(ortDir, 'package.json'), 'utf8')).version;
if (installed !== manifest.ort.version) {
  console.error(
    `onnxruntime-web ${installed} installed, assist-assets.json says ${manifest.ort.version}`,
  );
  process.exit(1);
}
const out = join(root, manifest.ort.dir);
await mkdir(out, { recursive: true });
for (const [name, hash] of Object.entries(manifest.ort.files)) {
  const target = join(out, name);
  if (!(await exists(target))) await copyFile(join(ortDir, 'dist', name), target);
  await verify(target, hash, `ort/${name}`);
}

// The model: one download, pinned.
const modelPath = join(root, manifest.model.file);
if (!(await exists(modelPath))) {
  console.log(`fetching ${manifest.model.url}`);
  const res = await fetch(manifest.model.url, {
    headers: { 'user-agent': 'sealpixel-demo/0.1 (https://github.com/9feet/sealpixel)' },
  });
  if (!res.ok) {
    console.error(`model download failed: ${res.status} ${res.statusText}`);
    process.exit(1);
  }
  await mkdir(dirname(modelPath), { recursive: true });
  await writeFile(modelPath, new Uint8Array(await res.arrayBuffer()));
}
await verify(modelPath, manifest.model.sha256, manifest.model.file);
console.log('assist assets: ok');
