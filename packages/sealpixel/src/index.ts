// The unscoped entry point. `import 'sealpixel'` is `import '@sealpixel/element'`:
// it registers <sealpixel-editor> with the default first-party plugins and the
// bundled render worker, and re-exports the element's API. Sticker, watermark
// and assist are outside the default set; `allPlugins` holds all of them.
export * from '@sealpixel/element';
