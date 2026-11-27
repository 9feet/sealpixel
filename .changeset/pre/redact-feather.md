---
'@sealpixel/plugin-redact': minor
---

Add a soft edge to redact regions. `redact.add` and `redact.update` take `feather`, in source pixels from 0 to 512. The soft edge lies only outside the region: every pixel that the region touches gets the full effect, in every mode, and the effect fades along a smoothstep curve to nothing at the distance `feather`. A `feather` of 0, the default, renders as before and stays out of the plan.

New options: `defaultFeather` (default 0), `featherRange` (default `{ min: 0, max: 512, step: 1 }`) and `feather` (default `true`). With `enforce`, a soft edge outside `featherRange` is rejected, and with `feather: false` every soft edge above 0 is rejected. The editor does not show a soft-edge control yet.
