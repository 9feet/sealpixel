---
'@sealpixel/plugin-assist': patch
---

Fix the lifecycle of the plate detector. When new options replace the detector worker, a detection that waits for the old worker now rejects with an `AbortError`. Before, it waited until its signal aborted. A worker that raises an `error` event is now replaced at the next detection. Before, later detections went to the broken worker. Callers that wait for the same model load no longer share the abort of the first caller. Each caller stops waiting with its own signal, and the fetch stops only when no caller waits. In inline mode, a change of options now releases the old onnxruntime session.
