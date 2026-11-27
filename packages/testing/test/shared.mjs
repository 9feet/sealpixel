import { render } from '@sealpixel/core';
import { defaultRegistry, describeFailures, runGoldens } from '../dist/index.js';
import { fileAssetResolver, fileReader, readGoldens } from '../dist/node.js';

/** Runs all goldens; returns outcomes and a failure description. */
export async function checkGoldens() {
  const goldens = await readGoldens();
  const assets = await fileAssetResolver();
  const outcomes = await runGoldens(goldens, fileReader(), (image, log, options) =>
    render(image, log, { ...options, registry: defaultRegistry, assets }),
  );
  return { outcomes, failures: describeFailures(outcomes) };
}
