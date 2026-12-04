# @sealpixel/plugin-testing

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.25
  - @sealpixel/plugins@1.0.0-rc.25
  - @sealpixel/wasm@1.0.0-rc.25

## 1.0.0-rc.22

### Patch Changes

- The peer dependency on `@sealpixel/core` is now a caret range, for example `^1.0.0-rc.22`. Before, it was the exact version of the release. A host with a newer `@sealpixel/core` got a peer dependency conflict. `@sealpixel/plugin-testing` now also depends on `@sealpixel/core`, `@sealpixel/plugins` and `@sealpixel/wasm` with a caret range. This lets a plugin project share one copy of `@sealpixel/core` with the test helpers.
- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.22
  - @sealpixel/core@1.0.0-rc.22
  - @sealpixel/plugins@1.0.0-rc.22

## 1.0.0-rc.21

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.21
  - @sealpixel/core@1.0.0-rc.21
  - @sealpixel/plugins@1.0.0-rc.21

## 1.0.0-rc.20

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.20
  - @sealpixel/wasm@1.0.0-rc.20
  - @sealpixel/plugins@1.0.0-rc.20

## 1.0.0-rc.19

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.19
  - @sealpixel/wasm@1.0.0-rc.19
  - @sealpixel/plugins@1.0.0-rc.19

## 1.0.0-rc.18

### Patch Changes

- @sealpixel/plugins@1.0.0-rc.18

## 1.0.0-rc.15

### Patch Changes

- Source maps now carry the sources inline (`sourcesContent`), and the packages ship no declaration maps. Before, both pointed to `src/` files that the packages do not ship, so debuggers and "Go to Definition" hit a missing file.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.15
  - @sealpixel/wasm@1.0.0-rc.15
  - @sealpixel/plugins@1.0.0-rc.15

## 1.0.0-rc.13

### Minor Changes

- These packages now declare `engines.node` `>=24`, the current Node LTS. Node 22 is in maintenance. The browser packages do not declare an engine.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.13
  - @sealpixel/wasm@1.0.0-rc.13
  - @sealpixel/plugins@1.0.0-rc.13

## 1.0.0-rc.12

### Patch Changes

- plugin-testing: `checkPluginParity` parses each case log with `parseEditLog` and runs `validateDocument` before it renders, as the server does. An op with an unknown type, a schema error or an option violation now fails the check instead of pinning the hash of an unedited render. When the goldens file does not exist, the first run creates it and passes. A case missing from an existing file still fails. `SEALPIXEL_UPDATE_GOLDENS` switches the update on only for `1` or `true`, so `0` or an empty value no longer rewrites goldens.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.12
  - @sealpixel/wasm@1.0.0-rc.12
  - @sealpixel/plugins@1.0.0-rc.12

## 1.0.0-rc.11

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.11
  - @sealpixel/wasm@1.0.0-rc.11
  - @sealpixel/plugins@1.0.0-rc.11

## 1.0.0-rc.10

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.10
  - @sealpixel/wasm@1.0.0-rc.10
  - @sealpixel/plugins@1.0.0-rc.10

## 1.0.0-rc.9

### Patch Changes

- @sealpixel/plugins@1.0.0-rc.9

## 1.0.0-rc.8

### Patch Changes

- Updated dependencies
  - @sealpixel/plugins@1.0.0-rc.8

## 1.0.0-rc.7

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.7
  - @sealpixel/plugins@1.0.0-rc.7

## 1.0.0-rc.2

### Patch Changes

- Light theme accent contrast (@sealpixel/ui).

  The light theme shipped an accent of #d9481f on white, which is 4.29:1 and
  below the 4.5:1 that AA requires. It affected the primary Download button and
  every label drawn in the accent; the active tool label was worse at 4.35:1,
  because accent-soft warms the ground beneath it.

  The accent is now #c2410c (5.18:1) and accent-soft drops to 0.08 alpha, which
  brings the active label to 4.62:1 with the tint still visible. Anyone shipping
  the editor in light mode gets a conforming contrast ratio without changing
  anything on their side.

  Every package moves together because they are linked; only @sealpixel/ui
  changed.

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.2
  - @sealpixel/plugins@1.0.0-rc.2
  - @sealpixel/wasm@1.0.0-rc.2

## 1.0.0-rc.1

### Patch Changes

- Republish as 1.0.0-rc.1: the rc.0 packages are not installable.

  Their dependencies went to the registry carrying pnpm's `workspace:*`
  protocol, so `npm install` fails with EUNSUPPORTEDPROTOCOL. 19 of the 24 are
  affected, in `dependencies` or `peerDependencies`. The cause was publishing
  with `npm publish`, which writes the manifest verbatim, instead of
  `pnpm publish`, which resolves the protocol to the concrete version. A
  published version cannot be replaced and unpublishing would lock each name
  for 24 hours without freeing the number, so rc.0 is superseded and
  deprecated rather than removed.

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.1
  - @sealpixel/plugins@1.0.0-rc.1
  - @sealpixel/wasm@1.0.0-rc.1

## 1.0.0-rc.0

### Major Changes

- Sealpixel 1.0.0. One edit log, one Rust core compiled to WebAssembly, the same image in every browser and on Node, Deno, Bun and AWS Lambda, verified by hash. Ten first-party plugins with options, a plugin SDK with JavaScript and WebAssembly kernels, a themeable Web Components UI, wrappers for React, Vue, Svelte and Astro, and a server handler with S3 and job caching. Published under the Business Source License 1.1.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.0
  - @sealpixel/wasm@1.0.0-rc.0
  - @sealpixel/plugins@1.0.0-rc.0
