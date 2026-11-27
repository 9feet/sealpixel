import { SealpixelEditor } from '@sealpixel/react';
import { useState } from 'react';
import { fixtureFile, SHARED_LOG } from '../shared.js';

/** Controlled mode: the host owns the log; the editor re-derives everything from it. */
export default function ReactDemo() {
  const [src, setSrc] = useState<File | null>(null);
  const [log, setLog] = useState<{ log: unknown; index: number } | null>(null);
  const [processed, setProcessed] = useState<string>('');
  return (
    <>
      <div className="panel row" data-testid="host">
        <button type="button" onClick={async () => setSrc(await fixtureFile())}>
          Load fixture
        </button>
        <button
          type="button"
          data-action="host-set"
          onClick={() =>
            setLog({
              log: {
                ...SHARED_LOG,
                source: (log?.log as { source: unknown })?.source ?? SHARED_LOG.source,
              },
              index: 2,
            })
          }
          disabled={!log}
        >
          Set shared log from host
        </button>
        <button
          type="button"
          data-action="host-undo"
          onClick={() => log && setLog({ ...log, index: Math.max(0, log.index - 1) })}
          disabled={!log}
        >
          Host undo
        </button>
        <span data-testid="index">
          index {log?.index ?? '-'} / {(log?.log as { ops?: unknown[] })?.ops?.length ?? '-'}
        </span>
        <span data-testid="processed">{processed}</span>
      </div>
      <SealpixelEditor
        className="editor"
        src={src}
        editLog={log ?? undefined}
        pluginOptions={{ filter: { presets: ['grayscale', 'sepia', 'warm'] } }}
        onChange={(e) => setLog(e.detail)}
        onProcess={(e) =>
          setProcessed(
            `exported ${e.detail.width}x${e.detail.height} ${e.detail.hash.slice(0, 12)}`,
          )
        }
        theme="dark"
      />
    </>
  );
}
