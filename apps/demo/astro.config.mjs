import { fileURLToPath } from 'node:url';
import node from '@astrojs/node';
import react from '@astrojs/react';
import svelte from '@astrojs/svelte';
import vue from '@astrojs/vue';
import sealpixel from '@sealpixel/astro';
import { defineConfig } from 'astro/config';

// Two independent switches.
//
// SEALPIXEL_STATIC drops the Node adapter and the local render route, so the
// build is plain files that any static host serves. PUBLIC_SEALPIXEL_ENDPOINT
// tells the parity and server-render pages where to render; without it they
// fall back to /api/render, which a static build does not have, and both show
// their error state while the other pages are unaffected.
//
// They are separate because the endpoint is not this app's to provide. A render
// peaks at roughly four RGBA buffers — 448 MB for a 12-megapixel image, see
// docs/render/memory — so it belongs on apps/demo/infra, a 1769 MB Lambda.
// An edge runtime cannot host it: Cloudflare Workers cap at 128 MB.
//
// Neither variable set is the local shape: Node adapter and the local render
// route, which is what `pnpm dev` uses. That route runs the Lambda's own fetch
// handler (infra/src/app.ts), so a local render answers like the deployed one.
const isStatic = Boolean(process.env['SEALPIXEL_STATIC']);

export default defineConfig({
  ...(isStatic ? {} : { adapter: node({ mode: 'standalone' }) }),
  integrations: [
    react(),
    vue({
      template: { compilerOptions: { isCustomElement: (tag) => tag.startsWith('sealpixel-') } },
    }),
    svelte(),
    sealpixel(),
    {
      name: 'demo-render-route',
      hooks: {
        'astro:config:setup': ({ injectRoute }) => {
          if (isStatic) return;
          injectRoute({
            pattern: '/api/render',
            entrypoint: './src/render-route.ts',
            prerender: false,
          });
        },
      },
    },
  ],
  server: { port: 4180 },
  vite: {
    server: { fs: { allow: ['../..'] } },
    // Where the local render route reads the samples (src/render-route.ts).
    define: {
      __DEMO_SAMPLES_DIR__: JSON.stringify(
        fileURLToPath(new URL('./public/samples/', import.meta.url)),
      ),
    },
  },
});
