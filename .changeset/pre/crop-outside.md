---
'@sealpixel/plugin-crop': minor
'@sealpixel/ui': patch
---

The crop option `outside` decides what the frame may do at the edge of a rotated image, where the bounding box is larger than the picture. The default `forbid` keeps the frame on the picture: a handle drag stops at the turned image's edge and slides along it, and a rotation shrinks the frame where it must. `allow` lets the frame reach the box, where `fill` paints. UI only; the log carries `rect` and `rotation` either way.
