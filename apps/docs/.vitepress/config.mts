import { defineConfig } from 'vitepress';

export default defineConfig({
  title: 'Sealpixel',
  description: 'One edit log, one Rust/WASM core, the same image in the browser and on the server.',
  cleanUrls: true,
  // Written to dist/sitemap.xml at build time. public/robots.txt points to it.
  sitemap: { hostname: 'https://docs.sealpixel.dev' },
  ignoreDeadLinks: false,
  // scripts/gen-llms.mjs writes the Markdown of every page beside it.
  transformHead({ pageData }) {
    if (pageData.frontmatter.layout === 'home' || pageData.isNotFound) return [];
    const path = pageData.relativePath.replace(/\.md$/, '');
    return [['link', { rel: 'alternate', type: 'text/markdown', href: `/${path}.md` }]];
  },
  vue: {
    template: { compilerOptions: { isCustomElement: (tag) => tag.startsWith('sealpixel-') } },
  },
  vite: {
    optimizeDeps: {
      exclude: [
        '@sealpixel/core',
        '@sealpixel/wasm',
        '@sealpixel/ui',
        '@sealpixel/element',
        '@sealpixel/plugins',
        '@sealpixel/vue',
      ],
    },
    server: { fs: { allow: ['../..'] } },
    worker: { format: 'es' },
  },
  themeConfig: {
    nav: [
      { text: 'Home', link: 'https://sealpixel.dev' },
      { text: 'Guide', link: '/guide/getting-started' },
      { text: 'Concepts', link: '/concepts/edit-log' },
      { text: 'Plugins', link: '/plugins/' },
      { text: 'Render', link: '/render/' },
      { text: 'API', link: '/api/' },
      { text: 'Demo', link: 'https://demo.sealpixel.dev' },
      { text: 'Pricing', link: 'https://sealpixel.dev/pricing' },
    ],
    sidebar: {
      '/guide/': [
        { text: 'Getting started', link: '/guide/getting-started' },
        {
          text: 'Frameworks',
          link: '/guide/frameworks',
          collapsed: false,
          items: [
            { text: 'Vanilla', link: '/guide/frameworks/vanilla' },
            { text: 'React', link: '/guide/frameworks/react' },
            { text: 'Vue', link: '/guide/frameworks/vue' },
            { text: 'Svelte', link: '/guide/frameworks/svelte' },
            { text: 'Astro', link: '/guide/frameworks/astro' },
          ],
        },
        { text: 'Configuration', link: '/guide/configuration' },
        { text: 'Theming, i18n, accessibility', link: '/guide/ui' },
        { text: 'Customize the look', link: '/guide/customize' },
        { text: 'Download and export', link: '/guide/export' },
        { text: 'Assisted redaction', link: '/guide/assisted-redaction' },
        { text: 'Use with an AI assistant', link: '/guide/ai-assistants' },
        { text: 'License and pricing', link: '/guide/license' },
      ],
      '/concepts/': [
        { text: 'The edit log', link: '/concepts/edit-log' },
        { text: 'Coordinate spaces', link: '/concepts/coordinate-spaces' },
        { text: 'The working copy for large images', link: '/concepts/working-copy' },
        { text: 'Determinism and its limits', link: '/concepts/determinism' },
        { text: 'Metadata: what survives a render', link: '/concepts/metadata' },
        { text: 'C2PA, explained for developers', link: '/concepts/c2pa' },
        { text: 'Idempotency', link: '/concepts/idempotency' },
        { text: 'Resume editing', link: '/concepts/resume' },
      ],
      '/plugins/': [
        { text: 'Overview', link: '/plugins/' },
        { text: 'Options', link: '/plugins/options' },
        { text: 'Options reference', link: '/plugins/options-reference' },
        { text: 'Operations reference', link: '/plugins/operations' },
        { text: 'Writing a plugin', link: '/plugins/writing-a-plugin' },
        { text: 'Community plugins', link: '/plugins/community' },
      ],
      '/render/': [
        { text: 'Overview', link: '/render/' },
        { text: 'Edit in the browser, render on your server', link: '/render/edit-in-the-browser' },
        { text: 'Example: your own infrastructure', link: '/render/example-infrastructure' },
        { text: 'Node, Deno, Bun, Lambda', link: '/render/runtimes' },
        { text: 'Memory', link: '/render/memory' },
        { text: 'Security', link: '/render/security' },
        { text: 'Verify a render', link: '/render/verify' },
        { text: 'C2PA manifest definition', link: '/render/c2pa' },
        { text: 'Sign with your key', link: '/render/c2pa-sign' },
      ],
      '/api/': [{ text: 'API reference', link: '/api/' }],
    },
    search: { provider: 'local' },
    socialLinks: [{ icon: 'github', link: 'https://github.com/9feet/sealpixel' }],
  },
});
