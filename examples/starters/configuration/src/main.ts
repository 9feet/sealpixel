import '@sealpixel/element';
import { allPlugins } from '@sealpixel/element';

/**
 * One <sealpixel-editor>, three products. A configuration is attributes on the
 * element, a plugin subset and a pluginOptions map; nothing else changes.
 * The same pluginOptions belong on your server so it enforces what the UI hides.
 */
interface Configuration {
  label: string;
  attrs: Record<string, string>;
  /** Plugin ids to keep; `fill` has no UI and always stays. */
  plugins: string[] | null;
  pluginOptions: Record<string, unknown> | null;
}

const configurations: Record<string, Configuration> = {
  avatar: {
    label: 'Profile photo',
    attrs: {
      theme: 'light',
      locale: 'en',
      'active-tool': 'crop',
      'show-history': 'buttons',
      'show-export': 'never',
      'download-label': 'Save avatar',
    },
    plugins: ['crop', 'finetune'],
    pluginOptions: {
      crop: {
        shape: 'circle',
        reset: false,
        aspects: [{ label: 'crop.aspect.square', value: 1 }],
        defaultAspect: 1,
        rotation: false,
        flip: false,
        enforce: true,
      },
      finetune: { controls: ['brightness', 'contrast'] },
    },
  },
  studio: {
    label: 'Marketing studio',
    attrs: { theme: 'dark', locale: 'en', 'active-tool': 'filter', 'show-history': 'all' },
    plugins: null,
    pluginOptions: {
      filter: {
        presets: ['none', 'warm', 'cool', 'grayscale', 'sepia'],
        defaultStrength: 0.8,
        thumbnails: true,
      },
      resize: { max: { width: 2048, height: 2048 }, upscale: false, enforce: true },
    },
  },
  redaction: {
    label: 'Redaction desk',
    attrs: { theme: 'dark', locale: 'de', 'active-tool': 'redact', 'show-history': 'buttons' },
    plugins: ['redact', 'annotate', 'watermark'],
    pluginOptions: {
      redact: { modes: ['pixelate'], defaultMode: 'pixelate', defaultAmount: 18, enforce: true },
      annotate: {
        shapes: ['rect', 'arrow', 'text'],
        palette: ['#ffff00', '#ff3b30', '#ffffff'],
        defaultStroke: { color: '#ffff00', width: 6 },
        enforce: true,
      },
      watermark: {
        lock: true,
        defaults: {
          source: { kind: 'text', text: 'VERTRAULICH', font: 'font.roboto', color: [1, 1, 0, 1] },
          anchor: 'tc',
          opacity: 0.35,
          scale: 0.35,
        },
      },
    },
  },
};

type Editor = HTMLElement & {
  src: unknown;
  plugins: readonly { id: string }[] | null;
  pluginOptions: Record<string, unknown> | null;
};

const app = document.querySelector('#app') as HTMLElement;
app.innerHTML = `
  <div class="presets" role="group" aria-label="Configuration">
    ${Object.entries(configurations)
      .map(
        ([id, c]) =>
          `<button type="button" data-config="${id}" aria-pressed="false">${c.label}</button>`,
      )
      .join('')}
  </div>
  <sealpixel-editor></sealpixel-editor>
  <pre data-testid="config" aria-label="Current configuration"></pre>
`;
const editor = app.querySelector('sealpixel-editor') as Editor;
const out = app.querySelector('pre') as HTMLPreElement;
const ATTRS = [
  'theme',
  'locale',
  'active-tool',
  'show-history',
  'show-export',
  'show-download',
  'download-label',
];

function configure(id: string): void {
  const c = configurations[id] as Configuration;
  for (const name of ATTRS) {
    const value = c.attrs[name];
    if (value === undefined) editor.removeAttribute(name);
    else editor.setAttribute(name, value);
  }
  const keep = c.plugins ? new Set([...c.plugins, 'fill']) : null;
  // Every first-party plugin, not the editor's starting set: this product
  // offers a watermark, which a host has to register to get.
  editor.plugins = keep ? allPlugins.filter((p) => keep.has(p.id)) : allPlugins;
  editor.pluginOptions = c.pluginOptions;
  for (const b of app.querySelectorAll<HTMLButtonElement>('[data-config]')) {
    b.setAttribute('aria-pressed', String(b.dataset.config === id));
  }
  out.textContent = JSON.stringify(
    { attributes: c.attrs, plugins: c.plugins ?? 'all', pluginOptions: c.pluginOptions },
    null,
    2,
  );
}

for (const b of app.querySelectorAll<HTMLButtonElement>('[data-config]')) {
  b.addEventListener('click', () => configure(b.dataset.config as string));
}
configure('avatar');
editor.src = '/portrait.jpg';
