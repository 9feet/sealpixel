---
'@sealpixel/ui': patch
'@sealpixel/plugin-crop': patch
---

crop: the rotation slider straightens within ±45° instead of ±180°; the ±90° buttons own the quarter turns, so the dial's whole width is a quarter of a turn and a drag moves a quarter as far per pixel. The slider keeps its straightening through a quarter turn, and at exactly ±45° it stays at the end it was put on. The stage eases a rotation hint into its angle, so a key press or a drag turns the picture instead of snapping it; the eased turn stops under `prefers-reduced-motion`. On every dial an arrow key now moves a hundredth of the range and Shift a tenth, each rounded to the step, instead of one step and ten; a key emits `slide` at once and `commit` once the keys have rested for 250 ms, so a held key moves the preview and writes one op, like a drag. Losing focus commits at once. A click on a dial now leaves the keyboard on it: the click's default focus move to the editor no longer undoes the focus the dial gives its input. A click that moves nothing no longer writes an op. The crop plugin's description of the `rotation` option names the slider's range.
