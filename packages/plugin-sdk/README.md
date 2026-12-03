# @sealpixel/plugin-sdk

Build plugins for the Sealpixel image editor. A plugin adds operations to the edit log, a kernel (JavaScript, or a separate WebAssembly module) and, if you want, a UI tool. The same plugin runs on the client and on the server.

```sh
npm create @sealpixel/plugin my-plugin
```

The scaffold writes a working plugin with a JavaScript kernel, a tool and a parity test. For a Rust kernel, run `npm create @sealpixel/plugin my-plugin -- --kernel wasm-rust`. npm needs the `--` to pass the option on.

The main exports are `definePlugin` and `defineOperation`. `@sealpixel/plugin-sdk/math` has deterministic helpers for JavaScript kernels, so every engine and the server write the same bytes.

Documentation: https://docs.sealpixel.dev/plugins/writing-a-plugin
