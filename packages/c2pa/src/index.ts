import {
  type AnyPlugin,
  compileCorePlan,
  configurePlugins,
  createRegistry,
  type EditLog,
  type PluginOptionsMap,
  type Registry,
  type RenderManifest,
  SealpixelError,
} from '@sealpixel/core';
import { type LoadOptions, loadSealpixelWasm, type SealpixelWasm } from '@sealpixel/wasm';

/**
 * The C2PA manifest definition of a render: the edit log's actions in the
 * vocabulary of the C2PA 2.2 specification, with the redacted regions in
 * percent of the output, as JSON that `c2patool --manifest` and the c2pa-rs
 * `Builder` accept as it is.
 *
 * Sealpixel does not sign. The host's product is the claim generator: it adds
 * its `claim_generator_info`, attaches the original as the `parentOf`
 * ingredient, for which the Builder adds `c2pa.opened`, and the placed assets
 * as `componentOf` ingredients, and signs with its own key. The definition
 * names what happened to the pixels and which software did it.
 */
export interface DefinitionOptions {
  /** The edit log, as `getEditLog().log` returns it. Untrusted: it is parsed. */
  log: unknown;
  /** The ops to describe: `ops[0..index)`. Default: every op. */
  index?: number;
  /** The plugins that interpret the log, as the editor and the renderer had them. */
  plugins: readonly AnyPlugin[];
  /** `{ pluginId: partialOptions }`, as `createRenderer` takes them. */
  pluginOptions?: PluginOptionsMap;
  /** The title of the signed asset. */
  title?: string;
  /** The renderer, recorded as the `softwareAgent` of every action. Default: this core's name and version. */
  softwareAgent?: { name: string; version?: string };
  /** The default `digitalSourceType`. Default: IPTC's `humanEdits`. */
  digitalSourceType?: string;
  /**
   * Overrides by plugin name (`redact`, `annotate`, `crop`, `fill`,
   * `finetune`, `filter`, `sticker`, `frame`, `watermark`, `resize`, or a
   * kernel's name) or by stage kind (`color` covers finetune and filter), for
   * stages the host configured rather than a person chose: the conformance
   * rubric calls a resize to a configured size `algorithmicallyEnhanced`.
   */
  digitalSourceTypeByStage?: Record<string, string>;
  /** Titles of the assets the log places, by asset id, for the descriptions. */
  assets?: Record<string, { title: string; format?: string }>;
  /** A loaded core, or how to load one. */
  wasm?: SealpixelWasm | LoadOptions;
}

/** A manifest definition: an object for `JSON.stringify`, or `json` as the core wrote it, with sorted keys. */
export interface ManifestDefinition {
  definition: Record<string, unknown>;
  json: string;
}

/** The input the core takes: mirrors `sealpixel_core::c2pa::DefinitionInput`. */
interface CoreInput {
  title?: string;
  softwareAgent?: { name: string; version?: string };
  digitalSourceType?: string;
  digitalSourceTypeByStage?: Record<string, string>;
  kernels?: { name: string; order: number }[];
  assets?: Record<string, { title: string; format?: string }>;
}

/**
 * Builds the manifest definition of `ops[0..index)` of `log`. The mapping
 * lives in the core and is the same in the native CLI (`sealpixel render
 * --c2pa`): the plan, which is the folded log, decides the actions; a stage
 * from a plugin kernel outside the core is `c2pa.edited` with the plugin's
 * name; a redact region passes through the crop into output coordinates.
 */
export async function manifestDefinition(options: DefinitionOptions): Promise<ManifestDefinition> {
  return definitionWith(
    createRegistry(configurePlugins(options.plugins, options.pluginOptions)),
    options,
  );
}

async function definitionWith(
  registry: Registry,
  options: DefinitionOptions,
): Promise<ManifestDefinition> {
  const wasm = isLoaded(options.wasm) ? options.wasm : await loadSealpixelWasm(options.wasm);
  const log: EditLog = registry.parseEditLog(options.log);
  const index = options.index ?? log.ops.length;
  if (!Number.isInteger(index) || index < 0 || index > log.ops.length) {
    throw new SealpixelError(
      'INVALID_REQUEST',
      `index must be an integer from 0 to ${log.ops.length}, got ${index}`,
    );
  }
  // The core stages in their order, with the kernels that run between them
  // named separately: the definition lists both, sorted by order.
  const { coreStages, kernels } = compileCorePlan(log, registry, index);
  const corePlan = {
    version: 1,
    source: { width: log.source.width, height: log.source.height },
    bufferScale: 1,
    stages: coreStages,
  };
  const input: CoreInput = {
    ...(options.title === undefined ? {} : { title: options.title }),
    softwareAgent: options.softwareAgent ?? {
      name: 'sealpixel',
      version: wasm.identity().version,
    },
    ...(options.digitalSourceType === undefined
      ? {}
      : { digitalSourceType: options.digitalSourceType }),
    ...(options.digitalSourceTypeByStage === undefined
      ? {}
      : { digitalSourceTypeByStage: options.digitalSourceTypeByStage }),
    ...(kernels.length === 0 ? {} : { kernels }),
    ...(options.assets === undefined ? {} : { assets: options.assets }),
  };
  let json: string;
  try {
    json = wasm.manifestDefinition(JSON.stringify(corePlan), JSON.stringify(input));
  } catch (error) {
    throw SealpixelError.from(error);
  }
  return { definition: JSON.parse(json) as Record<string, unknown>, json };
}

/**
 * The definition for a render manifest, which carries the log, the index and
 * the plugin versions of a finished render. The plugins must be the ones the
 * render used.
 */
export async function manifestDefinitionFor(
  manifest: RenderManifest,
  options: Omit<DefinitionOptions, 'log' | 'index'>,
): Promise<ManifestDefinition> {
  if (manifest.editLog === undefined) {
    throw new SealpixelError('INVALID_REQUEST', 'the render manifest carries no edit log');
  }
  const registry = createRegistry(configurePlugins(options.plugins, options.pluginOptions));
  const versions = registry.pluginVersions();
  const differing = [...new Set([...Object.keys(versions), ...Object.keys(manifest.plugins)])]
    .sort()
    .filter((id) => versions[id] !== manifest.plugins[id]);
  if (differing.length > 0) {
    throw new SealpixelError(
      'INVALID_REQUEST',
      `the plugins differ from the ones the render used: ${differing.join(', ')}`,
    );
  }
  return definitionWith(registry, {
    ...options,
    log: manifest.editLog.log,
    index: manifest.editLog.index,
    ...(options.softwareAgent === undefined
      ? {
          softwareAgent: {
            name: 'sealpixel',
            version: manifest.renderer.version,
          },
        }
      : {}),
  });
}

function isLoaded(wasm: SealpixelWasm | LoadOptions | undefined): wasm is SealpixelWasm {
  return wasm !== undefined && typeof (wasm as SealpixelWasm).manifestDefinition === 'function';
}
