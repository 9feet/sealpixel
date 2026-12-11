---
'@sealpixel/ui': minor
'@sealpixel/core': minor
---

Redact, assist and annotate show the picture with the turn and the flip of the crop, and a change of tool no longer shows a wrong frame.

- Fixed: after a crop with a rotation or a flip, redact, assist and annotate showed the image without them. The stage now turns the image before the crop, so the picture has the orientation of the result. The shapes stay in image space, and the edit log does not change.
- A new rectangle, ellipse or text box is straight on screen: on a tilted picture it gets a `rotation`. The arrow keys move a shape along the screen axes.
- New for a tool: `ctx.stage.axis` and `ctx.stage.vector(dx, dy)` give the turn of the stage. `ctx.stage.toImage` goes through the turn.
- Fixed: when the crop tool closes, the result first showed at the top left corner of the image and moved from there. It now shows on top of the crop frame and moves from there.
- Fixed: after a change of tool, the frame or the shapes of the new tool lay on the picture of the tool before until the render was there. The stage now keeps the overlay and the clip of the tool before for that time. That overlay takes no pointer and no key.
- New in the session: `getPreviewTransform()` gives the transform that `setPreviewTransform` set. The editor uses it to see that two tools show the same view.
