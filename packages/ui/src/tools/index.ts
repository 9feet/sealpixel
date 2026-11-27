import type { AnyPlugin } from '@sealpixel/core';
import type { UiTool } from '../tool.js';
import { annotateTool } from './annotate.js';
import { createAssistTool } from './assist.js';
import { cropTool } from './crop.js';
import { filterTool } from './filter.js';
import { finetuneCss, finetuneTool, opId } from './finetune.js';
import { frameTool } from './frame.js';
import { redactTool } from './redact.js';
import { resizeTool } from './resize.js';
import { stickerTool } from './sticker.js';
import { watermarkTool } from './watermark.js';

export {
  annotateTool,
  createAssistTool,
  cropTool,
  filterTool,
  finetuneCss,
  finetuneTool,
  opId,
  redactTool,
  resizeTool,
};

/** Built-in tools keyed by plugin id. Plugins may ship their own via `plugin.tool`. */
export const builtinTools: Readonly<Record<string, UiTool>> = {
  crop: cropTool,
  finetune: finetuneTool,
  filter: filterTool,
  redact: redactTool,
  annotate: annotateTool,
  sticker: stickerTool,
  frame: frameTool,
  watermark: watermarkTool,
  resize: resizeTool,
};

/** Tools for the given plugins, in stage order, skipping plugins without UI. */
export function toolsFor(
  plugins: readonly AnyPlugin[],
  extra: Record<string, UiTool> = {},
): UiTool[] {
  const order = [
    'crop',
    'finetune',
    'filter',
    'assist',
    'redact',
    'annotate',
    'sticker',
    'frame',
    'watermark',
    'resize',
  ];
  return [...plugins]
    .sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99))
    .map((p) => extra[p.id] ?? builtinTools[p.id])
    .filter((t): t is UiTool => t !== undefined);
}
