import type { AstroIntegration } from 'astro';

/**
 * `astro add @sealpixel/astro`. Keeps the Sealpixel packages out of Vite's
 * dependency pre-bundling so `new URL(..., import.meta.url)` for the wasm and
 * the worker keep working.
 */
export default function sealpixel(): AstroIntegration {
  return {
    name: '@sealpixel/astro',
    hooks: {
      'astro:config:setup': ({ updateConfig }) => {
        updateConfig({
          vite: {
            optimizeDeps: {
              exclude: [
                '@sealpixel/core',
                '@sealpixel/wasm',
                '@sealpixel/ui',
                '@sealpixel/element',
                '@sealpixel/plugins',
                '@sealpixel/react',
                '@sealpixel/vue',
                '@sealpixel/svelte',
              ],
            },
            worker: { format: 'es' },
          },
        });
      },
    },
  };
}
