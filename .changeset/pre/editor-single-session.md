---
'@sealpixel/ui': patch
'@sealpixel/react': patch
'@sealpixel/svelte': patch
---

Fix a second session on mount in React and Svelte. These frameworks set the element properties after they insert the element. `<sealpixel-editor>` created its session on connection with the default plugins. When `plugins`, `renderer`, `limits`, `assets` or `pluginOptions` arrived, the element disposed that session, created a second one and fired `sealpixel:ready` again. With custom plugins, `onReady` ran twice. The element now creates its first session in its first update, after the framework sets the properties. `sealpixel:ready` fires once for each session. It now fires in a microtask after the connection, not during the connection. The React and Svelte wrappers no longer deliver the first `sealpixel:ready` themselves.
