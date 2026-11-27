---
'@sealpixel/ui': patch
---

The settings bar takes the height its content needs when the configured height is too small.

`line-height` is inherited, so it crosses the shadow boundary and the host
page decides how tall the panel's controls are. On a page with generous
typography — a landing page, a docs site — crop, finetune and annotate each
needed more than the 112px default, and WebKit lays these controls taller than
Blink does, so it showed up there first, on a phone.

Nothing scrolled. A fixed-height wrapping flex container has no scrollable
cross-axis overflow, so `overflow: auto` never produced a scrollbar and the
sticky choice row, which pins itself inside the scrollport, was dragged up over
the settings: the colour swatch half covered, the fill toggle hidden behind the
shapes.

The height is measured after each render and the bar grows to fit, still capped
by `34cqh` so a busy tool cannot take the stage. A bar whose content fits keeps
the configured height, so moving between tools does not resize the stage.
