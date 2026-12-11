---
'@sealpixel/ui': minor
---

A drag of the crop frame follows new rules.

- A corner or an edge pulled past the fixed side turns the frame over. Before, the frame stopped at 2 % of the image.
- The smallest frame is one screen pixel on a side.
- With a ratio set, the longer pull of a corner gives the size, and an edge grows the frame equally on both sides of its middle. Before, an edge kept the top or the left side.
- Shift holds the ratio of a frame that has no ratio set. Alt resizes the frame about its centre. Escape cancels the drag.
- A corner turns a ratio from landscape to portrait when `aspects` has the ratio in both orientations.
- Breaking: `applyDrag` is no longer an export of `@sealpixel/ui`.
