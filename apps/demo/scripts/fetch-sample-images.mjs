// Puts the originals of the /server page and the /parity fixture into
// public/samples/, verified against sample-images.json, and writes the
// attribution beside them. Runs before dev and build, and before the demo
// endpoint in apps/demo/infra is deployed, which copies the same files.
// Idempotent: a file that is present and has the right hash is left alone.
// A hash mismatch is an error, never a silent overwrite.
import { createHash } from 'node:crypto';
import { access, copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(await readFile(join(root, 'sample-images.json'), 'utf8'));
const out = join(root, manifest.dir);
await mkdir(out, { recursive: true });

const exists = (p) =>
  access(p).then(
    () => true,
    () => false,
  );
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function verify(path, entry) {
  const actual = sha256(await readFile(path));
  if (actual !== entry.sha256) {
    console.error(`${manifest.dir}/${entry.file}: hashes to ${actual}, expected ${entry.sha256}`);
    process.exit(1);
  }
}

for (const entry of [...manifest.images, ...manifest.fixtures]) {
  const target = join(out, entry.file);
  if (!(await exists(target))) {
    if (entry.from) {
      await copyFile(join(root, entry.from), target);
    } else {
      console.log(`fetching ${entry.url}`);
      const res = await fetch(entry.url, {
        headers: { 'user-agent': 'sealpixel-demo/0.1 (https://github.com/9feet/sealpixel)' },
      });
      if (!res.ok) {
        console.error(`${entry.id}: download failed: ${res.status} ${res.statusText}`);
        process.exit(1);
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (sha256(bytes) !== entry.sha256) {
        console.error(
          `${entry.id}: the download hashes to ${sha256(bytes)}, expected ${entry.sha256}`,
        );
        process.exit(1);
      }
      // Through a temporary name, so an interrupted run leaves no partial file.
      await writeFile(`${target}.part`, bytes);
      await rename(`${target}.part`, target);
    }
  }
  await verify(target, entry);
}

const attribution = [
  '# Attribution',
  '',
  'The sample original of the demo, generated from `apps/demo/sample-images.json`.',
  '',
  ...manifest.images.flatMap((i) => [
    `## ${i.file}`,
    '',
    `${i.title}. Photo by ${i.author}, from Wikimedia Commons: <${i.source}>.`,
    `${i.license}: <${i.licenseUrl}>. ${i.width} × ${i.height}, unmodified.`,
    ...(i.note ? ['', i.note] : []),
    '',
  ]),
].join('\n');
await writeFile(join(out, 'ATTRIBUTION.md'), attribution);
console.log('sample images: ok');
