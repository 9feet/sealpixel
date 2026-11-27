---
'@sealpixel/wasm': patch
'@sealpixel/c2pa': patch
'sealpixel': patch
---

The C2PA manifest definition writes every redact region as a polygon. A rectangle becomes its four corners. The definition never writes a `rectangle` shape with `width` and `height` again. The public Content Credentials Verify site refused the whole actions assertion when a shape had those two fields, so a signed file with a redaction showed no history there. The site reads vertices. c2patool and the current c2pa-rs read both forms. The ring runs clockwise on the image and starts at the top-left corner, which is also the `origin`. The percentages did not change. The hashes in `fixtures/c2pa-goldens.json` follow the new shape.
