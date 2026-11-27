# @sealpixel/testing

Golden runner, fixtures access and parity helpers for the Sealpixel CI. The package is private and is not published. Plugin authors use [`@sealpixel/plugin-testing`](../plugin-testing) (`checkPluginParity`, `fuzzPlugin`).

- `runGoldens(goldens, reader, renderFn)` renders every case and compares hashes.
- `pnpm goldens:update` regenerates `fixtures/goldens.json`; the file is written only when a hash changed.
