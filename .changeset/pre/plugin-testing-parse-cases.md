---
'@sealpixel/plugin-testing': patch
---

plugin-testing: `checkPluginParity` parses each case log with `parseEditLog` and runs `validateDocument` before it renders, as the server does. An op with an unknown type, a schema error or an option violation now fails the check instead of pinning the hash of an unedited render. When the goldens file does not exist, the first run creates it and passes. A case missing from an existing file still fails. `SEALPIXEL_UPDATE_GOLDENS` switches the update on only for `1` or `true`, so `0` or an empty value no longer rewrites goldens.
