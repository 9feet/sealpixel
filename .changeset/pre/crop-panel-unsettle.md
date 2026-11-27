---
'@sealpixel/ui': patch
---

The crop tool leaves the settled view when a panel change begins — from the first movement of the rotation slider, and on a 90° step, a flip or an aspect ratio — so the surroundings appear, dimmed, and show what swings into the frame while it is being aimed. It settles onto the result again once the change rests, as it does after a handle drag. Before, only the scrim came back, over a stage that was still clipped to the crop.

Releasing the rotation slider no longer flashes the unrotated picture: the hint stays until the render with the new rotation lands, and the stage gives the hint the scale its own fit will apply to the rotated bounding box, so the render lands where the hint already is. `UiToolContext.hint` accepts `rotate` in radians for this.

A change of angle no longer grows the crop. The crop rect is normalised to the rotated bounding box, so an untouched rect covered more pixels the further the image was turned, and one at the box's edge took in empty area. The slider now keeps the frame where it is at its size in pixels and shrinks it into the turned image where it must; the 90° buttons turn the crop with the image. The log still gets a plain `crop.set`.
