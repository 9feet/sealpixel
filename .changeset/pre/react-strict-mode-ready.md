---
'@sealpixel/react': patch
---

react: `useSealpixelSession` keeps a live session under `StrictMode`. The effect cleanup disposed the only session, and the hook kept returning it, so previews never arrived. The hook now replaces a disposed session. `<SealpixelEditor onReady>` now also runs for the session that the element creates when React inserts it; that event fired before `@lit/react` attached the listener.
