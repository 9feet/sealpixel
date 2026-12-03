// Writes the documentation as Markdown for AI assistants and for readers who
// copy a page. It runs after `vitepress build` and writes into the build output:
//
//  - `<page>.md` beside each page, for example /guide/getting-started.md
//  - /llms.txt: a short summary and a link to every page, see https://llmstxt.org
//  - /llms-full.txt: every guide, concept, render and plugin page in one file
//
// The Markdown is the source of the page, made to stand alone:
//
//  - A code import (`<<< @/path#region`) becomes the code block it shows.
//  - A diagram becomes its title and its description.
//  - Interactive components (the live editor, StackBlitz) are left out.
//  - Container markers (`::: code-group`) are left out. Their content stays.
//  - A link to another page points to the Markdown of that page, as a full URL.
//
//   node scripts/gen-llms.mjs
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, posix, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const docs = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(docs, '.vitepress', 'dist');
const site = 'https://docs.sealpixel.dev';

if (!existsSync(dist)) {
  console.error('gen-llms: no build output. Run `vitepress build` first.');
  process.exit(2);
}

/** The sections of llms.txt, in the order of the sidebar. */
const sections = [
  { title: 'Guide', dir: 'guide' },
  { title: 'Concepts', dir: 'concepts' },
  { title: 'Render on your server', dir: 'render' },
  { title: 'Plugins', dir: 'plugins' },
];
/** Generated references: in llms.txt under "Optional", not in llms-full.txt. */
const references = new Set(['plugins/options-reference', 'plugins/operations']);

const config = readFileSync(join(docs, '.vitepress', 'config.mts'), 'utf8');
const order = [...config.matchAll(/link: '(\/(?:guide|concepts|render|plugins)\/[^']*)'/g)].map(
  (m) => pageId(m[1]),
);

const pages = [];
for (const file of markdownFiles(docs)) {
  const id = relative(docs, file).replace(/\.md$/, '').split('\\').join('/');
  const source = readFileSync(file, 'utf8');
  if (/^---\n(?:[\s\S]*?\n)?layout: home\n/.test(source)) continue;
  const markdown = standalone(source, id);
  const out = join(dist, `${id}.md`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, markdown);
  const description = /^---\n[\s\S]*?^description: (.+)$[\s\S]*?\n---\n/m.exec(source)?.[1];
  pages.push({
    id,
    markdown,
    title: title(markdown),
    summary: description?.replace(/^"(.*)"$/, '$1') ?? summary(markdown),
  });
}

const byId = new Map(pages.map((page) => [page.id, page]));
const listed = (dir) =>
  order
    .filter((id, i) => id.startsWith(`${dir}/`) && order.indexOf(id) === i && byId.has(id))
    .map((id) => byId.get(id));

const lines = [
  '# Sealpixel',
  '',
  '> Sealpixel is an image editor SDK for the web. A Rust core compiled to WebAssembly runs the same edit log in the browser and on the server, so both render the same bytes. The edit log, a JSON document, is the only state.',
  '',
  'Facts an integration needs:',
  '',
  '- Install `@sealpixel/element` for the `<sealpixel-editor>` element, or `@sealpixel/react`, `@sealpixel/vue`, `@sealpixel/svelte` or `@sealpixel/astro`. Install `@sealpixel/render` to render on a server (Node, Deno, Bun, AWS Lambda).',
  '- `editor.src` is a property, not an attribute. It takes a File, a Blob, a Uint8Array or a URL.',
  '- Store what `getEditLog()` returns, `{ log, index }`, or what the `sealpixel:change` event carries. Render it on the server with `renderer.render({ original, editLog: log, upTo: index })`.',
  '- The client and the server must register the same plugins with the same options.',
  '- Redact and annotate regions are in image space: 0..1 over the source after EXIF orientation. Sticker, frame and watermark positions are in crop space. Read the coordinate spaces page before you write a region.',
  '- The bundler must handle `new Worker(new URL(..., import.meta.url))` and emit `.wasm` files as assets. Vite, webpack 5 and Parcel do.',
  '- Licence: Business Source License 1.1. Free in production for individuals who build for themselves and for organizations under EUR 1,000,000 of annual revenue, counted across the group. For client work, the revenue of the client decides. Above the threshold, each developer needs a seat. The terms are on the licence page: https://docs.sealpixel.dev/guide/license.md',
  '',
  `Every page is also available as Markdown: add \`.md\` to its URL, or \`index.md\` to a URL that ends in \`/\`. All pages in one file: ${site}/llms-full.txt`,
];
for (const section of sections) {
  lines.push('', `## ${section.title}`, '');
  for (const page of listed(section.dir).filter((p) => !references.has(p.id))) {
    lines.push(`- [${page.title}](${site}/${page.id}.md): ${page.summary}`);
  }
}
lines.push('', '## Optional', '');
for (const id of references) {
  const page = byId.get(id);
  if (page) lines.push(`- [${page.title}](${site}/${id}.md): ${page.summary}`);
}
if (byId.has('api/index'))
  lines.push(`- [API reference](${site}/api/index.md): the TypeScript API of each package.`);
writeFileSync(join(dist, 'llms.txt'), `${lines.join('\n')}\n`);

const full = sections
  .flatMap((section) => listed(section.dir))
  .filter((page) => !references.has(page.id))
  .map((page) => `<!-- ${site}/${page.id} -->\n\n${page.markdown.trim()}\n`);
writeFileSync(join(dist, 'llms-full.txt'), `${full.join('\n---\n\n')}`);

const missing = order.filter((id) => !byId.has(id));
if (missing.length) {
  console.error(`gen-llms: the sidebar links pages without a source: ${missing.join(', ')}`);
  process.exit(1);
}
console.log(
  `gen-llms: ${pages.length} Markdown pages, llms.txt, llms-full.txt (${full.length} pages).`,
);

function pageId(link) {
  const path = link.replace(/^\//, '').replace(/#.*$/, '');
  return path.endsWith('/') || path === '' ? `${path}index` : path;
}

function* markdownFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (
      ['node_modules', '.vitepress', 'public', 'scripts', 'components', '.code-blocks'].includes(
        entry.name,
      )
    )
      continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* markdownFiles(path);
    else if (entry.name.endsWith('.md')) yield path;
  }
}

/** The page as Markdown that needs no VitePress to read. */
function standalone(source, id) {
  const body = source.replace(/^---\n[\s\S]*?\n---\n/, '');
  const out = [];
  const lines = body.split('\n');
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const marker = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence) {
      out.push(line);
      if (
        marker &&
        marker[1][0] === fence[0] &&
        marker[1].length >= fence.length &&
        line.trim() === line.trim()[0].repeat(line.trim().length)
      )
        fence = null;
      continue;
    }
    if (marker) {
      fence = marker[1];
      out.push(line);
      continue;
    }
    const include = /^<<<\s+@\/([^\s#{]+)(?:#([^\s{]+))?(?:\{[^}]*\})?(?:\s+\[.*\])?\s*$/.exec(
      line,
    );
    if (include) {
      out.push(...codeImport(include[1], include[2]));
      continue;
    }
    if (/^<figure\b/.test(line)) {
      const end = lines.findIndex((l, j) => j >= i && /<\/figure>/.test(l));
      if (end === -1) throw new Error(`gen-llms: ${id}.md has a <figure> without </figure>`);
      const block = lines.slice(i, end + 1).join('\n');
      const figureTitle = /<title[^>]*>([\s\S]*?)<\/title>/.exec(block)?.[1];
      const desc = /<desc[^>]*>([\s\S]*?)<\/desc>/.exec(block)?.[1];
      if (figureTitle || desc)
        out.push(`*Diagram: ${[figureTitle, desc].filter(Boolean).join('. ')}*`);
      i = end;
      continue;
    }
    // A Vue component of the site: interactive only, so it is left out.
    const component = /^\s*<(LiveEditor|CustomizePane|PhoneFrame|StackBlitzEmbed)\b/.exec(line);
    if (component) {
      while (!/>\s*$/.test(lines[i]) && i < lines.length - 1) i++;
      // With children: skip them and the closing tag too.
      if (!/\/>\s*$/.test(lines[i])) {
        const close = new RegExp(`</${component[1]}>`);
        const end = lines.findIndex((l, j) => j >= i && close.test(l));
        if (end === -1)
          throw new Error(`gen-llms: ${id}.md has <${component[1]}> without a closing tag`);
        i = end;
      }
      continue;
    }
    if (/^:::/.test(line)) continue;
    out.push(links(line, id));
  }
  return `${out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()}\n`;
}

/** The code block that `<<< @/path#region` shows on the page. */
function codeImport(path, region) {
  const file = join(docs, path);
  let code = readFileSync(file, 'utf8');
  if (region) {
    const start = code.search(new RegExp(`#region ${region}[ \\t]*(\\*/|-->)?[ \\t]*$`, 'm'));
    const end = code.search(new RegExp(`#endregion ${region}[ \\t]*(\\*/|-->)?[ \\t]*$`, 'm'));
    if (start === -1 || end === -1) throw new Error(`gen-llms: no region ${region} in ${path}`);
    code = code
      .slice(code.indexOf('\n', start) + 1, code.lastIndexOf('\n', end))
      .split('\n')
      .filter((l) => !/#(end)?region\b/.test(l))
      .join('\n');
  }
  const lang =
    {
      '.ts': 'ts',
      '.mjs': 'js',
      '.js': 'js',
      '.vue': 'vue',
      '.svelte': 'svelte',
      '.astro': 'astro',
      '.tsx': 'tsx',
    }[extname(path)] ?? '';
  return [`\`\`\`${lang}`, ...code.replace(/\n+$/, '').split('\n'), '```'];
}

/** Links to other pages become full URLs of their Markdown. */
function links(line, id) {
  return line.replace(/\]\(((?:\.{1,2}\/|\/)[^)\s]*)\)/g, (match, target) => {
    const [path, hash] = target.split('#');
    if (/\.(png|jpe?g|svg|webp|gif|txt|json)$/i.test(path)) return match;
    const absolute = path.startsWith('/') ? path.slice(1) : posix.join(posix.dirname(id), path);
    const page =
      absolute === '' || absolute.endsWith('/')
        ? `${absolute}index`
        : absolute.replace(/\.md$/, '');
    return `](${site}/${page}.md${hash ? `#${hash}` : ''})`;
  });
}

function title(markdown) {
  return /^# (.+)$/m.exec(markdown)?.[1].trim() ?? 'Untitled';
}

/** The first sentence of the first paragraph. */
function summary(markdown) {
  const paragraph = markdown
    .split('\n\n')
    .map((block) => block.trim())
    .find((block) => block && !/^(#|```|\||[-*] |>|<|\*Diagram)/.test(block));
  if (!paragraph) return '';
  const text = paragraph.replace(/\s+/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  // The first sentence. A colon does not end it: "C2PA is X: a record that ...".
  return /^.+?\.(?=\s|$)/.exec(text)?.[0] ?? text;
}
