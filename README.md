# Sealpixel

Sealpixel is an image editor for the web with one rendering core that runs everywhere. The core is written in Rust, compiled to WebAssembly, and executes the same edit log in the browser, on AWS Lambda, on Deno and on Bun. The edit log is the only state. The rendered image is derived from it, so a user can edit a lightweight working copy on a phone while a server renders the full-resolution original from the same log, and both sides verify the result by hash.

The editor is headless first with an optional themeable default UI built on Web Components, and ships official wrappers for React, Vue 3, Svelte 5 and Astro. Operations such as crop, finetune, filters, redaction, annotation, stickers, frames, watermarks and resize are plugins built on a public SDK, and third-party developers extend the editor with their own operations, kernels and tools without rebuilding the core. Any saved edit log reopens the original image at that state, on any device, without generation loss.

Sealpixel is **source available**, not open source: it is published under the Business Source License 1.1 (`LICENSE.md`). Production use is free for individuals and for organizations under EUR 1,000,000 of annual revenue, counted across the group. Above that, each developer who works on a codebase that includes Sealpixel needs a seat under the Developer Seat License (`LICENSE-COMMERCIAL.md`) — from 799 EUR per seat and year, plus applicable taxes; end users of what you build never need one. Each release becomes Apache 2.0 four years after publication.

Sealpixel is made by [nine feet UG (haftungsbeschränkt)](https://www.9feet.io) in Lübeck, Germany.

## Site, docs and demo

- `apps/docs`: the VitePress documentation at docs.sealpixel.dev.
- `apps/demo`: framework demos, parity and large-image flows at demo.sealpixel.dev.
- `examples/starters`: runnable starter projects per framework, opened on StackBlitz from the site and the docs.

## Credits

The surf photo in the demo and docs is by [Jeremy Bishop](https://unsplash.com/photos/be75c86b636f) on Unsplash, used under the Unsplash License.
