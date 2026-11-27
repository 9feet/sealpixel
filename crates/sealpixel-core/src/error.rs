use thiserror::Error;

/// Every failure the core can report. Variant names are stable and are mapped
/// to string codes across the WASM boundary.
#[derive(Debug, Error)]
pub enum Error {
    #[error("decode failed: {0}")]
    Decode(String),
    #[error("encode failed: {0}")]
    Encode(String),
    #[error("unsupported format: {0}")]
    UnsupportedFormat(String),
    #[error("invalid plan: {0}")]
    InvalidPlan(String),
    #[error("image dimensions {width}x{height} exceed the limit")]
    TooLarge { width: u32, height: u32 },
    #[error(
        "the render needs more work than its limit of {limit} units; use fewer or smaller regions, shapes, stickers or glyphs"
    )]
    WorkLimit { limit: u64 },
    #[error("asset \"{0}\" is not loaded")]
    MissingAsset(String),
    #[error(
        "plan expects {source_width}x{source_height} at bufferScale {buffer_scale}, got {width}x{height}"
    )]
    SourceMismatch {
        source_width: u32,
        source_height: u32,
        buffer_scale: f64,
        width: u32,
        height: u32,
    },
    #[error("buffer length {actual} does not match {expected} for {width}x{height} RGBA")]
    BufferMismatch {
        width: u32,
        height: u32,
        expected: usize,
        actual: usize,
    },
}

pub type Result<T> = core::result::Result<T, Error>;

impl Error {
    /// Stable machine-readable code for the FFI layer.
    pub fn code(&self) -> &'static str {
        match self {
            Error::Decode(_) => "DECODE_FAILED",
            Error::Encode(_) => "ENCODE_FAILED",
            Error::UnsupportedFormat(_) => "UNSUPPORTED_FORMAT",
            Error::InvalidPlan(_) => "INVALID_PLAN",
            Error::TooLarge { .. } | Error::WorkLimit { .. } => "TOO_LARGE",
            Error::MissingAsset(_) => "MISSING_ASSET",
            Error::BufferMismatch { .. } => "BUFFER_MISMATCH",
            Error::SourceMismatch { .. } => "SOURCE_MISMATCH",
        }
    }
}
