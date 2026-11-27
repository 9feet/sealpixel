/**
 * Worker entry for the plate detector: one engine per worker, requests
 * correlated by id, pixels handed over as transferables.
 */
import type { RgbaBuffer } from '@sealpixel/core';
import type { Detection } from '../index.js';
import { type EngineConfig, PlateEngine } from './engine.js';

export type WorkerRequest =
  | { id: number; type: 'init'; config: EngineConfig }
  | { id: number; type: 'detect'; image: RgbaBuffer };
export type WorkerResponse =
  | { id: number; ok: true; result: Detection[] | null }
  | { id: number; ok: false; error: { name: string; message: string } };

let engine: PlateEngine | null = null;

self.addEventListener('message', async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    let result: Detection[] | null = null;
    if (req.type === 'init') {
      engine = new PlateEngine(req.config);
      await engine.init();
    } else {
      if (!engine) throw new Error('detect before init');
      result = await engine.detect(req.image);
    }
    const response: WorkerResponse = { id: req.id, ok: true, result };
    self.postMessage(response);
  } catch (error) {
    const e = error as Error;
    const response: WorkerResponse = {
      id: req.id,
      ok: false,
      error: { name: e.name, message: e.message },
    };
    self.postMessage(response);
  }
});
