//! Pixel kernels. Each kernel is a pure function of its inputs and uses only
//! integer arithmetic or `libm` so that native and wasm agree bit for bit.

pub mod annotate;
pub mod blur;
pub mod color;
pub mod composite;
pub mod crop;
pub mod feather;
pub mod frame;
pub mod redact;
pub mod resize;
pub mod sticker;
pub mod watermark;
