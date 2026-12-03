# @sealpixel/core

The headless core of the Sealpixel image editor. It holds the edit log types, the editor session and the plugin registry. It runs in browsers, workers, Node, Deno and Bun on top of `@sealpixel/wasm`.

Use it to build your own UI. For a ready editor, use `@sealpixel/element` or a framework package.

```sh
npm install @sealpixel/core @sealpixel/plugins
```

```ts
import { createEditorSession } from '@sealpixel/core';
import { defaultPlugins } from '@sealpixel/plugins';

const session = createEditorSession({ plugins: defaultPlugins });
await session.load(file);
session.dispatch({ type: 'finetune.set', id: crypto.randomUUID(), params: { brightness: 0.2 } });
const { bytes, hash } = await session.export({ output: { format: 'image/jpeg', quality: 0.9 } });

// The only state: store this JSON, and reopen it with session.load(file, { editLog }).
const saved = session.getEditLog(); // { log, index }
```

Documentation: https://docs.sealpixel.dev/concepts/edit-log
