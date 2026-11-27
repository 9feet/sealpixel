---
'@sealpixel/create-plugin': patch
---

create-plugin: a fresh scaffold installs, builds and passes its tests. `npm create @sealpixel/plugin` now runs through the `node_modules/.bin` symlink instead of exiting without output. The template stamps a caret range on the current `@sealpixel/*` versions at build time instead of `^0.1.0`, which matched no published version. The `DocumentRegistry` key is quoted, so an id with a dot or a hyphen type-checks. With `--kernel wasm-rust`, `build` and `test` compile the kernel first and `build` copies `kernel.wasm` into `dist`. `--force` overwrites only the template files and keeps every other file in the directory. The next-step hint prints the `--dir` path.
