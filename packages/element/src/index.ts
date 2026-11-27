/**
 * `import '@sealpixel/element'` registers `<sealpixel-editor>` and friends with the
 * first-party plugins and a worker-backed renderer. Bundlers that understand
 * `new Worker(new URL(..., import.meta.url), { type: 'module' })` (Vite,
 * webpack 5, esbuild with the worker plugin, Parcel) emit the worker chunk.
 */
import { type AnyPlugin, InlineRenderer, type Renderer } from '@sealpixel/core';
import { allPlugins, defaultPlugins, renderingPlugins } from '@sealpixel/plugins';
import { SealpixelEditor } from '@sealpixel/ui';
import '@sealpixel/ui/define';
import { FallbackRenderer } from './fallback-renderer.js';

export * from '@sealpixel/ui';
export { allPlugins, defaultPlugins };

/**
 * Starts the bundled worker when the plugin list renders like the default one,
 * with or without options; options never reach the renderer, and neither does
 * a plugin without operations (`assist`), so those are ignored in the
 * comparison. A custom plugin list needs a custom worker (see
 * `startSealpixelWorker`), so it falls back to rendering inline. A worker that
 * does not load (a 404, a Content Security Policy, a failing import) also
 * falls back to rendering inline.
 */
export function createDefaultRenderer(plugins: readonly AnyPlugin[] = defaultPlugins): Renderer {
  const wanted = renderingPlugins(plugins);
  const bundled = renderingPlugins(defaultPlugins);
  const sameAsDefault =
    wanted.length === bundled.length &&
    wanted.every((p, i) => p.id === bundled[i]?.id && p.version === bundled[i]?.version);
  const inline = () =>
    new InlineRenderer({ plugins, maxClientMegapixels: 16, workingCopyMaxSide: 2048 });
  if (sameAsDefault && typeof Worker !== 'undefined') {
    try {
      const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      // A worker that fails to load reports it later, through an event; the
      // renderer then moves to the inline renderer. See FallbackRenderer.
      return new FallbackRenderer(worker, inline);
    } catch (error) {
      // `new Worker()` throws for a URL it cannot parse. Warn like a worker
      // that fails to load (see FallbackRenderer), then render inline.
      const reason = error instanceof Error && error.message ? `: ${error.message}` : '';
      console.warn(`[sealpixel] the render worker did not start${reason}; rendering inline`);
    }
  }
  return inline();
}

SealpixelEditor.defaultRendererFactory ??= createDefaultRenderer;
