# @sealpixel/plugin-testing

Test helpers for authors of Sealpixel plugins.

- `checkPluginParity` pins the render hashes of your cases in a goldens file. A changed hash fails the test.
- `fuzzPlugin` checks that the reducer accepts every valid operation, that a render repeats byte for byte, and that `upTo` gives the same result as a shorter log.

`npm create @sealpixel/plugin` adds both to a new plugin.

Documentation: https://docs.sealpixel.dev/plugins/writing-a-plugin#testing
