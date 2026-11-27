---
'@sealpixel/core': minor
'@sealpixel/wasm': minor
'@sealpixel/render': minor
---

The output keeps the ICC profile of the original, in every format change: JPEG `ICC_PROFILE` segments, PNG `iCCP`, WebP `ICCP`. Only a profile that describes RGB data and is at most 4 MiB is carried; a Gray or CMYK profile describes channels the decoder has already converted and is dropped, as is a larger one, never with an error. The pixels do not change, so a source with a profile renders the same pixels as before in a file whose bytes and `hash` now include the profile. A source without a profile renders byte for byte as before. Nothing else of the original's metadata reaches the output: EXIF is applied to the pixels and dropped, IPTC and XMP are dropped, and a C2PA manifest is removed, because it signs other pixels. The new docs page "Metadata: what survives a render" states this per row, with a test each in the core.

- `@sealpixel/wasm`: `decode()` returns `icc` when the container carries a profile, and `encode()` takes it as a third argument.
- `@sealpixel/core`: `render()` and the editor's export pass the profile of the decoded source to the encoder. Pixels passed as a buffer carry what the buffer's `icc` field holds, if any.
- The native CLI's `render` does the same.
