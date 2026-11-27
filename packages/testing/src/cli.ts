#!/usr/bin/env node
/**
 * `sealpixel-goldens update`: renders every golden case on this runtime and
 * stores the resulting hashes. Idempotent: the file is rewritten only when a
 * hash changed. Use `--check` to fail instead of writing.
 */
import { render } from '@sealpixel/core';
import { describeFailures, runGoldens } from './goldens.js';
import { fileAssetResolver, fileReader, readGoldens, writeGoldensIfChanged } from './node.js';
import { defaultRegistry } from './registry.js';

const command = process.argv[2] ?? 'check';
const goldens = await readGoldens();
const assets = await fileAssetResolver();
const outcomes = await runGoldens(goldens, fileReader(), (image, log, options) =>
  render(image, log, { ...options, registry: defaultRegistry, assets }),
);

if (command === 'update') {
  for (const o of outcomes) {
    const c = goldens.cases.find((x) => x.id === o.id);
    if (c && c.hash !== o.actual) {
      console.log(`${o.id}: ${c.hash || '(unset)'} -> ${o.actual}`);
      c.hash = o.actual;
    }
  }
  const written = await writeGoldensIfChanged(goldens);
  console.log(written ? 'goldens: updated' : 'goldens: up to date');
} else {
  const failures = outcomes.filter((o) => !o.ok);
  if (failures.length > 0) {
    console.error(describeFailures(outcomes));
    process.exit(1);
  }
  console.log(`goldens: ${outcomes.length} case(s) match`);
}
