//! Sealpixel rendering core.
//!
//! This crate is pure Rust with no runtime bindings. It owns the [`RenderPlan`]
//! wire format, the pipeline executor and every kernel and codec. The same code
//! runs natively (tests, CLI) and inside `sealpixel-wasm` (browser and server).
//!
//! Determinism rules:
//! - Transcendental float math that affects pixels goes through `libm`. The
//!   exact IEEE operations (`floor`, `ceil`, `trunc`, `sqrt`) use `f64`, and
//!   rounding uses [`math::round`], which matches `libm::round` bit for bit.
//! - No `mul_add`, no `HashMap` iteration in output-relevant code.
//! - Fixed codec parameters. Same input, same plan, same bytes, everywhere.

pub mod area;
pub mod assets;
pub mod budget;
pub mod c2pa;
pub mod codec;
pub mod error;
pub mod geometry;
pub mod hash;
pub mod image;
pub mod kernels;
pub mod manifest;
pub(crate) mod math;
pub mod pipeline;
pub mod plan;
pub mod raster;

pub use assets::AssetTable;
pub use error::{Error, Result};
pub use image::{Orientation, RgbaImage};
pub use plan::{RenderPlan, SourceInfo, Stage};

/// Version of the core crate, embedded in every render result so callers can
/// verify that client and server executed the same binary generation.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
