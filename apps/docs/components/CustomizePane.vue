<script setup lang="ts">
/**
 * A sliding pane with the most-used theming controls. It styles every
 * `<sealpixel-editor>` on the page through custom properties and a preset
 * stylesheet, and prints the CSS that reproduces the result.
 */
import { computed, onMounted, reactive, ref, watch } from 'vue';

const open = ref(false);
const presets = [
  { id: 'graphite', label: 'Graphite', accent: '#ff6f4c', bg: '#161923' },
  { id: 'nocturne', label: 'Nocturne', accent: '#b48cff', bg: '#14122b' },
  { id: 'studio', label: 'Studio', accent: '#0f766e', bg: '#faf7f1' },
  { id: 'minimal', label: 'Minimal', accent: '#111111', bg: '#ffffff' },
  { id: 'high-contrast', label: 'High contrast', accent: '#ffff00', bg: '#000000' },
];
const state = reactive({
  preset: 'graphite',
  mode: 'auto' as 'dark' | 'light' | 'auto',
  accent: '',
  radius: 12,
  space: 8,
  fontSize: 14,
  locale: 'en',
  pill: false,
});

function onColor(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const ch = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * ch(n >> 16) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255);
  return l > 0.4 ? '#141414' : '#ffffff';
}

const vars = computed(() => {
  const out: Record<string, string> = {};
  if (state.accent) {
    const n = Number.parseInt(state.accent.slice(1), 16);
    out['--sealpixel-color-accent'] = state.accent;
    out['--sealpixel-color-accent-fg'] = onColor(state.accent);
    out['--sealpixel-color-accent-soft'] = `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, 0.16)`;
    out['--sealpixel-color-focus'] = state.accent;
  }
  if (state.radius !== 12) {
    out['--sealpixel-radius'] = `${state.radius}px`;
    out['--sealpixel-radius-sm'] = `${Math.round(state.radius * 0.66)}px`;
  }
  if (state.space !== 8) out['--sealpixel-space'] = `${state.space}px`;
  if (state.fontSize !== 14) out['--sealpixel-font-size'] = `${state.fontSize}px`;
  return out;
});

const css = computed(() => {
  const lines: string[] = [];
  if (state.preset !== 'graphite')
    lines.push(`@import '@sealpixel/ui/themes/${state.preset}.css';`, '');
  const entries = Object.entries(vars.value);
  if (entries.length) {
    lines.push('sealpixel-editor {');
    for (const [k, v] of entries) lines.push(`  ${k}: ${v};`);
    lines.push('}');
  }
  if (state.pill)
    lines.push('', 'sealpixel-editor::part(button) {', '  border-radius: 999px;', '}');
  return lines.join('\n').trim() || '/* Defaults. Move a control to see the CSS. */';
});

let presetStyle: HTMLStyleElement | null = null;
let partStyle: HTMLStyleElement | null = null;
const cache = new Map<string, string>();

async function apply(): Promise<void> {
  if (!presetStyle || !partStyle) return;
  if (state.preset === 'graphite') presetStyle.textContent = '';
  else {
    let text = cache.get(state.preset);
    if (!text) {
      text = await (await fetch(`/themes/${state.preset}.css`)).text();
      cache.set(state.preset, text);
    }
    presetStyle.textContent = text;
  }
  partStyle.textContent = state.pill ? 'sealpixel-editor::part(button){border-radius:999px}' : '';
  for (const el of document.querySelectorAll<HTMLElement & { locale: string }>(
    'sealpixel-editor',
  )) {
    el.removeAttribute('style');
    for (const [k, v] of Object.entries(vars.value)) el.style.setProperty(k, v);
    el.setAttribute('theme', state.mode);
    el.locale = state.locale;
  }
}

onMounted(() => {
  presetStyle = document.createElement('style');
  partStyle = document.createElement('style');
  document.head.append(presetStyle, partStyle);
  void apply();
});
watch(state, () => void apply());

function pick(id: string) {
  state.preset = id;
  state.accent = '';
  state.mode = id === 'studio' || id === 'minimal' ? 'light' : id === 'graphite' ? 'auto' : 'dark';
}
async function copy() {
  await navigator.clipboard.writeText(css.value);
}
</script>

<template>
  <ClientOnly>
    <button type="button" class="pane-toggle" :aria-expanded="open" aria-controls="customize-pane" @click="open = !open">
      <span aria-hidden="true">◐</span> {{ open ? 'Close' : 'Customize' }}
    </button>
    <aside id="customize-pane" class="pane" :class="{ open }" aria-label="Editor customization">
      <h3>Look and feel</h3>
      <p class="muted">Everything below is CSS on the host page. The editor's JavaScript is untouched.</p>

      <h4>Preset</h4>
      <div class="presets">
        <button
          v-for="p in presets"
          :key="p.id"
          type="button"
          class="preset"
          :style="{ '--a': p.accent, '--b': p.bg }"
          :aria-pressed="state.preset === p.id"
          @click="pick(p.id)"
        >
          {{ p.label }}
        </button>
      </div>

      <h4>Mode</h4>
      <div class="seg">
        <button v-for="m in ['dark', 'light', 'auto'] as const" :key="m" type="button" :aria-pressed="state.mode === m" @click="state.mode = m">{{ m }}</button>
      </div>

      <label class="field"><span>Accent</span><input type="color" :value="state.accent || presets.find((p) => p.id === state.preset)?.accent" @input="state.accent = ($event.target as HTMLInputElement).value" /></label>
      <label class="field"><span>Radius <output>{{ state.radius }}px</output></span><input type="range" min="0" max="24" v-model.number="state.radius" /></label>
      <label class="field"><span>Spacing <output>{{ state.space }}px</output></span><input type="range" min="4" max="14" v-model.number="state.space" /></label>
      <label class="field"><span>Font size <output>{{ state.fontSize }}px</output></span><input type="range" min="12" max="18" v-model.number="state.fontSize" /></label>
      <label class="field"><span>Language</span>
        <select v-model="state.locale">
          <option value="en">English</option><option value="de">Deutsch</option><option value="fr">Français</option>
          <option value="es">Español</option><option value="pt">Português</option><option value="ja">日本語</option>
        </select>
      </label>
      <label class="check"><input type="checkbox" v-model="state.pill" /> Pill buttons via <code>::part(button)</code></label>

      <div class="css">
        <div class="css-head"><strong>CSS</strong><button type="button" @click="copy">Copy</button></div>
        <pre>{{ css }}</pre>
      </div>
    </aside>
  </ClientOnly>
</template>

<style scoped>
.pane-toggle {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 60;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-radius: 999px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-brand-1);
  color: #fff;
  font: inherit;
  font-weight: 600;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
  cursor: pointer;
}
.pane {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(360px, 100vw);
  z-index: 55;
  background: var(--vp-c-bg);
  border-left: 1px solid var(--vp-c-divider);
  box-shadow: -20px 0 60px rgba(0, 0, 0, 0.25);
  padding: 20px 20px 90px;
  overflow: auto;
  transform: translateX(100%);
  transition: transform 220ms ease;
}
.pane.open {
  transform: none;
}
@media (prefers-reduced-motion: reduce) {
  .pane {
    transition: none;
  }
}
.pane h3 {
  margin: 0 0 4px;
  font-size: 18px;
}
.pane h4 {
  margin: 16px 0 8px;
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--vp-c-text-2);
}
.muted {
  color: var(--vp-c-text-2);
  font-size: 13px;
  margin: 0;
}
.presets {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}
.preset {
  display: grid;
  gap: 6px;
  padding: 10px;
  border-radius: 10px;
  border: 1px solid var(--vp-c-divider);
  background: var(--b);
  color: var(--vp-c-text-1);
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  mix-blend-mode: normal;
}
.preset {
  color: #888;
}
.preset::before {
  content: '';
  height: 6px;
  border-radius: 999px;
  background: var(--a);
}
.preset[aria-pressed='true'] {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}
.seg {
  display: inline-flex;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  overflow: hidden;
}
.seg button {
  border: 0;
  background: transparent;
  color: var(--vp-c-text-2);
  padding: 6px 12px;
  font: inherit;
  cursor: pointer;
  text-transform: capitalize;
}
.seg button[aria-pressed='true'] {
  background: var(--vp-c-default-soft);
  color: var(--vp-c-text-1);
}
.field {
  display: grid;
  gap: 4px;
  margin-top: 12px;
  font-size: 13px;
}
.field span {
  display: flex;
  justify-content: space-between;
  color: var(--vp-c-text-2);
}
.field input[type='color'] {
  width: 100%;
  height: 32px;
  padding: 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: transparent;
}
.field input[type='range'] {
  width: 100%;
  accent-color: var(--vp-c-brand-1);
}
.field select {
  font: inherit;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
}
.check {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 12px;
  font-size: 13px;
}
.css {
  margin-top: 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  overflow: hidden;
}
.css-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 10px;
  background: var(--vp-c-bg-soft);
  font-size: 13px;
}
.css-head button {
  font: inherit;
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  cursor: pointer;
}
.css pre {
  margin: 0;
  padding: 10px;
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg);
}
</style>
