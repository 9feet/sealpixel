---
'@sealpixel/element': patch
---

When the render worker fails after its first answer, later calls now fail at once with `KERNEL_FAILED`. Before, they waited for the failed worker and never settled. When the `Worker` constructor throws, `createDefaultRenderer` now warns in the console before it renders inline, as it does when the worker script does not load.
