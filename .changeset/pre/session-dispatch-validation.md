---
'@sealpixel/core': patch
---

`session.dispatch` now checks an op with the same checks as the edit log parse. It rejects an unknown op type, an op that fails the plugin's op schema, and an op that the plugin's `validate` refuses. It throws a `SealpixelError` with the code that the parse gives for the same op: `UNKNOWN_PLUGIN`, `INVALID_EDIT_LOG` or `OPTION_VIOLATION`. Before, only `validate` ran, so the session accepted a log that the server then refused. The session stores the parsed op. An op without a non-empty string `id` now throws `INVALID_EDIT_LOG`. Before, the session accepted the first such op and dropped every later one without an error. A dispatch with an `id` that is already in the log stays a no-op. It now returns before any check, so a retry never throws because the state changed after the first dispatch.
