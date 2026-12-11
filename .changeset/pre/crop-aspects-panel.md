---
'@sealpixel/ui': minor
'@sealpixel/plugin-crop': minor
---

The crop tool has a new list of ratios, a custom ratio, an orientation switch and number fields.

- Breaking: the default `aspects` are Free, Original, Square, 3:2, 4:3, 5:4, 7:5, 16:9, 2:1 and 3:1. Before, they were Free, Original, Square, 16:9, 4:3 and 3:2.
- Breaking: a list of `aspects` with a free entry (`value: null`) permits every ratio. The tool then offers a custom ratio and both orientations of each entry, and `enforce` accepts every ratio. Before, `enforce` accepted the listed ratios only. A list without a free entry is as before.
- A ratio from the menu keeps the centre and the area of the frame. Before, it kept the top-left corner and the width. The frame keeps its orientation.
- An orientation button and Shift+X turn the frame from landscape to portrait and back. A quarter turn of the image turns the ratio with the frame.
- Number fields show the width and the height of the crop in source pixels and the angle. A typed value changes the frame about its centre. 0 gives the largest frame.
- `defaultAspect` takes -1 for the ratio of the source.
- Changed: a `defaultAspect` gives the largest centred frame of the ratio when an image loads. Before, the initial operation had the ratio only and the frame was the whole image.
- Changed: "Reset crop" gives the ratio from `defaultAspect` and the same frame. Before, it gave no ratio.
- The ratio menu shows the ratio of the crop after a reset and an undo, also when the user picked another entry before.
- A corner drag, a new frame and the largest frame take the other orientation of a ratio when the list has a free entry.
