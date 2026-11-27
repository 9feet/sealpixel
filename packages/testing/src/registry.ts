import { type AnyPlugin, createRegistry, type Registry } from '@sealpixel/core';
import { allPlugins } from '@sealpixel/plugins';
import { invertWasmPlugin } from '@sealpixel-examples/invert';
import { spotlightPlugin } from '@sealpixel-examples/spotlight';

/**
 * Every first-party plugin plus the example plugins, so goldens cover the ones
 * outside the editor's default set and third-party kernels too.
 */
export const testPlugins: readonly AnyPlugin[] = [...allPlugins, invertWasmPlugin, spotlightPlugin];

/** Registry with every first-party plugin and the examples, shared by all golden runners. */
export const defaultRegistry: Registry = createRegistry(testPlugins);
