# Writing a Sealpixel plugin

A plugin is an npm package that exports one `SealpixelPlugin` built with `@sealpixel/plugin-sdk`. Register the same plugin list on the client and on the server. Nothing in the core needs to change.

```ts
import { definePlugin, defineOperation } from '@sealpixel/plugin-sdk';
```

## The contract

| Field | Meaning |
|---|---|
| `id` | Namespaced, lowercase, dot-separated: `acme.invert`. Op types start with it: `acme.invert.set`. |
| `version` | Bump when an op schema or the kernel output changes. `migrate(fromVersion, op)` upgrades old ops. |
| `operations` | `defineOperation({ type, schema, reduce })`. The reducer is pure and operates on your document slice. |
| `initialDocument` | Your slice's initial value. |
| `stage` | `{ name, order }`. Core stages: color 100, redact 200, annotate 300, crop 400, sticker 500, frame 600, watermark 700, resize 800. |
| `toPlan(slice, ctx)` | Parameters handed to your kernel, or `null` to skip the stage. |
| `kernel` | `{ kind: 'js', run }` or `{ kind: 'wasm', module }`. |
| `tool` | Optional: `() => import('./tool.js')`, a panel and overlay rendered by `@sealpixel/ui`. |
| `assets` | Fonts or images by id and sha256, fetched by the asset resolver. |

## Kernels

- **JavaScript**: `run(image, params, ctx) => image`. Use integer math or `Math.fround`-disciplined floats. Never `Math.random`, `Date`, `Math.sin` and friends. `@sealpixel/plugin-sdk/math` has deterministic helpers.
- **WebAssembly**: any language implementing the ABI (`sealpixel_alloc`, `sealpixel_free`, `sealpixel_run`, `sealpixel_kernel_abi`). In Rust, depend on `sealpixel-kernel` and write one function; `sealpixel_kernel!(my_fn)` exports the ABI. See `acme-invert/kernel`.

Kernels run between core segments on the RGBA buffer, in place, on the client and on the server through the same orchestrator. Dimensions do not change in ABI v1.

## Testing

`@sealpixel/plugin-testing` exports `checkPluginParity` (pins hashes in a goldens file) and `fuzzPlugin` (reducer totality, idempotent rendering, `upTo` consistency). The scaffold from `@sealpixel/create-plugin` wires both up.

## Examples

- `acme-invert`: the same kernel in JavaScript and Rust, with a test proving identical bytes.
- `acme-spotlight`: a JS kernel with a draggable ellipse gizmo on the stage.
