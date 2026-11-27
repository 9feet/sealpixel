// Minimal static file server. Without a root argument it serves the repo root
// for the browser parity harness (packages import their built dist, fixtures
// are fetched directly). With a root argument it serves a static site build:
// directories resolve to index.html and clean URLs to `<path>.html`.
// Usage: node server.mjs [port] [root]
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const port = Number(process.argv[2] ?? process.env['PORT'] ?? 4178);
const root = process.argv[3] ? resolve(repoRoot, process.argv[3]) : repoRoot;
const siteMode = Boolean(process.argv[3]);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};

function resolvePath(pathname) {
  let path = normalize(join(root, decodeURIComponent(pathname)));
  if (!path.startsWith(root)) return null;
  if (!siteMode) return path;
  const isFile = existsSync(path) && statSync(path).isFile();
  // Clean URLs first (`/de` → `de.html`), then directories (`/legal/` → `legal/index.html`).
  if (!isFile && existsSync(`${path}.html`)) return `${path}.html`;
  if (existsSync(path) && statSync(path).isDirectory()) path = join(path, 'index.html');
  if (!existsSync(path)) path = join(root, '404.html');
  return path;
}

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = resolvePath(url.pathname);
  if (!path) {
    res.writeHead(403).end();
    return;
  }
  let stat;
  try {
    stat = statSync(path);
  } catch {
    res.writeHead(404).end('not found');
    return;
  }
  if (stat.isDirectory()) {
    res.writeHead(403).end();
    return;
  }
  res.writeHead(path.endsWith('404.html') && !url.pathname.endsWith('404.html') ? 404 : 200, {
    'content-type': types[extname(path)] ?? 'application/octet-stream',
    'content-length': stat.size,
    'cache-control': 'no-store',
  });
  createReadStream(path).pipe(res);
}).listen(port, () => {
  console.log(`static server: http://localhost:${port}/ (${root})`);
});
