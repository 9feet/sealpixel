# @sealpixel/element

The Sealpixel image editor as one custom element, `<sealpixel-editor>`. It includes the default UI, the default first-party plugins and a render worker. It works in every framework and without one.

```sh
npm install @sealpixel/element
```

```html
<input type="file" id="file" accept="image/*" />
<sealpixel-editor id="editor" theme="auto"></sealpixel-editor>
<script type="module">
  import '@sealpixel/element';

  const editor = document.getElementById('editor');
  document.getElementById('file').addEventListener('change', (e) => {
    editor.src = e.target.files[0];
  });
  // The edit log, { log, index }: store it to resume later or to render on a server.
  editor.addEventListener('sealpixel:change', (e) => {
    localStorage.setItem('edit-log', JSON.stringify(e.detail));
  });
</script>
```

Your bundler must handle `new Worker(new URL(..., import.meta.url))` and emit `.wasm` files as assets. Vite, webpack 5, Parcel and esbuild with a worker plugin do.

Sticker, watermark and assist are outside the default set. Import `allPlugins` from `@sealpixel/element` and set `editor.plugins = allPlugins` to install all first-party plugins. The bundled worker renders the default set only. With another plugin list, the editor renders on the main thread, unless you start your own worker with `startSealpixelWorker` from `@sealpixel/core/worker`.

Documentation: https://docs.sealpixel.dev/guide/getting-started
