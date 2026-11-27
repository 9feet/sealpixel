import '@sealpixel/element';
import type { ExportResult } from '@sealpixel/core';

const app = document.querySelector('#app') as HTMLElement;
app.innerHTML = `
  <sealpixel-editor theme="dark" locale="en"></sealpixel-editor>
  <output data-testid="processed">Press Download: the file name carries the SHA-256 of the result.</output>
`;
const editor = app.querySelector('sealpixel-editor') as HTMLElement & {
  src: unknown;
  defaultEditLog: unknown;
};
editor.defaultEditLog = {
  version: 1,
  source: { id: 'landscape', width: 120, height: 80 },
  plugins: { finetune: 1, filter: 1 },
  ops: [
    { type: 'finetune.set', id: 'shared-1', params: { contrast: 0.2, saturation: 0.3 } },
    { type: 'filter.set', id: 'shared-2', preset: 'warm', strength: 0.6 },
  ],
};
editor.addEventListener('sealpixel:process', (e) => {
  const r = (e as CustomEvent<ExportResult>).detail;
  (app.querySelector('output') as HTMLOutputElement).textContent =
    `exported ${r.width}x${r.height} sha256 ${r.hash}`;
});
editor.src = '/landscape.png';
