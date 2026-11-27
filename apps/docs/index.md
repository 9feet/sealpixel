---
layout: home
hero:
  name: Sealpixel
  text: One edit log, one core, the same image everywhere.
  tagline: A headless, source-available image editor for the web. The same Rust/WASM core renders in the browser and on the server, so a phone edits a working copy while the server renders the 80-megapixel original from the same log.
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: Live demo
      link: https://demo.sealpixel.dev
features:
  - title: Byte-identical rendering
    details: Browser, Web Worker, AWS Lambda, Deno and Bun run one deterministic binary. Verify any render by hash.
  - title: The edit log is the state
    details: A small, validated JSON document holds every intent. Undo, redo, time travel, audit trails and server validation are prefix slices.
  - title: Headless first
    details: The core is pure logic with a store. The default UI is optional and themeable. React, Vue, Svelte and Astro bindings are thin adapters.
  - title: Open plugin system
    details: Ship operations, a kernel in JavaScript or WebAssembly, and a tool as an npm package. It runs on the client and the server without rebuilding the core.
---

<LiveEditor tool="finetune" />
<CustomizePane />
