import { manifestDefinition } from '@sealpixel/c2pa';
import type { EditorSession, SessionState, SourceDescriptor } from '@sealpixel/core';
import { defaultPlugins } from '@sealpixel/plugins';
import { SealpixelEditor } from '@sealpixel/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type EndpointRender, RENDER_URL, renderOnEndpoint, SERVER_SAMPLE } from '../shared.js';

/** The client limit the editor uses unless told otherwise, and the longest side of its working copy. */
const CLIENT_MEGAPIXEL_LIMIT = 16;
const WORKING_COPY_MAX_SIDE = 2048;

/**
 * What the page asks the endpoint for. The page shows the render scaled down
 * and offers it as a download, so it does not need the original's quality.
 * 0.85 instead of 0.9 keeps the download, which is most of the round trip,
 * noticeably smaller on a full edit of the 25 MP sample.
 */
const OUTPUT = { format: 'image/jpeg', quality: 0.85 } as const;

/**
 * What a new redaction starts with. The plugin's default of 12 source px is
 * sized for a phone photo; on this 25 MP original it draws cells a reader can
 * see through. 64 px is a cell, or a blur diameter, that covers a plate
 * character whole.
 */
const PLUGIN_OPTIONS = { redact: { defaultAmount: 64 } } as const;

/** Where a visitor drops the download to see the manifest. */
const VERIFY_URL = 'https://contentcredentials.org/verify';

const mp = (w: number, h: number) => (w * h) / 1e6;
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} kB`;
const mb = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`;
const fileSize = (bytes: number) => (bytes < 1e6 ? kb(bytes) : mb(bytes));
const ms = (value: number | undefined) => (value === undefined ? '–' : `${Math.round(value)} ms`);

/** What the working copy will measure, from the source and the editor's longest side. */
function workingCopySize(w: number, h: number): { width: number; height: number } {
  const scale = Math.min(1, WORKING_COPY_MAX_SIDE / Math.max(w, h));
  return { width: Math.round(w * scale), height: Math.round(h * scale) };
}

interface Stage {
  step: string;
  where: string;
  headline: string;
  detail: string;
  note: string;
  active: boolean;
}

/**
 * The working copy flow with its numbers shown as they happen: what the source is,
 * what the browser actually holds, how few bytes describe the edits, and what
 * the server made of them. The editor is the same one every other page uses —
 * the point here is the readout beside it, not the editor.
 *
 * The page loads one large sample from `/samples/`, and the demo endpoint has
 * the same file. The render step is the page's own code: it takes
 * `{ log, index }` from the editor's `getEditLog()` and sends them with the
 * sample's id. The request carries no image bytes, and the editor itself never
 * talks to a server here.
 */
export default function ServerRenderDemo() {
  const editorRef = useRef<HTMLElement | null>(null);
  const [state, setState] = useState<SessionState | null>(null);
  const [source, setSource] = useState<SourceDescriptor | null>(null);
  const [logBytes, setLogBytes] = useState(0);
  const [ops, setOps] = useState(0);
  const [logJson, setLogJson] = useState('');
  const [definitionJson, setDefinitionJson] = useState('');
  const [result, setResult] = useState<(EndpointRender & { url: string }) | null>(null);
  const [rendering, setRendering] = useState(false);
  const [failure, setFailure] = useState('');
  const sample = SERVER_SAMPLE;

  // The element owns its session; getSession() is public, so the readout can
  // follow the real state instead of inferring it from the events alone. The
  // subscription hangs off the node's own lifecycle rather than an effect, so
  // there is nothing to keep in step with a dependency list.
  const stopRef = useRef<(() => void) | null>(null);
  const attach = useCallback((node: HTMLElement | null) => {
    editorRef.current = node;
    stopRef.current?.();
    stopRef.current = null;
    if (!node) return;
    const withSession = node as HTMLElement & { getSession?: () => EditorSession };
    // The element creates its session on first render, which can be a frame away.
    window.setTimeout(() => {
      if (typeof withSession.getSession !== 'function') return;
      try {
        const session = withSession.getSession();
        setState(session.getState());
        stopRef.current = session.subscribe((s) => setState(s));
      } catch {
        // No session yet: the readout stays empty until one exists.
      }
    }, 0);
  }, []);

  useEffect(() => () => stopRef.current?.(), []);
  // The result image lives behind an object URL. Release it when it is replaced.
  useEffect(() => () => (result ? URL.revokeObjectURL(result.url) : undefined), [result]);

  const renderOnServer = async () => {
    const node = editorRef.current as (HTMLElement & { getSession?: () => EditorSession }) | null;
    if (!node || typeof node.getSession !== 'function') return;
    setFailure('');
    setRendering(true);
    try {
      const { log, index } = node.getSession().getEditLog();
      const rendered = await renderOnEndpoint({
        image: sample.id,
        editLog: log,
        upTo: index,
        output: OUTPUT,
        c2pa: true,
      });
      setResult({ ...rendered, url: URL.createObjectURL(rendered.blob) });
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setRendering(false);
    }
  };

  const resident = state?.resident ?? null;
  const preview = state?.preview?.image ?? null;
  const workingCopy = source ? workingCopySize(source.width, source.height) : null;

  const stages: Stage[] = [
    {
      step: '1',
      where: 'The source',
      headline: source
        ? `${source.width} × ${source.height}`
        : `${sample.width} × ${sample.height}`,
      detail: source
        ? `${mp(source.width, source.height).toFixed(1)} MP`
        : `${mp(sample.width, sample.height).toFixed(1)} MP, loading`,
      // The hash is optional on the descriptor: a source handed in by reference
      // carries one, a local file only gets it once the bytes are read.
      note: source
        ? source.hash
          ? `sha256 ${source.hash.slice(0, 12)}…`
          : (source.mimeType ?? 'loaded')
        : `Above ${CLIENT_MEGAPIXEL_LIMIT} MP the browser never keeps it`,
      active: source !== null,
    },
    {
      step: '2',
      where: 'In the browser',
      headline: preview
        ? `${preview.width} × ${preview.height}`
        : workingCopy
          ? `${workingCopy.width} × ${workingCopy.height}`
          : 'The working copy',
      detail: preview
        ? `${mp(preview.width, preview.height).toFixed(2)} MP working copy`
        : `Longest side ${WORKING_COPY_MAX_SIDE} px`,
      note:
        resident === null
          ? 'Every edit previews here'
          : resident
            ? 'Small enough to hold in full'
            : 'The original is not in memory',
      active: preview !== null,
    },
    {
      step: '3',
      where: 'Over the wire',
      headline: logBytes ? kb(logBytes) : 'The edit log',
      detail: ops === 0 ? 'Nothing edited yet' : ops === 1 ? '1 operation' : `${ops} operations`,
      note: 'Not an image. A typed list of changes',
      active: ops > 0,
    },
    {
      step: '4',
      where: 'On the server',
      headline: result ? `${result.width} × ${result.height}` : 'The render',
      detail: result
        ? `${mp(result.width, result.height).toFixed(1)} MP rendered, ${fileSize(result.blob.size)}`
        : 'Press Render on the server',
      note: result
        ? result.signed
          ? 'Signed: a C2PA manifest is in the file'
          : `sha256 ${result.hash.slice(0, 12)}…`
        : 'Full resolution, then signed',
      active: result !== null,
    },
  ];

  // The definition the signer puts into the file, built here from the same
  // log with @sealpixel/c2pa, so the page can show it beside the log. The
  // endpoint builds its own; the core writes the same text for the same log.
  // Only the latest call writes: an earlier one that resolves later, or one
  // from before a reload, is dropped.
  const describeSeq = useRef(0);
  const describe = async (log: unknown, index: number) => {
    const seq = ++describeSeq.current;
    let text = '';
    try {
      const { json } = await manifestDefinition({
        log,
        index,
        plugins: defaultPlugins,
        title: 'render.jpg',
      });
      text = JSON.stringify(JSON.parse(json), null, 2);
    } catch {
      text = '';
    }
    if (seq === describeSeq.current) setDefinitionJson(text);
  };
  const clearDefinition = () => {
    describeSeq.current++;
    setDefinitionJson('');
  };

  return (
    <div className="stack-lg">
      <ol className="stages" aria-label="What happens where">
        {stages.map((s) => (
          <li key={s.step} className={s.active ? 'stage is-active' : 'stage'}>
            <p className="stage-where">
              <span className="stage-step" aria-hidden="true">
                {s.step}
              </span>
              {s.where}
            </p>
            <p className="stage-headline" data-testid={`stage-${s.step}`}>
              {s.headline}
            </p>
            <p className="stage-detail">{s.detail}</p>
            <p className="stage-note">{s.note}</p>
          </li>
        ))}
      </ol>

      <p className="hint" data-testid="sample">
        The photo is <strong>{sample.title}</strong>, {sample.width} × {sample.height},{' '}
        {mp(sample.width, sample.height).toFixed(1)} MP, {mb(sample.bytes)}. That is above the{' '}
        {CLIENT_MEGAPIXEL_LIMIT} MP client limit, so the editor works on a working copy only: the
        browser decodes the original once and builds the working copy itself. Render on the server
        sends the edit log and the name of the photo. The endpoint has the same file and renders it
        at full resolution.
      </p>

      <SealpixelEditor
        ref={attach as never}
        className="editor"
        src={sample.url}
        pluginOptions={PLUGIN_OPTIONS}
        showDownload="never"
        onLoad={(e) => {
          // A reload clears what the previous load measured.
          setResult(null);
          setFailure('');
          setOps(0);
          setLogBytes(0);
          setLogJson('');
          clearDefinition();
          setSource(e.detail);
        }}
        onChange={(e) => {
          const log = e.detail.log as { ops?: unknown[] };
          const json = JSON.stringify(log, null, 2);
          setLogJson(json);
          setLogBytes(new TextEncoder().encode(JSON.stringify(log)).length);
          const count = Array.isArray(log.ops) ? log.ops.length : 0;
          setOps(count);
          if (count > 0) void describe(log, e.detail.index);
          else clearDefinition();
        }}
        onError={(e) => setFailure(e.detail.message)}
      />

      <div className="row">
        <button
          type="button"
          data-action="render"
          onClick={renderOnServer}
          disabled={state?.status !== 'ready' || rendering}
        >
          {rendering ? 'Rendering…' : 'Render on the server'}
        </button>
        <span className="hint">
          Sends the edit log and the photo's name to <code>{RENDER_URL}</code>.
        </span>
      </div>

      {failure ? (
        <p className="panel failure" role="alert" data-testid="failure">
          {failure}
        </p>
      ) : null}

      {result ? (
        <figure className="panel stack-lg" data-testid="result">
          <img
            src={result.url}
            alt="The server render"
            data-testid="result-image"
            style={{ maxWidth: '100%', height: 'auto' }}
          />
          <figcaption>
            <pre data-testid="result-meta">
              {[
                `${result.width} × ${result.height}, ${fileSize(result.blob.size)}, ${result.blob.type} at quality ${OUTPUT.quality}`,
                `sha256 ${result.hash}`,
                `check ${ms(result.timings['check'])} · decode ${ms(result.timings['decode'])} · render ${ms(result.timings['render'])} · encode ${ms(result.timings['encode'])} · total ${ms(result.timings['total'])}${result.signed ? ` · sign ${ms(result.timings['sign'])}` : ''} · round trip ${ms(result.timings['roundTrip'])}`,
                `The round trip is the total${result.signed ? ', the signing' : ''} plus the request and the download of the ${fileSize(result.blob.size)} file.`,
              ].join('\n')}
            </pre>
            <p className="row result-actions">
              <a
                className="button"
                href={result.url}
                download={`render-${result.hash.slice(0, 8)}.jpg`}
              >
                Download the render
              </a>
              {result.signed ? (
                <a className="button" href={VERIFY_URL} target="_blank" rel="noopener">
                  Open Content Credentials Verify
                </a>
              ) : null}
            </p>
            {result.signed ? (
              <p className="hint result-note" data-testid="c2pa">
                The file carries a C2PA manifest, signed by this endpoint with a test certificate:
                every redaction as an action with its region, the crop, and the original as the
                parent. Drop the download into Content Credentials Verify to read it; "Unrecognised
                signer" is expected there, a test certificate is on no trust list. The hash above is
                the render's: the manifest changes the bytes, not the pixels.
              </p>
            ) : result.signingFailed ? (
              <p className="hint result-note" data-testid="c2pa">
                This endpoint holds a signing key. The signing failed, so the file carries no C2PA
                manifest. The log of the endpoint has the cause.
              </p>
            ) : (
              <p className="hint result-note" data-testid="c2pa">
                This endpoint holds no signing key, so the file carries no C2PA manifest.
              </p>
            )}
          </figcaption>
        </figure>
      ) : null}

      <p className="hint" data-testid="attribution">
        Photo from Wikimedia Commons, dedicated to the public domain:{' '}
        <a href={sample.source}>{sample.title}</a> by {sample.author} (
        <a href={sample.licenseUrl}>{sample.license}</a>). See also{' '}
        <a href="/samples/ATTRIBUTION.md">ATTRIBUTION.md</a>.
      </p>

      {logJson ? (
        <details className="panel">
          <summary>The edit log, {kb(logBytes)} — what actually travels to the server</summary>
          <pre data-testid="log-json">{logJson}</pre>
        </details>
      ) : null}

      {definitionJson ? (
        <details className="panel">
          <summary>The C2PA manifest definition — what the signer puts into the file</summary>
          <p className="hint">
            Built in this page from the same edit log with <code>@sealpixel/c2pa</code>. The
            endpoint builds the same text and signs it with its key; Sealpixel never holds one.
          </p>
          <pre data-testid="definition-json">{definitionJson}</pre>
        </details>
      ) : null}
    </div>
  );
}
