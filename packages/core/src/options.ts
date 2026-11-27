import { SealpixelError } from './errors.js';
import type { AnyPlugin } from './plugin.js';

/** `{ pluginId: partialOptions }`, as accepted by the element, the wrappers and the server. */
export type PluginOptionsMap = Readonly<Record<string, unknown>>;

/**
 * Applies `options[plugin.id]` to each plugin through its `configure()`.
 * Plugins without an entry are returned as they are. An entry for an unknown
 * plugin id, or for a plugin without options, is an error: silently ignoring
 * it would hide a typo in a security-relevant constraint.
 */
export function configurePlugins(
  plugins: readonly AnyPlugin[],
  options: PluginOptionsMap | null | undefined,
): readonly AnyPlugin[] {
  if (!options || Object.keys(options).length === 0) return plugins;
  const ids = new Set(plugins.map((p) => p.id));
  for (const id of Object.keys(options)) {
    if (!ids.has(id)) {
      throw new SealpixelError(
        'INVALID_REQUEST',
        `pluginOptions: plugin "${id}" is not registered`,
      );
    }
  }
  return plugins.map((plugin) => {
    const partial = options[plugin.id];
    if (partial === undefined) return plugin;
    if (!plugin.configure) {
      throw new SealpixelError(
        'INVALID_REQUEST',
        `pluginOptions: plugin "${plugin.id}" has no options`,
      );
    }
    return plugin.configure(partial as Partial<Record<string, unknown>>);
  });
}

/** The resolved options of every plugin that has any, keyed by id. */
export function pluginOptionsOf(plugins: readonly AnyPlugin[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const p of plugins) if (p.options !== undefined) out[p.id] = p.options;
  return out;
}
