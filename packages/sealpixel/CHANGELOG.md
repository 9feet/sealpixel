# sealpixel

## 1.0.0-rc.27

### Patch Changes

- Updated dependencies
  - @sealpixel/element@1.0.0-rc.27

## 1.0.0-rc.26

### Patch Changes

- Updated dependencies
  - @sealpixel/element@1.0.0-rc.26

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.
- Updated dependencies
  - @sealpixel/element@1.0.0-rc.25

## 1.0.0-rc.24

### Patch Changes

- Updated dependencies
  - @sealpixel/element@1.0.0-rc.24

## 1.0.0-rc.23

### Patch Changes

- Updated dependencies
  - @sealpixel/element@1.0.0-rc.23

## 1.0.0-rc.22

### Patch Changes

- Updated dependencies
  - @sealpixel/element@1.0.0-rc.22

## 1.0.0-rc.21

### Patch Changes

- The C2PA manifest definition writes every redact region as a polygon. A rectangle becomes its four corners. The definition never writes a `rectangle` shape with `width` and `height` again. The public Content Credentials Verify site refused the whole actions assertion when a shape had those two fields, so a signed file with a redaction showed no history there. The site reads vertices. c2patool and the current c2pa-rs read both forms. The ring runs clockwise on the image and starts at the top-left corner, which is also the `origin`. The percentages did not change. The hashes in `fixtures/c2pa-goldens.json` follow the new shape.
- @sealpixel/element@1.0.0-rc.21

## 1.0.0-rc.20

### Patch Changes

- @sealpixel/element@1.0.0-rc.20

## 1.0.0-rc.19

### Patch Changes

- @sealpixel/element@1.0.0-rc.19

## 1.0.0-rc.18

### Patch Changes

- @sealpixel/element@1.0.0-rc.18

## 1.0.0-rc.17

### Patch Changes

- @sealpixel/element@1.0.0-rc.17

## 1.0.0-rc.16

### Patch Changes

- @sealpixel/element@1.0.0-rc.16

## 1.0.0-rc.15

### Patch Changes

- Source maps now carry the sources inline (`sourcesContent`), and the packages ship no declaration maps. Before, both pointed to `src/` files that the packages do not ship, so debuggers and "Go to Definition" hit a missing file.
- Updated dependencies
  - @sealpixel/element@1.0.0-rc.15

## 1.0.0-rc.13

### Patch Changes

- Updated dependencies
  - @sealpixel/element@1.0.0-rc.13

## 1.0.0-rc.12

### Patch Changes

- The package descriptions say what `import 'sealpixel'` and `import '@sealpixel/element'` install: the default first-party plugins. Sticker, watermark and assist are outside that set; set `plugins` to `allPlugins` to install all of them.
- Updated dependencies
  - @sealpixel/element@1.0.0-rc.12

## 1.0.0-rc.11

### Patch Changes

- @sealpixel/element@1.0.0-rc.11

## 1.0.0-rc.10

### Patch Changes

- @sealpixel/element@1.0.0-rc.10

## 1.0.0-rc.9

### Patch Changes

- @sealpixel/element@1.0.0-rc.9

## 1.0.0-rc.8

### Patch Changes

- Updated dependencies
  - @sealpixel/element@1.0.0-rc.8

## 1.0.0-rc.7

### Patch Changes

- @sealpixel/element@1.0.0-rc.7

## 1.0.0-rc.5

### Patch Changes

- @sealpixel/element@1.0.0-rc.5

## 1.0.0-rc.4

### Patch Changes

- @sealpixel/element@1.0.0-rc.4

## 1.0.0-rc.3

### Patch Changes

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
  - @sealpixel/element@1.0.0-rc.2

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
  - @sealpixel/element@1.0.0-rc.1

## 1.0.0-rc.0

### Major Changes

- Sealpixel 1.0.0. One edit log, one Rust core compiled to WebAssembly, the same image in every browser and on Node, Deno, Bun and AWS Lambda, verified by hash. Ten first-party plugins with options, a plugin SDK with JavaScript and WebAssembly kernels, a themeable Web Components UI, wrappers for React, Vue, Svelte and Astro, and a server handler with S3 and job caching. Published under the Business Source License 1.1.

### Patch Changes

- Updated dependencies
  - @sealpixel/element@1.0.0-rc.0
