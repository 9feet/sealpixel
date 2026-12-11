---
'@sealpixel/ui': minor
---

The crop tool takes a press outside the frame.

- A drag that starts near a corner, outside the frame, turns the image about the centre of the frame. A drag with Cmd held on an Apple system, or with Ctrl held on other systems, turns it from any point. A grid of straight lines shows during the turn. `--sealpixel-crop-turn-grid` sets its colour.
- A drag that starts further away draws a new frame. When the crop is the whole image, a drag on the image draws one too.
- A click on the image outside the frame gives the largest frame that the ratio permits.
- The rotation slider turns the image about the centre of the frame. Before, it turned the image about the image centre.
- A turn back gives the frame the size from before the turns. At 0° that can be the whole image. Before, one pixel on each side stayed outside the frame.
- Changed: a mouse drag outside the frame no longer moves the view in the crop tool. A wheel or two fingers move it. A double tap outside the frame no longer fits the view there. The zoom badge does.
- `ctx.hint` takes `pivot` with `rotate`: the point in preview pixels that the preview turns about. The stage keeps that point in place when the render lands.
- `GestureController` gives no drag and no tap for a pointer whose `pointerdown` has its default prevented. A second pointer ends that, so two fingers still pinch.
