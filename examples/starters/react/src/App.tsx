import type { ExportResult } from '@sealpixel/core';
import { SealpixelEditor } from '@sealpixel/react';
import { useState } from 'react';

const initial = {
  version: 1,
  source: { id: 'landscape', width: 120, height: 80 },
  plugins: { finetune: 1, filter: 1 },
  ops: [
    { type: 'finetune.set', id: 'shared-1', params: { contrast: 0.2, saturation: 0.3 } },
    { type: 'filter.set', id: 'shared-2', preset: 'warm', strength: 0.6 },
  ],
};

export function App() {
  const [editLog, setEditLog] = useState<unknown>(initial);
  const [processed, setProcessed] = useState(
    'Press Download: the file name carries the SHA-256 of the result.',
  );
  return (
    <>
      <SealpixelEditor
        src="/landscape.png"
        theme="dark"
        editLog={editLog}
        onChange={(e) => setEditLog(e.detail)}
        onProcess={(e) => {
          const r = (e as CustomEvent<ExportResult>).detail;
          setProcessed(`exported ${r.width}x${r.height} sha256 ${r.hash}`);
        }}
      />
      <output data-testid="processed">{processed}</output>
    </>
  );
}
