---
'@sealpixel/ui': patch
---

Fix three bugs in the editor UI. A stray `}` after the loading animation made the browser drop the `.error` rule, so the error toast had no style. Now the toast shows its style again. When `session`, `plugins`, `pluginOptions`, `renderer`, `assets` or `limits` changed, the editor made a new session but did not activate the active tool on it. With crop active, the stage then showed the cropped image instead of the whole image. Now the active tool activates again on the new session. The filter thumbnails were cached by the edit log only. A new image with the same log showed the thumbnails of the previous image. Now the cache key includes the loaded source, so every load gets new thumbnails.
