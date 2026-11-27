import type { ExportResult, SourceDescriptor } from '@sealpixel/core';
import { createAssistTool, defaultPlugins } from '@sealpixel/element';
import { createPlateDetector } from '@sealpixel/plugin-assist/plates';
import { type AssistRun, assistPlugin, type Detection, type Detector } from '@sealpixel/plugins';
import { SealpixelEditor } from '@sealpixel/react';
import { useMemo, useState } from 'react';

/** The photo, its size, and where the runtime and the model live. */
const PHOTO = '/fixtures/plates-4000x3000.jpg';
const MODEL = {
  url: '/models/plate-384-888397b9.onnx',
  sha256: '888397b96d761c89db40bc9c305838e8652660f5e282c2cadebbe8d2951a77a8',
  inputSize: 384,
};
const WASM_PATHS = '/ort/1.27.0/';
const MIN_SCORE = 0.6;
/** The editor's client limit: up to here the original stays in memory and the export is local. */
const CLIENT_MEGAPIXEL_LIMIT = 16;

/**
 * `?detector=fake` swaps the model for the one box it would find on this photo,
 * so the review flow can be tested without the runtime. `?run=select|manual`
 * passes through to the plugin; without it the detector runs as the photo
 * loads, which is what this page shows off.
 */
function readParams(): { fake: boolean; run: AssistRun } {
  const params = new URLSearchParams(window.location.search);
  const run = params.get('run');
  return {
    fake: params.get('detector') === 'fake',
    run: run === 'select' || run === 'manual' ? run : 'load',
  };
}

const FAKE_PLATE: Detection = {
  rect: { x: 0.2519, y: 0.6773, width: 0.0902, height: 0.036 },
  score: 0.95,
  label: 'plate',
};

interface Measured {
  found: number;
  kept: number;
  ms: number;
  fetched: boolean;
}

/** Wraps a detector so the readout sees what it found and how long it took. */
function measured(inner: Detector, onResult: (m: Measured) => void): Detector {
  return {
    async detect(image, ctx) {
      const t0 = performance.now();
      const found = await inner.detect(image, ctx);
      const fetched = performance
        .getEntriesByType('resource')
        .some((e) => e.name.includes('/ort/') || e.name.includes('/models/'));
      onResult({
        found: found.length,
        kept: found.filter((d) => d.score >= ctx.options.minScore).length,
        ms: performance.now() - t0,
        fetched,
      });
      return found;
    },
  };
}

const mp = (w: number, h: number) => (w * h) / 1e6;
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} kB`;

interface Stage {
  step: string;
  where: string;
  headline: string;
  detail: string;
  note: string;
  active: boolean;
}

/**
 * Assisted redaction with the numbers beside it: the photo, what the detector
 * proposed and what it cost, what was accepted, and the local export. Nothing
 * on this page talks to a server; the runtime and the model are fetched from
 * this origin when the Assist tool is first selected.
 */
export default function AssistDemo() {
  const { fake, run } = useMemo(readParams, []);
  const [source, setSource] = useState<SourceDescriptor | null>(null);
  const [detection, setDetection] = useState<Measured | null>(null);
  const [accepted, setAccepted] = useState(0);
  const [logBytes, setLogBytes] = useState(0);
  const [logJson, setLogJson] = useState('');
  const [result, setResult] = useState<ExportResult | null>(null);
  const [failure, setFailure] = useState('');

  // Plugins and tools are element properties; keep them stable across renders.
  const plugins = useMemo(() => [...defaultPlugins, assistPlugin], []);
  const tools = useMemo(() => {
    const inner: Detector = fake
      ? { detect: async () => [FAKE_PLATE] }
      : createPlateDetector({ inputSize: MODEL.inputSize });
    return { assist: createAssistTool(measured(inner, setDetection)) };
  }, [fake]);
  const pluginOptions = useMemo(
    () => ({
      // Mosaic never reads the covered pixels, so an accepted plate cannot be
      // recovered from the export. Pixelate and blur can be.
      assist: {
        model: MODEL,
        wasmPaths: WASM_PATHS,
        minScore: MIN_SCORE,
        run,
        mode: 'mosaic' as const,
        amount: 24,
        padding: 0,
      },
    }),
    [run],
  );

  const stages: Stage[] = [
    {
      step: '1',
      where: 'The photo',
      headline: source ? `${source.width} × ${source.height}` : 'Loading',
      detail: source ? `${mp(source.width, source.height).toFixed(1)} MP, in this tab` : '',
      note: `Below ${CLIENT_MEGAPIXEL_LIMIT} MP the original stays in memory`,
      active: source !== null,
    },
    {
      step: '2',
      where: 'Proposed',
      headline: detection
        ? `${detection.kept} ${detection.kept === 1 ? 'plate' : 'plates'}`
        : 'Nothing yet',
      detail: detection
        ? `${detection.found} found, ${detection.kept} at or above ${MIN_SCORE}, ${Math.round(detection.ms)} ms`
        : run === 'load'
          ? 'Runs as the photo loads'
          : 'Select the Assist tool',
      note: detection
        ? fake
          ? 'Fake detector, no runtime'
          : detection.fetched
            ? `Runtime and ${MODEL.inputSize} px model fetched on first use`
            : 'Already resident'
        : 'Nothing has been fetched yet',
      active: detection !== null,
    },
    {
      step: '3',
      where: 'Accepted',
      headline: accepted === 0 ? 'None' : `${accepted} ${accepted === 1 ? 'region' : 'regions'}`,
      detail: logBytes ? `${kb(logBytes)} of edit log` : 'Accept a proposal on the stage',
      note: 'Each one an ordinary redact.add — nothing about a model in the log',
      active: accepted > 0,
    },
    {
      step: '4',
      where: 'Exported',
      headline: result ? `${result.width} × ${result.height}` : 'The render',
      detail: result
        ? `${mp(result.width, result.height).toFixed(1)} MP, in this browser`
        : 'Press Download',
      note: result
        ? `sha256 ${result.hash.slice(0, 12)}…`
        : 'Full resolution, from the original, no server',
      active: result !== null,
    },
  ];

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

      <p className="hint">
        The detector runs as soon as the photo is in: the page fetches the runtime and the model,
        runs it on the working copy, and the count lands on the <strong>Assist</strong> button.
        Select the tool to see what it found as dashed boxes: accept, reject or move each one. An
        accepted box is a plain redaction; Download renders the original at full resolution in this
        browser. Above {CLIENT_MEGAPIXEL_LIMIT} MP there is no local export — that is where the
        SDK&apos;s server render takes over, and this page does not use it.
      </p>

      <SealpixelEditor
        className="editor"
        src={PHOTO}
        plugins={plugins}
        tools={tools}
        pluginOptions={pluginOptions}
        showExport="never"
        onLoad={(e) => {
          setSource(e.detail);
          setDetection(null);
          setAccepted(0);
          setLogBytes(0);
          setLogJson('');
          setResult(null);
          setFailure('');
        }}
        onChange={(e) => {
          const log = e.detail.log as { ops?: { type?: string }[] };
          const ops = Array.isArray(log.ops) ? log.ops : [];
          setAccepted(ops.filter((op) => op.type === 'redact.add').length);
          setLogBytes(new TextEncoder().encode(JSON.stringify(log)).length);
          setLogJson(JSON.stringify(log, null, 2));
        }}
        onProcess={(e) => setResult(e.detail)}
        onError={(e) => setFailure(e.detail.message)}
      />

      {failure ? (
        <p className="panel failure" role="alert" data-testid="failure">
          {failure}
        </p>
      ) : null}

      {logJson ? (
        <details className="panel">
          <summary>The edit log, {kb(logBytes)} — the accepted proposals, and nothing else</summary>
          <pre data-testid="log-json">{logJson}</pre>
        </details>
      ) : null}
    </div>
  );
}
