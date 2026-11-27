---
'@sealpixel/plugin-assist': patch
---

The plate detector shrinks the proxy to the model's input itself, with an area-averaging resize in plain arithmetic, instead of `OffscreenCanvas.drawImage`. The browser's resampler differs between engines — WebKit placed the same plate a few thousandths off and scored it 0.78 instead of 0.79 — so a proposal, and with it an accepted redaction and the exported file, depended on the browser. Now the same proxy yields the same proposal everywhere. The worker no longer needs `OffscreenCanvas` or `createImageBitmap`.
