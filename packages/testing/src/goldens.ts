import type { EditLog, OutputOptions, RenderResult } from '@sealpixel/core';

/**
 * One golden case: an edit log rendered against a fixture image must produce
 * exactly `hash`. Goldens are the parity contract across every runtime.
 */
export interface GoldenCase {
  id: string;
  /** Fixture file name under `fixtures/images/`. */
  image: string;
  log: EditLog;
  output: OutputOptions;
  /** Render only `ops[0..upTo)`; omitted means all. */
  upTo?: number;
  /** sha256 of the encoded output bytes. Empty until first generation. */
  hash: string;
}

export interface GoldensFile {
  /** Bumped when the golden format itself changes, not when hashes change. */
  version: 1;
  cases: GoldenCase[];
}

export interface GoldenOutcome {
  id: string;
  expected: string;
  actual: string;
  ok: boolean;
  width: number;
  height: number;
}

/** Minimal file access so the runner works on Node, Deno, Bun and in browsers. */
export interface FixtureReader {
  readImage(name: string): Promise<Uint8Array>;
}

export type RenderFn = (
  image: Uint8Array,
  log: EditLog,
  options: { output: OutputOptions; upTo?: number },
) => Promise<RenderResult>;

/** Runs every golden through `renderFn` and reports the outcomes. */
export async function runGoldens(
  goldens: GoldensFile,
  reader: FixtureReader,
  renderFn: RenderFn,
): Promise<GoldenOutcome[]> {
  const outcomes: GoldenOutcome[] = [];
  for (const c of goldens.cases) {
    const image = await reader.readImage(c.image);
    const result = await renderFn(image, c.log as EditLog, {
      output: c.output,
      ...(c.upTo === undefined ? {} : { upTo: c.upTo }),
    });
    outcomes.push({
      id: c.id,
      expected: c.hash,
      actual: result.hash,
      ok: result.hash === c.hash,
      width: result.width,
      height: result.height,
    });
  }
  return outcomes;
}

/** Formats failed outcomes for an assertion message. */
export function describeFailures(outcomes: GoldenOutcome[]): string {
  return outcomes
    .filter((o) => !o.ok)
    .map((o) => `${o.id}: expected ${o.expected || '(unset)'} got ${o.actual}`)
    .join('\n');
}
