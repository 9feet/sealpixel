---
'@sealpixel/ui': patch
---

editor: the selected redaction region, annotation shape and sticker can be worked from the keyboard. Every element on the stage is a focusable button, labelled by kind and number: Tab reaches it and selects it, the arrow keys move it by one screen pixel (ten with Shift) and write one update when the key is released, Delete or Backspace removes it, and Escape deselects it or drops a shape that is being drawn. A drawn or added element takes focus, so the keys work on it at once. After a deletion focus moves to a neighbouring element, or to the editor when none is left; an element that leaves while focused, through undo or the trash button, hands focus to the editor as well. `show-history="none"` still turns off only undo and redo. The rotate knob of a selected region or shape now carries the slider value attributes its role requires.
