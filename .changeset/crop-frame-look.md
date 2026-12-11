---
'@sealpixel/ui': minor
---

The crop tool has a new frame, and the view no longer changes after a release.

- The whole image stays on the stage while the crop tool is active. A mask darkens the part that the crop removes. Before, the preview was clipped to the crop half a second after a release, and the frame faded out.
- The frame has a corner handle at each corner and a bar on each edge, in place of eight round handles. An edge takes a drag along its whole length.
- During a drag, the handles are hidden and a rule-of-thirds grid shows. Before, the grid showed all the time.
- Two labels give the size of the crop in source pixels.
- The mask is black in every theme. Before, it had the background colour of the theme.
- New custom properties set the colours: `--sealpixel-crop-mask`, `--sealpixel-crop-mask-opacity`, `--sealpixel-crop-handle`, `--sealpixel-crop-grid`, `--sealpixel-crop-label-bg`, `--sealpixel-crop-label-border` and `--sealpixel-crop-label-fg`.
