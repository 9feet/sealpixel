# @sealpixel/render

Renders a Sealpixel edit log on the original with the same WebAssembly core as the browser, so the bytes match a browser export. The original's bytes and the edit log go in. The rendered file comes out. For Node, Deno, Bun and AWS Lambda.

```ts
import { createRenderer } from '@sealpixel/render';
import { defaultPlugins } from '@sealpixel/plugins';

const renderer = createRenderer({ plugins: defaultPlugins });

const { log, index } = saved; // from the editor's getEditLog()
const result = await renderer.render({
  original, // Uint8Array, the original byte for byte
  editLog: log,
  upTo: index,
  output: { format: 'image/jpeg', quality: 0.9 },
});
// { bytes, stream(), hash, width, height, mimeType, timings }
```

The package checks the limits, the log and the original before it renders. It loads no font or image: pass their bytes as `assets`. Every failure is a `SealpixelError` with a stable code. It does no routing, no CORS and no storage. Put it inside your own route, function or job worker.

Documentation: https://docs.sealpixel.dev/render/
