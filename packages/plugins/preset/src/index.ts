import type { AnyPlugin } from '@sealpixel/core';
import { annotatePlugin } from '@sealpixel/plugin-annotate';
import { assistPlugin } from '@sealpixel/plugin-assist';
import { cropPlugin } from '@sealpixel/plugin-crop';
import { fillPlugin } from '@sealpixel/plugin-fill';
import { filterPlugin } from '@sealpixel/plugin-filter';
import { finetunePlugin } from '@sealpixel/plugin-finetune';
import { framePlugin } from '@sealpixel/plugin-frame';
import { redactPlugin } from '@sealpixel/plugin-redact';
import { resizePlugin } from '@sealpixel/plugin-resize';

export * from '@sealpixel/plugin-annotate';
export * from '@sealpixel/plugin-assist';
export * from '@sealpixel/plugin-crop';
export * from '@sealpixel/plugin-fill';
export * from '@sealpixel/plugin-filter';
export * from '@sealpixel/plugin-finetune';
export * from '@sealpixel/plugin-frame';
export * from '@sealpixel/plugin-redact';
export * from '@sealpixel/plugin-resize';
export * from '@sealpixel/plugin-sticker';
export * from '@sealpixel/plugin-watermark';

import { stickerPlugin } from '@sealpixel/plugin-sticker';
import { watermarkPlugin } from '@sealpixel/plugin-watermark';

export {
  annotatePlugin,
  assistPlugin,
  cropPlugin,
  fillPlugin,
  filterPlugin,
  finetunePlugin,
  redactPlugin,
  resizePlugin,
};

/**
 * The plugins a plain editor starts with.
 *
 * Sticker and watermark are published and supported but not in this set: add
 * `stickerPlugin` or `watermarkPlugin` to `plugins` to switch them on. The
 * array order does not matter, the registry sorts by each plugin's declared
 * stage, and the default UI supplies the matching tool.
 *
 * Assist is not in the set either: it is an opt-in like the two above, and it
 * shows a button only when the host also installs a tool with a detector.
 */
export const defaultPlugins: readonly AnyPlugin[] = [
  finetunePlugin,
  filterPlugin,
  redactPlugin,
  annotatePlugin,
  cropPlugin,
  fillPlugin,
  framePlugin,
  resizePlugin,
];

/**
 * Every first-party plugin, including the ones outside `defaultPlugins`. A
 * client and a server must register the same set, so this is the list to reach
 * for when a host wants all of them rather than the starting set.
 */
export const allPlugins: readonly AnyPlugin[] = [
  ...defaultPlugins,
  stickerPlugin,
  watermarkPlugin,
  assistPlugin,
];

/**
 * The plugins a renderer has to know: those that declare operations. A plugin
 * without operations — `assist` — never puts anything into the log and never
 * plans a stage, so a worker built for `defaultPlugins` renders a session that
 * also registers it. `createDefaultRenderer` compares plugin lists through
 * this, so adding such a plugin does not cost a host the bundled worker.
 */
export function renderingPlugins(plugins: readonly AnyPlugin[]): AnyPlugin[] {
  return plugins.filter((p) => p.operations.length > 0);
}
