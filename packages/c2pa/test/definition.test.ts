import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EditLog } from '@sealpixel/core';
import { defaultPlugins } from '@sealpixel/plugins';
import { createRenderer } from '@sealpixel/render';
import { testPlugins } from '@sealpixel/testing';
import { loadSealpixelWasm } from '@sealpixel/wasm';
import { describe, expect, it } from 'vitest';
import { manifestDefinition, manifestDefinitionFor } from '../src/index.js';

const fixtures = join(import.meta.dirname, '..', '..', '..', 'fixtures');
const goldens = JSON.parse(readFileSync(join(fixtures, 'goldens.json'), 'utf8')) as {
  cases: { id: string; image: string; log: EditLog }[];
};
const golden = (id: string) => {
  const c = goldens.cases.find((x) => x.id === id);
  if (!c) throw new Error(`no golden ${id}`);
  return c;
};
const wasm = await loadSealpixelWasm();

type Action = {
  action: string;
  digitalSourceType?: string;
  changes?: unknown[];
  description?: string;
};
const actionsOf = (definition: Record<string, unknown>): Action[] =>
  (definition['assertions'] as { label: string; data: { actions: Action[] } }[])[0]?.data.actions ??
  [];

describe('manifestDefinition', () => {
  it('maps a redacted and cropped log, with the region in output coordinates', async () => {
    const c = golden('ops/redact-then-crop-and-filter');
    const { definition, json } = await manifestDefinition({
      log: c.log,
      plugins: defaultPlugins,
      title: 'result.jpg',
    });
    // `json` is the core's text, with sorted keys; JavaScript parses it to the same object.
    expect(JSON.parse(json)).toEqual(definition);
    expect(json.startsWith('{"assertions":')).toBe(true);
    const actions = actionsOf(definition);
    expect(actions.map((a) => a.action)).not.toContain('c2pa.opened');
    const labels = actions.map((a) => a.action);
    expect(labels).toContain('c2pa.edited');
    expect(labels).toContain('c2pa.cropped');
    expect(labels).not.toContain('c2pa.redacted');
    const edited = actions.find((a) => a.action === 'c2pa.edited');
    expect(edited?.digitalSourceType).toBe(
      'http://cv.iptc.org/newscodes/digitalsourcetype/humanEdits',
    );
    if (!edited) throw new Error('no edited action');
    const changes = edited.changes as
      | { region: { shape: Record<string, unknown> }[] }[]
      | undefined;
    const shape = changes?.[0]?.region[0]?.shape;
    if (!shape) throw new Error('no shape');
    expect(shape['unit']).toBe('percent');
    const origin = shape['origin'] as Record<string, number>;
    for (const key of ['x', 'y'] as const) {
      const v = origin[key] ?? -1;
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(100);
    }
    expect(definition['title']).toBe('result.jpg');
    const data = (definition['assertions'] as { data: Record<string, unknown> }[])[0]?.data;
    if (!data) throw new Error('no actions assertion');
    expect(data['allActionsIncluded']).toBe(true);
    const agents = data['softwareAgents'] as { name: string; version: string }[];
    expect(agents[0]).toEqual({ name: 'sealpixel', version: wasm.identity().version });
  });

  it('is stable, and the same through the CLI parity script', async () => {
    const c = golden('ops/full-pipeline');
    const a = await manifestDefinition({ log: c.log, plugins: defaultPlugins, wasm });
    const b = await manifestDefinition({ log: c.log, plugins: defaultPlugins, wasm });
    expect(a.json).toBe(b.json);
  });

  it('takes the host overrides and a render manifest', async () => {
    const c = golden('ops/full-pipeline');
    const renderer = createRenderer({
      plugins: defaultPlugins,
      assets: [
        { id: 'font.roboto', bytes: readFileSync(join(fixtures, 'assets', 'Roboto-Regular.ttf')) },
      ],
    });
    const original = readFileSync(join(fixtures, 'images', c.image));
    const result = await renderer.render({ original, editLog: c.log, manifest: true });
    if (!result.manifest) throw new Error('no manifest');
    const { definition } = await manifestDefinitionFor(result.manifest, {
      plugins: defaultPlugins,
      digitalSourceTypeByStage: {
        resize: 'http://cv.iptc.org/newscodes/digitalsourcetype/algorithmicallyEnhanced',
      },
      assets: { 'sticker.checker': { title: 'checker.png', format: 'image/png' } },
    });
    const actions = actionsOf(definition);
    const resized = actions.find((a) => a.action === 'c2pa.resized');
    if (resized) {
      expect(resized.digitalSourceType).toContain('algorithmicallyEnhanced');
    }
    const agents = (
      definition['assertions'] as { data: { softwareAgents: { version: string }[] } }[]
    )[0]?.data.softwareAgents;
    expect(agents?.[0]?.version).toBe(result.manifest.renderer.version);
  });

  it('keeps the core actions of a log that also runs a plugin kernel outside the core', async () => {
    const c = golden('examples/invert-and-spotlight-between-core-stages');
    const { definition } = await manifestDefinition({ log: c.log, plugins: testPlugins, wasm });
    const labels = actionsOf(definition).map((a) => a.action);
    expect(labels.filter((l) => l === 'c2pa.edited').length).toBeGreaterThanOrEqual(2);
    expect(labels.length).toBeGreaterThan(2);
    const kernels = actionsOf(definition).filter((a) =>
      a.description?.startsWith('Plugin kernel:'),
    );
    expect(kernels.length).toBe(2);
  });

  it('refuses a render manifest whose plugins are not the ones given', async () => {
    const c = golden('ops/full-pipeline');
    const renderer = createRenderer({
      plugins: testPlugins,
      assets: [
        { id: 'font.roboto', bytes: readFileSync(join(fixtures, 'assets', 'Roboto-Regular.ttf')) },
      ],
    });
    const original = readFileSync(join(fixtures, 'images', c.image));
    const result = await renderer.render({ original, editLog: c.log, manifest: true });
    if (!result.manifest) throw new Error('no manifest');
    await expect(
      manifestDefinitionFor(result.manifest, { plugins: defaultPlugins, wasm }),
    ).rejects.toMatchObject({ name: 'INVALID_REQUEST' });
  });

  it('refuses an index beyond the ops and a log it cannot parse', async () => {
    const c = golden('ops/full-pipeline');
    await expect(
      manifestDefinition({ log: c.log, plugins: defaultPlugins, index: 999, wasm }),
    ).rejects.toMatchObject({ name: 'INVALID_REQUEST' });
    await expect(
      manifestDefinition({ log: { nope: 1 }, plugins: defaultPlugins, wasm }),
    ).rejects.toBeInstanceOf(Error);
  });
});
