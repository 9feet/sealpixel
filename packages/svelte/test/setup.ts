import { URL } from 'node:url';

// happy-dom's URL resolves a relative path against a file: base as an http: URL.
// The wasm loader locates its binary with `new URL(..., import.meta.url)`, so
// the tests keep Node's URL.
globalThis.URL = URL as unknown as typeof globalThis.URL;
