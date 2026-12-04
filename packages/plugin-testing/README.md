# @sealpixel/plugin-testing

Test helpers for authors of Sealpixel plugins.

- `checkPluginParity` pins the render hashes of your cases in a goldens file. A changed hash fails the test.
- `fuzzPlugin` checks that the reducer accepts every valid operation, that a render repeats byte for byte, and that `upTo` gives the same result as a shorter log.

```sh
npm install --save-dev @sealpixel/plugin-testing fast-check
```

<!-- no-check: imports the plugin of your own project -->
```ts
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkPluginParity, fuzzPlugin } from '@sealpixel/plugin-testing';
import fc from 'fast-check';
import { plugin } from '../src/index.js';

const image = new Uint8Array(await readFile(join(import.meta.dirname, 'fixture.png')));

// The first run writes goldens.json. After that, a changed hash fails.
const results = await checkPluginParity({
  plugin,
  goldens: join(import.meta.dirname, 'goldens.json'),
  cases: [{ id: 'half', image, ops: [{ type: 'my-plugin.set', id: 'a', amount: 0.5 }] }],
});
if (!results.every((r) => r.ok)) throw new Error('a render hash changed');

await fuzzPlugin({
  plugin,
  image,
  ops: fc.record({
    type: fc.constant('my-plugin.set'),
    id: fc.uuid(),
    amount: fc.double({ min: 0, max: 1, noNaN: true }),
  }),
});
```

`npm create @sealpixel/plugin` adds both to a new plugin.

Documentation: https://docs.sealpixel.dev/plugins/writing-a-plugin#testing
