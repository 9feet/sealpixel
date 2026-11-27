---
'@sealpixel/ui': patch
'@sealpixel/plugin-assist': patch
---

assist: the tool recovers from an abort, a timeout, a failed model load and a refused accept. Leaving the tool during a detection no longer leaves the panel in "loading" or "detecting": a later selection runs again. `timeoutMs` now also bounds loading the runtime and the model, and the plate detector passes the signal to the model fetch. A failed or abandoned model load is not cached: the next detection tries again. An accept that the redact options refuse dispatches nothing, keeps the proposal open and shows the reason in the panel (`assist.refused`, in every shipped locale).
