# @sealpixel/svelte

## 1.0.0-rc.27

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.27
  - @sealpixel/element@1.0.0-rc.27
  - @sealpixel/ui@1.0.0-rc.27

## 1.0.0-rc.26

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.26
  - @sealpixel/core@1.0.0-rc.26
  - @sealpixel/element@1.0.0-rc.26

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.
- Updated dependencies
  - @sealpixel/core@1.0.0-rc.25
  - @sealpixel/element@1.0.0-rc.25
  - @sealpixel/ui@1.0.0-rc.25

## 1.0.0-rc.24

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.24
  - @sealpixel/element@1.0.0-rc.24

## 1.0.0-rc.23

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.23
  - @sealpixel/element@1.0.0-rc.23
  - @sealpixel/ui@1.0.0-rc.23

## 1.0.0-rc.22

### Patch Changes

- Fix a second session on mount in React and Svelte. These frameworks set the element properties after they insert the element. `<sealpixel-editor>` created its session on connection with the default plugins. When `plugins`, `renderer`, `limits`, `assets` or `pluginOptions` arrived, the element disposed that session, created a second one and fired `sealpixel:ready` again. With custom plugins, `onReady` ran twice. The element now creates its first session in its first update, after the framework sets the properties. `sealpixel:ready` fires once for each session. It now fires in a microtask after the connection, not during the connection. The React and Svelte wrappers no longer deliver the first `sealpixel:ready` themselves.
- `<SealpixelEditor>` without `editLog` stays uncontrolled. Before, the component wrote every `sealpixel:change` log back to the element. After the first edit, the element was in controlled mode, and a new `src` loaded with the log of the previous image. Now the component writes `editLog` to the element only after the parent supplies a value. `bind:editLog` still receives every change.
- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.22
  - @sealpixel/core@1.0.0-rc.22
  - @sealpixel/element@1.0.0-rc.22

## 1.0.0-rc.21

### Patch Changes

- @sealpixel/core@1.0.0-rc.21
  - @sealpixel/element@1.0.0-rc.21
  - @sealpixel/ui@1.0.0-rc.21

## 1.0.0-rc.20

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.20
  - @sealpixel/element@1.0.0-rc.20
  - @sealpixel/ui@1.0.0-rc.20

## 1.0.0-rc.19

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.19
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

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.15
  - @sealpixel/element@1.0.0-rc.15
  - @sealpixel/ui@1.0.0-rc.15

## 1.0.0-rc.13

### Minor Changes

- svelte: the `server` prop of `SealpixelEditor` and the `server` option of `createSealpixelStore` are removed.
  
  - Breaking: pass no `server`. Above `limits.maxClientMegapixels` the browser cannot export. Render the original outside the browser with `@sealpixel/render`, from the log that `getEditLog()` returns.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.13
  - @sealpixel/element@1.0.0-rc.13
  - @sealpixel/ui@1.0.0-rc.13

## 1.0.0-rc.12

### Minor Changes

- svelte: `<SealpixelEditor>` matches its documentation and the React and Vue wrappers. `onready` now runs for the session that the element creates on insertion; that event fired before the listener was attached. A new `onchange` prop receives `{ log, index }` on every change, for uncontrolled use with `defaultEditLog`. The component now exports `export` through `bind:this`. A change of another prop, such as `locale`, no longer resets the tool that the user picked to the `activeTool` prop.

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.12
  - @sealpixel/core@1.0.0-rc.12
  - @sealpixel/element@1.0.0-rc.12

## 1.0.0-rc.11

### Minor Changes

- `<sealpixel-editor>` takes `limits` (`{ maxClientMegapixels, maxClientBytes }`, JSON in the attribute), and the Vue and Svelte wrappers take it as a prop. Before, the client limits were only reachable through `createEditorSession`, so an image above 16 megapixels was never resident in the element, and Export stayed disabled without a server.
  
  The session's `limits.maxClientMegapixels` now reaches the renderer with every load. `Renderer.load` takes `RendererLoadOptions` as a third argument, the worker protocol carries it, and `RendererCore` uses its own `maxClientMegapixels` only when a load names none. Before, a `WorkerRenderer` kept the limit its worker was started with, so the session option changed the proxy strategy but not whether the full image stayed resident.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.11
  - @sealpixel/ui@1.0.0-rc.11
  - @sealpixel/element@1.0.0-rc.11

## 1.0.0-rc.10

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.10
  - @sealpixel/ui@1.0.0-rc.10
  - @sealpixel/element@1.0.0-rc.10

## 1.0.0-rc.9

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.9
  - @sealpixel/element@1.0.0-rc.9

## 1.0.0-rc.8

### Patch Changes

- Updated dependencies
  - @sealpixel/ui@1.0.0-rc.8
  - @sealpixel/element@1.0.0-rc.8

## 1.0.0-rc.7

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.7
  - @sealpixel/element@1.0.0-rc.7
  - @sealpixel/ui@1.0.0-rc.7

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
  - @sealpixel/ui@1.0.0-rc.2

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
  - @sealpixel/ui@1.0.0-rc.1

## 1.0.0-rc.0

### Major Changes

- Sealpixel 1.0.0. One edit log, one Rust core compiled to WebAssembly, the same image in every browser and on Node, Deno, Bun and AWS Lambda, verified by hash. Ten first-party plugins with options, a plugin SDK with JavaScript and WebAssembly kernels, a themeable Web Components UI, wrappers for React, Vue, Svelte and Astro, and a server handler with S3 and job caching. Published under the Business Source License 1.1.

### Patch Changes

- Updated dependencies
  - @sealpixel/core@1.0.0-rc.0
  - @sealpixel/ui@1.0.0-rc.0
  - @sealpixel/element@1.0.0-rc.0
