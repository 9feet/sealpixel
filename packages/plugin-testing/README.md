# @sealpixel/plugin-testing

Test helpers for authors of Sealpixel plugins.

- `checkPluginParity` pins the render hashes of your cases in a goldens file. A changed hash fails the test.
- `fuzzPlugin` checks that the reducer accepts every valid operation, that a render repeats byte for byte, and that `upTo` gives the same result as a shorter log.

```sh
npm install --save-dev @sealpixel/plugin-testing fast-check@^4 vitest
```

A test file, for example `test/plugin.test.ts`, for a plugin with one operation `my-plugin.set`:

<!-- no-check: imports the plugin of your own project -->
```ts
import { join } from 'node:path';
import { checkPluginParity, fuzzPlugin } from '@sealpixel/plugin-testing';
import { loadSealpixelWasm } from '@sealpixel/wasm';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { plugin, type SetOp } from '../src/index.js';

/** A small test image, encoded by the core, so the test needs no file. */
async function fixture(): Promise<Uint8Array> {
  const wasm = await loadSealpixelWasm();
  const data = new Uint8Array(32 * 24 * 4);
  for (let i = 0; i < data.length; i += 4) data.set([i & 255, (i * 7) & 255, 128, 255], i);
  return wasm.encode({ width: 32, height: 24, data }, '{"format":"png"}');
}

describe('my-plugin', () => {
  // The first run writes goldens.json. After that, a changed hash throws.
  it('renders the pinned goldens', async () => {
    const results = await checkPluginParity({
      plugin,
      goldens: join(import.meta.dirname, 'goldens.json'),
      cases: [
        { id: 'half', image: await fixture(), ops: [{ type: 'my-plugin.set', id: 'a', amount: 0.5 } as SetOp] },
      ],
    });
    expect(results.every((r) => r.ok)).toBe(true);
  });

  it('survives fuzzing', async () => {
    await fuzzPlugin({
      plugin,
      image: await fixture(),
      ops: fc.record({
        type: fc.constant('my-plugin.set' as const),
        id: fc.uuid(),
        amount: fc.double({ min: 0, max: 1, noNaN: true }),
      }) as fc.Arbitrary<SetOp>,
      runs: 10,
    });
  }, 60_000);
});
```

`@sealpixel/wasm` comes with this package. A strict package manager such as pnpm needs it in your own `package.json` too.

`npm create @sealpixel/plugin` adds both to a new plugin.

Documentation: https://docs.sealpixel.dev/plugins/writing-a-plugin#testing
