# @sealpixel/create-plugin

## 1.0.0-rc.25

### Patch Changes

- Every package now has npm keywords. The READMEs of `@sealpixel/core`, `@sealpixel/element`, `@sealpixel/astro`, `@sealpixel/vue`, `@sealpixel/svelte`, `@sealpixel/plugin-sdk` and `@sealpixel/plugin-testing` now show the install command, a short example and a link to the documentation. No API changes.

## 1.0.0-rc.22

### Patch Changes

- Fix the Rust kernel template. The scaffolded `kernel/Cargo.toml` asked for `sealpixel-kernel = "0.1"`, which is not on crates.io, so a `--kernel wasm-rust` plugin did not build. The template now takes the crate from the git repository at the release tag `v<version>`. The build stamps the tag. The README of the template also names `@sealpixel/plugin-testing` instead of the private `@sealpixel/testing`.

## 1.0.0-rc.15

### Patch Changes

- Source maps now carry the sources inline (`sourcesContent`), and the packages ship no declaration maps. Before, both pointed to `src/` files that the packages do not ship, so debuggers and "Go to Definition" hit a missing file.

## 1.0.0-rc.14

### Patch Changes

- create-plugin: the scaffolded README registers the plugin on the server with `createRenderer` from `@sealpixel/render`, because the server package it named is removed.

## 1.0.0-rc.13

### Minor Changes

- These packages now declare `engines.node` `>=24`, the current Node LTS. Node 22 is in maintenance. The browser packages do not declare an engine.

## 1.0.0-rc.12

### Patch Changes

- create-plugin: a fresh scaffold installs, builds and passes its tests. `npm create @sealpixel/plugin` now runs through the `node_modules/.bin` symlink instead of exiting without output. The template stamps a caret range on the current `@sealpixel/*` versions at build time instead of `^0.1.0`, which matched no published version. The `DocumentRegistry` key is quoted, so an id with a dot or a hyphen type-checks. With `--kernel wasm-rust`, `build` and `test` compile the kernel first and `build` copies `kernel.wasm` into `dist`. `--force` overwrites only the template files and keeps every other file in the directory. The next-step hint prints the `--dir` path.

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

## 1.0.0-rc.0

### Major Changes

- Sealpixel 1.0.0. One edit log, one Rust core compiled to WebAssembly, the same image in every browser and on Node, Deno, Bun and AWS Lambda, verified by hash. Ten first-party plugins with options, a plugin SDK with JavaScript and WebAssembly kernels, a themeable Web Components UI, wrappers for React, Vue, Svelte and Astro, and a server handler with S3 and job caching. Published under the Business Source License 1.1.
