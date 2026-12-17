# @sealpixel/astro

## 1.0.0-rc.27

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.27
  - @sealpixel/core@1.0.0-rc.27
  - @sealpixel/element@1.0.0-rc.27
  - @sealpixel/ui@1.0.0-rc.27

## 1.0.0-rc.26

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.26
  - @sealpixel/wasm@1.0.0-rc.26
  - @sealpixel/core@1.0.0-rc.26
  - @sealpixel/element@1.0.0-rc.26

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.25
  - @sealpixel/element@1.0.0-rc.25
  - @sealpixel/ui@1.0.0-rc.25
  - @sealpixel/wasm@1.0.0-rc.25

## 1.0.0-rc.24

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.24
  - @sealpixel/element@1.0.0-rc.24

## 1.0.0-rc.23

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.23
  - @sealpixel/wasm@1.0.0-rc.23
  - @sealpixel/element@1.0.0-rc.23
  - @sealpixel/ui@1.0.0-rc.23

## 1.0.0-rc.22

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.22
  - @sealpixel/ui@1.0.0-rc.22
  - @sealpixel/core@1.0.0-rc.22
  - @sealpixel/element@1.0.0-rc.22

## 1.0.0-rc.21

### Patch Changes

- Updated dependencies
  - @sealpixel/wasm@1.0.0-rc.21
  - @sealpixel/core@1.0.0-rc.21
  - @sealpixel/element@1.0.0-rc.21
  - @sealpixel/ui@1.0.0-rc.21

## 1.0.0-rc.20

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.20
  - @sealpixel/wasm@1.0.0-rc.20
  - @sealpixel/element@1.0.0-rc.20
  - @sealpixel/ui@1.0.0-rc.20

## 1.0.0-rc.19

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.19
  - @sealpixel/wasm@1.0.0-rc.19
  - @sealpixel/ui@1.0.0-rc.19
  - @sealpixel/element@1.0.0-rc.19

## 1.0.0-rc.18

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.18
  - @sealpixel/element@1.0.0-rc.18

## 1.0.0-rc.17

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.17
  - @sealpixel/element@1.0.0-rc.17

## 1.0.0-rc.16

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.16
  - @sealpixel/element@1.0.0-rc.16

## 1.0.0-rc.15

### Patch Changes

- Source maps now carry the sources inline (`sourcesContent`), and the packages ship no declaration maps. Before, both pointed to `src/` files that the packages do not ship, so debuggers and "Go to Definition" hit a missing file.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.15
  - @sealpixel/wasm@1.0.0-rc.15
  - @sealpixel/element@1.0.0-rc.15
  - @sealpixel/ui@1.0.0-rc.15

## 1.0.0-rc.14

### Patch Changes

- astro: `@sealpixel/plugins` is no longer a dependency. Nothing in the integration or the component imports it since the render route was removed. `@sealpixel/element` still brings it.

## 1.0.0-rc.13

### Minor Changes

- astro: the integration no longer injects a render route, and the component no longer renders on a server.
  
  - Breaking: the `renderRoute` option, the `SealpixelAstroOptions` type and the `@sealpixel/astro/render-route` entry point are removed. `sealpixel()` takes no options. To render on your server, write your own Astro endpoint with `@sealpixel/render`.
  - Breaking: the `serverEndpoint` prop of `SealpixelEditor.astro` is removed.
  - `@sealpixel/server` is no longer a dependency.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.13
  - @sealpixel/element@1.0.0-rc.13
  - @sealpixel/wasm@1.0.0-rc.13
  - @sealpixel/ui@1.0.0-rc.13
  - @sealpixel/plugins@1.0.0-rc.13

## 1.0.0-rc.12

### Minor Changes

- astro: the object form of `renderRoute` now reaches the injected route. `cors` and `maxMegapixels` configure the handler, as documented. Breaking: without `cors` the route now uses the handler's default and sends no CORS headers, so only the same origin can call it. Before, it answered every origin. Set `cors: '*'` to keep the old behavior.

### Patch Changes

- astro: `SealpixelEditor.astro` hydrates the editors of pages that the `<ClientRouter />` brings in. The client script ran once per full page load, so an editor on a soft-navigated page never got its `src` or edit log. It now also runs on `astro:page-load` and skips editors it already hydrated.
- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.12
  - @sealpixel/core@1.0.0-rc.12
  - @sealpixel/wasm@1.0.0-rc.12
  - @sealpixel/server@1.0.0-rc.12
  - @sealpixel/element@1.0.0-rc.12
  - @sealpixel/plugins@1.0.0-rc.12

## 1.0.0-rc.11

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.11
  - @sealpixel/ui@1.0.0-rc.11
  - @sealpixel/wasm@1.0.0-rc.11
  - @sealpixel/element@1.0.0-rc.11
  - @sealpixel/plugins@1.0.0-rc.11
  - @sealpixel/server@1.0.0-rc.11

## 1.0.0-rc.10

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.10
  - @sealpixel/wasm@1.0.0-rc.10
  - @sealpixel/ui@1.0.0-rc.10
  - @sealpixel/plugins@1.0.0-rc.10
  - @sealpixel/server@1.0.0-rc.10
  - @sealpixel/element@1.0.0-rc.10

## 1.0.0-rc.9

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.9
  - @sealpixel/plugins@1.0.0-rc.9
  - @sealpixel/element@1.0.0-rc.9
  - @sealpixel/server@1.0.0-rc.7

## 1.0.0-rc.8

### Patch Changes

- Updated dependencies
  - @sealpixel/plugins@1.0.0-rc.8
  - @sealpixel/ui@1.0.0-rc.8
  - @sealpixel/element@1.0.0-rc.8
  - @sealpixel/server@1.0.0-rc.7

## 1.0.0-rc.7

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.7
  - @sealpixel/element@1.0.0-rc.7
  - @sealpixel/plugins@1.0.0-rc.7
  - @sealpixel/server@1.0.0-rc.7
  - @sealpixel/ui@1.0.0-rc.7

## 1.0.0-rc.6

### Patch Changes

- Updated dependencies
  - @sealpixel/server@1.0.0-rc.6

## 1.0.0-rc.5

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.5
  - @sealpixel/element@1.0.0-rc.5

## 1.0.0-rc.4

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.4
  - @sealpixel/element@1.0.0-rc.4

## 1.0.0-rc.3

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.3
  - @sealpixel/element@1.0.0-rc.3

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
  - @sealpixel/element@1.0.0-rc.2
  - @sealpixel/plugins@1.0.0-rc.2
  - @sealpixel/server@1.0.0-rc.2
  - @sealpixel/ui@1.0.0-rc.2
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
  - @sealpixel/element@1.0.0-rc.1
  - @sealpixel/plugins@1.0.0-rc.1
  - @sealpixel/server@1.0.0-rc.1
  - @sealpixel/ui@1.0.0-rc.1
  - @sealpixel/wasm@1.0.0-rc.1

## 1.0.0-rc.0

### Major Changes

- Sealpixel 1.0.0. One edit log, one Rust core compiled to WebAssembly, the same image in every browser and on Node, Deno, Bun and AWS Lambda, verified by hash. Ten first-party plugins with options, a plugin SDK with JavaScript and WebAssembly kernels, a themeable Web Components UI, wrappers for React, Vue, Svelte and Astro, and a server handler with S3 and job caching. Published under the Business Source License 1.1.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.0
  - @sealpixel/wasm@1.0.0-rc.0
  - @sealpixel/plugins@1.0.0-rc.0
  - @sealpixel/ui@1.0.0-rc.0
  - @sealpixel/element@1.0.0-rc.0
  - @sealpixel/server@1.0.0-rc.0
