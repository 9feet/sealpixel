import { createAssetResolver, createEditorSession, type SessionState } from '@sealpixel/core';
import { defaultPlugins } from '@sealpixel/plugins';
import { useSealpixelSession } from '@sealpixel/react';
import { useState } from 'react';
import { PARITY_FIXTURE, RENDER_URL, renderOnEndpoint, SHARED_LOG } from '../shared.js';

/**
 * Renders the same log locally and on the server and shows both hashes. The
 * server render is the page's own request to the demo endpoint: the fixture's
 * id and `{ log, index }` from `getEditLog()`. The endpoint has the same file.
 */
export default function ParityDemo() {
  const { session, state } = useSealpixelSession({
    plugins: defaultPlugins,
    assets: createAssetResolver({ assets: defaultPlugins.flatMap((p) => p.assets ?? []) }),
  });
  const [local, setLocal] = useState('');
  const [remote, setRemote] = useState('');
  const [error, setError] = useState('');
  void createEditorSession;
  const load = async () => {
    const res = await fetch(PARITY_FIXTURE.url);
    await session.load(new Uint8Array(await res.arrayBuffer()), { editLog: SHARED_LOG });
  };
  const run = async () => {
    setError('');
    try {
      const a = await session.export({ output: { format: 'image/png' } });
      setLocal(a.hash);
      const { log, index } = session.getEditLog();
      const b = await renderOnEndpoint({
        image: PARITY_FIXTURE.id,
        editLog: log,
        upTo: index,
        output: { format: 'image/png' },
      });
      setRemote(b.hash);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="panel">
      <div className="row">
        <button type="button" onClick={load}>
          Load fixture with the shared log
        </button>
        <button
          type="button"
          data-action="parity"
          onClick={run}
          disabled={state.status !== 'ready'}
        >
          Render locally and on the server
        </button>
        <span>{describe(state)}</span>
      </div>
      <pre data-testid="hashes">{`local  ${local || '-'}\nserver ${remote || '-'}\n${local && remote ? (local === remote ? 'IDENTICAL' : 'DIFFERENT') : ''}`}</pre>
      {error ? <pre data-testid="error">{error}</pre> : null}
      <p>
        Server endpoint: <code>{RENDER_URL}</code>. Set <code>PUBLIC_SEALPIXEL_ENDPOINT</code> to
        the Function URL of the demo stack in <code>apps/demo/infra</code>.
      </p>
    </div>
  );
}

function describe(s: SessionState): string {
  return s.status === 'ready'
    ? `${s.source?.width}x${s.source?.height}, ${s.history.log.ops.length} ops`
    : s.status;
}
