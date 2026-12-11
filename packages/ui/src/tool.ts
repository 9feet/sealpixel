import type {
  AnyPlugin,
  Document,
  EditorSession,
  Geometry,
  Operation,
  SessionState,
} from '@sealpixel/core';
import type { TemplateResult } from 'lit';
import type { I18n } from './i18n.js';

/** Live view of the stage the tool draws onto. Image coordinates are preview pixels. */
export interface StageInfo {
  width: number;
  height: number;
  zoom: number;
  geometry: Geometry | null;
  /** Converts a client (viewport) point into preview image pixels. */
  toImage: (clientX: number, clientY: number) => { x: number; y: number };
  /**
   * The angle that the x axis of the screen has in the preview, in radians.
   * It is not zero when a tool shows the image before the crop and the crop
   * has a turn or a flip: the stage then turns the preview, so the picture
   * has the orientation of the output. A box with this rotation has its
   * sides along the screen axes.
   */
  axis: number;
  /** A vector on the screen as the vector it is in the preview. The length stays. */
  vector: (dx: number, dy: number) => [number, number];
}

export interface UiToolContext {
  session: EditorSession;
  state: SessionState;
  document: Document;
  dispatch: (op: Operation) => void;
  t: I18n['t'];
  stage: StageInfo;
  /**
   * Tier-A preview: apply a cheap CSS approximation to the stage while the
   * user drags. Cleared automatically when the next real preview lands.
   * `rotate` is in radians: the stage turns the picture about its centre at
   * the current zoom, and keeps that zoom when the turned preview lands, so
   * the render lands where the hint already is instead of jumping.
   */
  hint: (
    hint: {
      filter?: string;
      transform?: string;
      rotate?: number;
      /**
       * The point that a `rotate` turns about, in preview pixels. That point
       * of the image stays where it is on the stage when the render lands.
       * Without it, the turn is about the centre of the preview.
       */
      pivot?: { x: number; y: number };
    } | null,
  ) => void;
  /** Ask the host to re-render (for transient tool state). */
  refresh: () => void;
  /**
   * Asks the stage to animate the next preview into place instead of cutting
   * to it. For a tool whose whole job was to change the framing, the movement
   * is the only thing that tells the user the change landed. A gesture that
   * arrives first cancels it.
   */
  animateNextView: () => void;
  /**
   * Clips the preview on the stage to a CSS shape, or clears it with null.
   * Redact and annotate use it to show what the crop keeps: clipping takes
   * the removed pixels away, so the stage's own backdrop runs through the gap
   * instead of a painted rectangle standing in for it.
   */
  clipPreview: (clip: string | null) => void;
  /**
   * `narrow` below 48rem (phones): the panel is a bottom sheet with little
   * height, so tools should show one control at a time. `wide` otherwise.
   */
  layout: 'wide' | 'narrow';
  /** The resolved options of a registered plugin; undefined when it has none. */
  options: <T>(pluginId: string) => T | undefined;
  /**
   * Makes the tool that was active before this one the active tool. When there
   * was none, the first other tool becomes active.
   */
  leave: () => void;
}

export interface UiTool {
  /** Plugin id this tool belongs to. */
  id: string;
  icon: TemplateResult | string;
  /** i18n key. */
  label: string;
  panel: (ctx: UiToolContext) => TemplateResult;
  /** SVG content rendered inside the stage overlay, in image pixel coordinates. */
  overlay?: (ctx: UiToolContext) => TemplateResult;
  /** Called when the tool becomes active or inactive. */
  activate?: (ctx: UiToolContext) => void;
  deactivate?: (ctx: UiToolContext) => void;
  /**
   * Called once for every tool when a new source has loaded, active or not.
   * A tool that arrives later through `plugin.tool()` misses the call for the
   * source that is already loaded.
   */
  onSource?: (ctx: UiToolContext) => void;
  /** Count shown as a bubble on the toolbar button; null or 0 hides it. */
  badge?: (ctx: UiToolContext) => number | null;
  /**
   * Keys that act while the tool is active and the focus is in the editor,
   * outside a text field. A key is the `code` of the key, with `Mod+`, `Alt+`
   * and `Shift+` in front, in that order: `Enter`, `Shift+KeyX`,
   * `Mod+Alt+KeyL`. `Mod` is Cmd or Ctrl.
   */
  shortcuts?: Record<string, (ctx: UiToolContext) => void>;
  /**
   * A key that makes this tool the active one, written like a key of
   * `shortcuts`: `KeyC`. It acts while the focus is in the editor, outside a
   * text field and a menu.
   */
  hotkey?: string;
}

export type ToolFactory = (plugin: AnyPlugin) => UiTool;
