import { createRegistry, readEmbeddedState } from '@sealpixel/core';
import { defaultPlugins } from '@sealpixel/plugins';
import { SealpixelEditor } from '@sealpixel/react';
import { useRef, useState } from 'react';

/** Drop an original plus a saved edit log, or an export with an embedded log, and keep editing. */
export default function ResumeDemo() {
  const [src, setSrc] = useState<File | null>(null);
  const [saved, setSaved] = useState<unknown>(undefined);
  const [status, setStatus] = useState('');
  const editorRef = useRef<{
    getEditLog: () => unknown;
    download: (o: { embedEditLog: boolean }) => Promise<unknown>;
  } | null>(null);
  const registry = createRegistry(defaultPlugins);
  const onJson = async (file: File) => {
    setSaved(JSON.parse(await file.text()));
    setStatus('state loaded; now choose the original image');
  };
  const onExported = async (file: File) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const state = readEmbeddedState(bytes, registry);
    if (!state) {
      setStatus('that file carries no embedded edit log');
      return;
    }
    setSaved(state);
    setStatus(
      `embedded log with ${state.log.ops.length} ops at index ${state.index}; now choose the original image`,
    );
  };
  return (
    <>
      <div className="panel row">
        <label>
          Saved state (JSON){' '}
          <input
            type="file"
            accept="application/json"
            onChange={(e) => e.target.files?.[0] && onJson(e.target.files[0])}
          />
        </label>
        <label>
          Export with embedded log{' '}
          <input
            type="file"
            accept="image/*"
            onChange={(e) => e.target.files?.[0] && onExported(e.target.files[0])}
          />
        </label>
        <label>
          Original image{' '}
          <input
            type="file"
            accept="image/*"
            onChange={(e) => setSrc(e.target.files?.[0] ?? null)}
          />
        </label>
        <button
          type="button"
          onClick={() =>
            navigator.clipboard.writeText(JSON.stringify(editorRef.current?.getEditLog()))
          }
        >
          Copy state JSON
        </button>
        <button type="button" onClick={() => editorRef.current?.download({ embedEditLog: true })}>
          Download with embedded log
        </button>
        <span data-testid="status">{status}</span>
      </div>
      <SealpixelEditor
        ref={editorRef as never}
        className="editor"
        src={src}
        defaultEditLog={saved}
        onError={(e) => setStatus(`error: ${e.detail.message}`)}
      />
    </>
  );
}
