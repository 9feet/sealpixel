// Fails when the built demo exceeds demo-budget.json: the scripts the /assist
// page loads up front, and the runtime and model it fetches on selection.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'apps', 'demo', 'dist');
const budget = JSON.parse(readFileSync(join(root, 'demo-budget.json'), 'utf8')).assist;
let failed = false;

// The static build writes one directory per route; the server build one file.
const pagePath = [join(dist, 'assist', 'index.html'), join(dist, 'assist.html')].find((p) => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
});
if (!pagePath) {
  console.error(
    'demo budget: apps/demo/dist has no /assist page; build it static first: SEALPIXEL_STATIC=1 pnpm turbo run build --filter=sealpixel-demo',
  );
  process.exit(1);
}
const html = readFileSync(pagePath, 'utf8');
// Astro islands name their scripts in `component-url` and `renderer-url`
// attributes, plain scripts in `src`; every /_astro/*.js the page names is an
// entry. Static imports are followed from there; dynamic `import()` is not,
// which is exactly the line between what loads up front and what loads later.
const entries = [...html.matchAll(/["'](\/_astro\/[^"']+\.js)["']/g)].map((m) => m[1].slice(1));
const seen = new Set();
const queue = [...entries];
while (queue.length) {
  const rel = queue.shift();
  if (!rel || seen.has(rel) || !rel.startsWith('_astro/')) continue;
  seen.add(rel);
  const text = readFileSync(join(dist, rel), 'utf8');
  for (const m of text.matchAll(/(?:from|import)\s*["']([^"']+\.js)["']/g)) {
    const target = m[1].startsWith('/') ? m[1].slice(1) : join(dirname(rel), m[1]);
    queue.push(target.replace(/\\/g, '/'));
  }
}
if (seen.size === 0) {
  console.error('demo budget: the /assist page names no scripts; the entry detection is broken');
  process.exit(1);
}

let initial = 0;
for (const rel of seen) {
  const bytes = readFileSync(join(dist, rel));
  initial += brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
  // Judged by chunk name: the runtime is its own chunk (`ort.*`), and a dynamic
  // import of it is fine — that is the point. Reaching it statically is not.
  const name = rel.split('/').pop() ?? rel;
  for (const prefix of budget.forbiddenInInitial) {
    if (name.startsWith(prefix)) {
      console.error(
        `demo budget: ${rel} is the ML runtime and is loaded before the tool is selected`,
      );
      failed = true;
    }
  }
}
console.log(
  `demo /assist initial scripts: ${seen.size} files, ${initial} bytes brotli (budget ${budget.initialBrotliBytes})`,
);
if (initial > budget.initialBrotliBytes) {
  console.error('demo budget: initial scripts exceed the budget');
  failed = true;
}

for (const [rel, max] of Object.entries(budget.lazy)) {
  const size = statSync(join(dist, rel)).size;
  console.log(`demo lazy asset ${rel}: ${size} bytes raw (budget ${max})`);
  if (size > max) {
    console.error(`demo budget: ${rel} exceeds its budget`);
    failed = true;
  }
}

// The runtime must still exist as a chunk of its own, or the lazy import is broken.
const astro = readdirSync(join(dist, '_astro'));
const lazyChunks = astro.filter((f) => budget.forbiddenInInitial.some((p) => f.startsWith(p)));
if (lazyChunks.length === 0) {
  console.error('demo budget: no runtime chunk in _astro; the lazy import is broken');
  failed = true;
} else {
  console.log(`demo lazy runtime chunks: ${lazyChunks.join(', ')}`);
}

if (failed) process.exit(1);
