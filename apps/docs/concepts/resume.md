# Resume editing

Store the original once and the edit log as JSON. Reopen any time, on any device, at any index, and keep editing. Nothing is re-encoded, so there is no generation loss.

```ts
const saved = editor.getEditLog(); // { log, index }
localStorage.setItem('edit-log', JSON.stringify(saved));

// later, elsewhere
const stored = localStorage.getItem('edit-log');
if (stored) editor.defaultEditLog = JSON.parse(stored);
editor.src = file; // the same original
```

The session verifies that the log belongs to the image: the source hash must match (`SOURCE_MISMATCH` otherwise), and the dimensions must agree. A load that fails leaves the session on the image it had before: the state, the preview, exports and server renders all keep using that image.

## Embedded logs

`download({ embedEditLog: true })` writes the canonical `{ log, index }` into the exported file: a PNG `iTXt` chunk, a JPEG APP1 XMP packet or a WebP `XMP ` chunk. `readEmbeddedState(bytes, registry)` reads it back without decoding pixels. Embedding is off by default because the log may contain text you do not want to ship.
