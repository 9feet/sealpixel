---
'@sealpixel/element': patch
---

element: a render worker that fails to load (a 404, a Content Security Policy, a failing import) no longer leaves the editor waiting forever. Until the worker has answered once, a worker error moves the pending calls to the inline renderer. After that, a worker error rejects the pending calls. A failure of the inline renderer reaches `sealpixel:error`.
