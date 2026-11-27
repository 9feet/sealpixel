---
'@sealpixel/plugin-redact': minor
---

With `enforce` and `feather: false`, `configure` now rejects a `defaultFeather` above 0. Before, every new region with that default failed validation. With `feather: false`, `configure` no longer checks `defaultFeather` against `featherRange`, because `featherRange` then bounds nothing. The checks of `defaultAmount` and `defaultFeather` against their ranges now use a tolerance of 1e-9, as the operation checks do.
