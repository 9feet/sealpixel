---
'@sealpixel/ui': minor
---

The redact, annotate and crop tools now work with the keyboard alone. In the redact and annotate tools, Enter or Space on the focused image adds a region or a shape of the current kind at the centre of the view. The new element takes focus. The resize handles, the line ends, the turn knob and the crop handles and frame now take focus. Arrow keys resize or move by one screen pixel, and Shift gives ten. The turn knob is an ARIA slider: arrow keys turn by one degree, Shift and PageUp or PageDown by 15 degrees, and Home and End go to −180° and 180°. A held key changes the preview, and the release writes one update. After a resize or a crop from the keyboard, the live region of the editor gives the new size. Pointer behaviour does not change.
