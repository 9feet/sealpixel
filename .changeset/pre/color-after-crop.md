---
'@sealpixel/plugin-finetune': minor
'@sealpixel/plugin-filter': minor
---

finetune, filter: the colour stage runs after crop. Its stage order changes from 100 and 110 to 450 and 460.

- The vignette is centred on the output frame, and the clarity radius follows the output's shorter side. Before, both followed the uncropped source, so a crop moved the vignette off-centre.
- Annotations now take the colour grade: a filter tints text, shapes and arrows, and the vignette and clarity apply to them.
- Clarity now sharpens redacted regions after the redaction, so it can no longer spread hidden detail into the pixels a mosaic samples. A mosaic stays independent of the pixels it covers, and a pixelated region depends only on its cell means.
- Stickers, frames and watermarks still come after the colour stage.
- Rendered bytes change for every edit log that combines a colour adjustment with a crop, a redaction or an annotation. Golden hashes change with them.
