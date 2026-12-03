# sealpixel

The Sealpixel image editor in one install. This package re-exports `@sealpixel/element`.

```html
<sealpixel-editor id="editor"></sealpixel-editor>
<script type="module">
  import 'sealpixel';

  // src is a property, not an attribute: a URL, a File, a Blob or a Uint8Array.
  document.getElementById('editor').src = '/photo.jpg';
</script>
```

Framework wrappers live in `@sealpixel/react`, `@sealpixel/vue`, `@sealpixel/svelte` and `@sealpixel/astro`; the headless core is `@sealpixel/core`. Documentation: https://docs.sealpixel.dev
