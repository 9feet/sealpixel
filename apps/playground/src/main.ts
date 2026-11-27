import '@sealpixel/element';
import { WorkerRenderer } from '@sealpixel/core';
import { createAssistTool, type SealpixelEditor } from '@sealpixel/element';
import { createPlateDetector } from '@sealpixel/plugin-assist/plates';
import { type AssistOptions, allPlugins } from '@sealpixel/plugins';
import { createInvertWasmPlugin } from '@sealpixel-examples/invert';
import { spotlightPlugin } from '@sealpixel-examples/spotlight';

const editor = document.getElementById('editor') as SealpixelEditor;

// A custom plugin list needs a matching worker: the example plugins join the first-party set.
const invert = createInvertWasmPlugin(() =>
  WebAssembly.compileStreaming(
    fetch(new URL('../../../examples/plugins/acme-invert/src/kernel.wasm', import.meta.url)),
  ),
);
editor.plugins = [...allPlugins, invert, spotlightPlugin];
editor.renderer = new WorkerRenderer(
  new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
);

// The assist tool runs the licence-plate detector by default. `predev` and
// `prebuild` put its runtime and model into public/, pinned by
// assist-assets.json; they load on the first detection, not on page load.
// `?detector=fake` swaps in a detector that proposes two fixed boxes, so the
// review flow can be tested without a model. `?detector=none` leaves the tool
// out. `?run=load` runs the detector on load, without the tool being selected;
// `?run=manual` only on request. `?assist-mode=pixelate|blur|mosaic` sets the
// mode of an accepted proposal; without it the redact default applies.
const PLATE_MODEL = {
  url: '/models/plate-384-888397b9.onnx',
  sha256: '888397b96d761c89db40bc9c305838e8652660f5e282c2cadebbe8d2951a77a8',
  inputSize: 384,
};
{
  const params = new URLSearchParams(location.search);
  const detector = params.get('detector');
  const assist: Partial<AssistOptions> = {};
  if (detector === 'fake') {
    editor.tools = {
      assist: createAssistTool({
        detect: async () => [
          { rect: { x: 0.1, y: 0.2, width: 0.3, height: 0.2 }, score: 0.9, label: 'fake' },
          { rect: { x: 0.55, y: 0.6, width: 0.3, height: 0.25 }, score: 0.75, label: 'fake' },
        ],
      }),
    };
  } else if (detector !== 'none') {
    editor.tools = {
      assist: createAssistTool(createPlateDetector({ inputSize: PLATE_MODEL.inputSize })),
    };
    assist.model = PLATE_MODEL;
    assist.wasmPaths = '/ort/1.27.0/';
  }
  const run = params.get('run');
  if (run === 'load' || run === 'manual') assist.run = run;
  const mode = params.get('assist-mode');
  if (mode === 'pixelate' || mode === 'blur' || mode === 'mosaic') assist.mode = mode;
  if (Object.keys(assist).length > 0) editor.pluginOptions = { assist };
  // `?crop-outside=allow` lets the crop frame leave the rotated image.
  if (params.get('crop-outside') === 'allow') {
    editor.pluginOptions = { ...editor.pluginOptions, crop: { outside: 'allow' } };
  }
}
const json = document.getElementById('json') as HTMLTextAreaElement;
const inspector = document.getElementById('inspector') as HTMLPreElement;
const status = document.getElementById('status') as HTMLSpanElement;
const file = document.getElementById('file') as HTMLInputElement;

const say = (text: string) => {
  status.textContent = text;
};

file.addEventListener('change', () => {
  const f = file.files?.[0];
  if (f) editor.src = f;
});

document.getElementById('load-fixture')?.addEventListener('click', async () => {
  const res = await fetch('/fixtures/landscape-120x80.png');
  editor.src = new File([await res.blob()], 'landscape.png', { type: 'image/png' });
});

// The demo's street photo of a police van; attribution in its ATTRIBUTION.md.
const PLATES_PHOTO = new URL('../../demo/public/fixtures/plates-4000x3000.jpg', import.meta.url);
document.getElementById('load-plates')?.addEventListener('click', async () => {
  const res = await fetch(PLATES_PHOTO);
  editor.src = new File([await res.blob()], 'plates.jpg', { type: 'image/jpeg' });
});

(document.getElementById('theme') as HTMLSelectElement).addEventListener('change', (e) => {
  editor.theme = (e.target as HTMLSelectElement).value as SealpixelEditor['theme'];
});
(document.getElementById('locale') as HTMLSelectElement).addEventListener('change', (e) => {
  const locale = (e.target as HTMLSelectElement).value;
  editor.locale = locale;
});

let suppress = false;
editor.addEventListener('sealpixel:change', (e) => {
  const detail = (e as CustomEvent).detail;
  if (!suppress) json.value = JSON.stringify(detail, null, 2);
  const key = storageKey();
  if (key) localStorage.setItem(key, JSON.stringify(detail));
  refreshInspector();
});
editor.addEventListener('sealpixel:load', (e) => {
  say(`loaded ${JSON.stringify((e as CustomEvent).detail)}`);
  const key = storageKey();
  const saved = key ? localStorage.getItem(key) : null;
  if (saved && confirmRestore()) {
    editor.setEditLog(JSON.parse(saved));
    say('state restored from localStorage');
  }
});
editor.addEventListener('sealpixel:error', (e) =>
  say(`error: ${String((e as CustomEvent).detail?.message ?? (e as CustomEvent).detail)}`),
);
editor.addEventListener('sealpixel:process', (e) => {
  const r = (e as CustomEvent).detail as { hash: string; width: number; height: number };
  say(`exported ${r.width}x${r.height} sha256 ${r.hash.slice(0, 12)}`);
});

document.getElementById('apply-json')?.addEventListener('click', () => {
  try {
    suppress = true;
    editor.setEditLog(JSON.parse(json.value));
    say('json applied');
  } catch (error) {
    say(`json error: ${(error as Error).message}`);
  } finally {
    suppress = false;
  }
});
document
  .getElementById('copy-json')
  ?.addEventListener('click', () => void navigator.clipboard.writeText(json.value));
document.getElementById('save-state')?.addEventListener('click', () => {
  const key = storageKey();
  if (key) {
    localStorage.setItem(key, JSON.stringify(editor.getEditLog()));
    say('state saved');
  }
});
document.getElementById('load-state')?.addEventListener('click', () => {
  const key = storageKey();
  const saved = key ? localStorage.getItem(key) : null;
  if (saved) {
    editor.setEditLog(JSON.parse(saved));
    say('state loaded');
  } else say('no saved state');
});

function storageKey(): string | null {
  const hash = editor.getSession().getState().source?.hash;
  return hash ? `sealpixel:state:${hash}` : null;
}

function confirmRestore(): boolean {
  return new URLSearchParams(location.search).get('restore') !== '0';
}

function refreshInspector(): void {
  const s = editor.getSession().getState();
  inspector.textContent = JSON.stringify(
    {
      status: s.status,
      resident: s.resident,
      version: s.version,
      previewVersion: s.preview?.version ?? null,
      previewSize: s.preview ? `${s.preview.image.width}x${s.preview.image.height}` : null,
      logicalOut: s.preview?.geometry.logicalOut ?? null,
      stages:
        s.preview?.geometry.stages.map(
          (st) =>
            `${st.name} ${st.actualIn.width}x${st.actualIn.height}->${st.actualOut.width}x${st.actualOut.height}`,
        ) ?? [],
    },
    null,
    2,
  );
}
editor.getSession().subscribe(refreshInspector);
