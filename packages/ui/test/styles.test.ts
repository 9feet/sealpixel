import type { CSSResultGroup } from 'lit';
import { describe, expect, it } from 'vitest';
import { SealpixelButton } from '../src/components/sealpixel-button.js';
import { SealpixelEditor } from '../src/components/sealpixel-editor.js';
import { SealpixelNav } from '../src/components/sealpixel-nav.js';
import { SealpixelSlider } from '../src/components/sealpixel-slider.js';
import { SealpixelStage } from '../src/components/sealpixel-stage.js';
import { SealpixelStepper } from '../src/components/sealpixel-stepper.js';
import { SealpixelToolbar } from '../src/components/sealpixel-toolbar.js';

const cssText = (styles: CSSResultGroup | undefined): string[] =>
  styles === undefined
    ? []
    : Array.isArray(styles)
      ? styles.flatMap((s) => cssText(s as CSSResultGroup))
      : [String((styles as { cssText: string }).cssText)];

/**
 * Returns the offset of the first brace that closes nothing, or of the end
 * when a brace stays open; null when the braces balance. A browser drops the
 * rule after a stray `}`, so one extra brace hides a whole rule.
 */
function unbalancedBrace(css: string): number | null {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (c) => ' '.repeat(c.length));
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth < 0) return i;
  }
  return depth === 0 ? null : text.length;
}

describe('component styles', () => {
  const components = {
    SealpixelButton,
    SealpixelEditor,
    SealpixelNav,
    SealpixelSlider,
    SealpixelStage,
    SealpixelStepper,
    SealpixelToolbar,
  };
  for (const [name, component] of Object.entries(components)) {
    it(`${name} has balanced braces, so no rule is dropped`, () => {
      const sheets = cssText(component.styles);
      expect(sheets.length).toBeGreaterThan(0);
      for (const css of sheets) {
        const at = unbalancedBrace(css);
        expect(at === null ? null : css.slice(Math.max(0, (at ?? 0) - 80), (at ?? 0) + 40)).toBe(
          null,
        );
      }
    });
  }
});
