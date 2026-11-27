# __PLUGIN_NAME__

A Sealpixel plugin (`__PLUGIN_ID__`) with a __KERNEL_KIND__ kernel.

- `src/index.ts`: operations, schema, reducer, `toPlan`, kernel.
- `src/tool.ts`: optional panel for `@sealpixel/ui`.
- `test/plugin.test.ts`: pinned goldens and fuzzing via `@sealpixel/plugin-testing`.

Register it on the client and the server with the same list: `createEditorSession({ plugins: [...defaultPlugins, plugin] })` and `createRenderer({ plugins: [...defaultPlugins, plugin] })` from `@sealpixel/render`.
