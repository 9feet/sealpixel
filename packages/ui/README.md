# @sealpixel/ui

The default, themeable editor UI for Sealpixel, built on Lit as Web Components. Optional: `@sealpixel/core` is headless and works without it.

- `import '@sealpixel/ui/define'` registers `<sealpixel-editor>` and its parts.
- `@sealpixel/ui/themes/*.css` ships five themes: `default`, `nocturne`, `studio`, `minimal` and `high-contrast`.
- `@sealpixel/ui/locales/*` ships en, de, fr, es, pt and ja.
- Tool panels for every first-party plugin live here, keyed by plugin id, so plugin packages stay free of Lit.

Most apps use `@sealpixel/element`, which bundles this UI with the default first-party plugins and a worker-backed renderer. Sticker, watermark and assist are outside the default set: set `plugins` to `allPlugins` to install all of them. Documentation: https://docs.sealpixel.dev/guide/ui
