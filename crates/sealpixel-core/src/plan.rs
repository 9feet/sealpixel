use serde::{Deserialize, Serialize};

/// Current wire-format version of [`RenderPlan`]. Bumped on any breaking change
/// to the stage schema. The TypeScript side generates its type from this crate.
pub const PLAN_VERSION: u32 = 1;

/// Longest text, in characters, of one annotate text shape or text watermark.
pub const MAX_TEXT_CHARS: usize = 10_000;

/// Largest redact amount (cell size or blur diameter) in logical pixels. The
/// redact plugin accepts the same range.
pub const MAX_REDACT_AMOUNT: f64 = 4096.0;

/// Largest redact soft edge (feather) in logical pixels. The redact plugin
/// accepts the same range.
pub const MAX_REDACT_FEATHER: f64 = 512.0;

/// Largest turn, either way, of a turned area (a redact rect or ellipse, an
/// annotate rect, ellipse or text), in radians: one full turn. The kernels
/// take the angle as `f32`. A larger angle loses precision there, or becomes
/// infinite, and the render then differs from the polygon that C2PA, the
/// budget and the editor compute in `f64`.
pub const MAX_AREA_ROTATION: f64 = core::f64::consts::TAU;

/// True for a finite turn within one full turn either way.
pub fn area_rotation_ok(rotation: f64) -> bool {
    rotation.is_finite() && rotation.abs() <= MAX_AREA_ROTATION
}

/// Largest resize target side in logical pixels, the largest side of an image.
pub const MAX_RESIZE_SIDE: u32 = crate::RgbaImage::MAX_SIDE;

/// True when `r` lies in the range the redact and crop plugins accept: `x`
/// and `y` in 0..=1, `width` and `height` in (0, 1].
fn unit_rect(r: &Rect) -> bool {
    let unit = |v: f64| (0.0..=1.0).contains(&v);
    unit(r.x) && unit(r.y) && r.width > 0.0 && r.width <= 1.0 && r.height > 0.0 && r.height <= 1.0
}

fn check_text_length(text: &str) -> crate::Result<()> {
    if text.chars().count() > MAX_TEXT_CHARS {
        return Err(crate::Error::InvalidPlan(format!(
            "text is longer than {MAX_TEXT_CHARS} characters"
        )));
    }
    Ok(())
}

/// Logical (full-resolution) dimensions of the source image after EXIF
/// orientation. The buffer handed to the executor may be a smaller working copy.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(deny_unknown_fields)]
pub struct SourceInfo {
    pub width: u32,
    pub height: u32,
}

/// Normalised rectangle, 0..1 in the space named by the stage.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(deny_unknown_fields)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Rect {
    pub const FULL: Rect = Rect {
        x: 0.0,
        y: 0.0,
        width: 1.0,
        height: 1.0,
    };
}

/// sRGB colour with straight alpha, 0..1 per channel.
pub type Color = [f64; 4];

/// Colour adjustments. All parameters are identity at their defaults.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ColorStage {
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub brightness: f64,
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub contrast: f64,
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub saturation: f64,
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub exposure: f64,
    #[serde(default = "one")]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub gamma: f64,
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub clarity: f64,
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub vignette: f64,
    /// 4x5 colour matrix (rows r, g, b, a; columns r, g, b, a, offset). Identity when absent.
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub matrix: Option<[[f64; 5]; 4]>,
    /// Blend between identity (0) and the matrix (1).
    #[serde(default = "one")]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub strength: f64,
}

fn one() -> f64 {
    1.0
}

impl Default for ColorStage {
    fn default() -> Self {
        Self {
            brightness: 0.0,
            contrast: 0.0,
            saturation: 0.0,
            exposure: 0.0,
            gamma: 1.0,
            clarity: 0.0,
            vignette: 0.0,
            matrix: None,
            strength: 1.0,
        }
    }
}

/// Flip, rotate about the centre, then crop a rectangle of the rotated bounding box.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CropStage {
    /// Radians, clockwise positive in image space (y down).
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub rotation: f64,
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<bool>", optional))]
    pub flip_x: bool,
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<bool>", optional))]
    pub flip_y: bool,
    /// In rotated-bounding-box space, 0..1.
    #[serde(default = "full_rect")]
    #[cfg_attr(feature = "ts", ts(as = "Option<Rect>", optional))]
    pub rect: Rect,
    /// Colour for areas outside the source. Transparent when absent.
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub fill: Option<Color>,
    /// Alpha mask applied to the crop output, for round avatars. Absent = none.
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub mask: Option<CropMask>,
}

/// Shape that keeps its interior; everything outside becomes transparent.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "lowercase")]
pub enum CropMask {
    /// The ellipse inscribed in the output rectangle; a circle for square crops.
    Circle,
}

fn full_rect() -> Rect {
    Rect::FULL
}

/// A region in normalised image space: a rect or an ellipse, each turned
/// about its centre, or a closed polygon.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
pub enum Region {
    Rect {
        rect: Rect,
        /// Radians, clockwise, about the rect centre, in pixel space. Left
        /// out of the JSON at zero, so a plan without turns serialises as it
        /// did before the field existed.
        #[serde(default, skip_serializing_if = "is_zero")]
        #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
        rotation: f64,
    },
    /// The ellipse inscribed in `rect`.
    Ellipse {
        rect: Rect,
        /// Radians, clockwise, about the rect centre, in pixel space. Left
        /// out of the JSON at zero, so a plan without turns serialises as it
        /// did before the field existed.
        #[serde(default, skip_serializing_if = "is_zero")]
        #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
        rotation: f64,
    },
    /// Closed polygon, at least three points.
    Path { points: Vec<[f64; 2]> },
}

fn is_zero(v: &f64) -> bool {
    *v == 0.0
}

/// Stroke style. Width is in logical source pixels.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Stroke {
    pub color: Color,
    pub width: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "lowercase")]
pub enum TextAlign {
    Left,
    Center,
    Right,
}

/// A vector shape in normalised image space. Lengths are logical source pixels.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(
    tag = "kind",
    rename_all = "lowercase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Shape {
    Rect {
        rect: Rect,
        #[serde(default)]
        #[cfg_attr(feature = "ts", ts(optional))]
        stroke: Option<Stroke>,
        #[serde(default)]
        #[cfg_attr(feature = "ts", ts(optional))]
        fill: Option<Color>,
        /// Corner radius in logical pixels.
        #[serde(default)]
        #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
        radius: f64,
        /// Radians, clockwise, about the rect centre.
        #[serde(default)]
        #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
        rotation: f64,
    },
    Ellipse {
        rect: Rect,
        #[serde(default)]
        #[cfg_attr(feature = "ts", ts(optional))]
        stroke: Option<Stroke>,
        #[serde(default)]
        #[cfg_attr(feature = "ts", ts(optional))]
        fill: Option<Color>,
        /// Radians, clockwise, about the rect centre.
        #[serde(default)]
        #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
        rotation: f64,
    },
    Line {
        from: [f64; 2],
        to: [f64; 2],
        stroke: Stroke,
    },
    Arrow {
        from: [f64; 2],
        to: [f64; 2],
        stroke: Stroke,
        /// Head length in logical pixels; defaults to four stroke widths.
        #[serde(default)]
        #[cfg_attr(feature = "ts", ts(optional))]
        head: Option<f64>,
    },
    Path {
        points: Vec<[f64; 2]>,
        stroke: Stroke,
        #[serde(default)]
        #[cfg_attr(feature = "ts", ts(as = "Option<bool>", optional))]
        closed: bool,
        #[serde(default)]
        #[cfg_attr(feature = "ts", ts(optional))]
        fill: Option<Color>,
    },
    Text {
        /// Top-left anchor and wrap width. Height is advisory for the UI.
        rect: Rect,
        text: String,
        /// Asset id of a TrueType or OpenType font.
        font: String,
        /// Font size in logical pixels.
        size: f64,
        color: Color,
        #[serde(default = "default_align")]
        #[cfg_attr(feature = "ts", ts(as = "Option<TextAlign>", optional))]
        align: TextAlign,
        /// Multiplier of the font size.
        #[serde(default = "default_line_height")]
        #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
        line_height: f64,
        #[serde(default)]
        #[cfg_attr(feature = "ts", ts(optional))]
        background: Option<Color>,
        /// Background padding in logical pixels.
        #[serde(default)]
        #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
        padding: f64,
        /// Radians, clockwise, about the rect centre.
        #[serde(default)]
        #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
        rotation: f64,
    },
}

fn default_align() -> TextAlign {
    TextAlign::Left
}

fn default_line_height() -> f64 {
    1.2
}

/// Draws shapes and text over the image in image space.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AnnotateStage {
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<Vec<Shape>>", optional))]
    pub shapes: Vec<Shape>,
}

/// An image asset placed in crop space.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Sticker {
    /// Asset id of a PNG, JPEG or WebP.
    pub asset: String,
    /// Placement in crop space, 0..1.
    pub rect: Rect,
    /// Radians, clockwise, about the rect centre.
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub rotation: f64,
    #[serde(default = "one")]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub opacity: f64,
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<bool>", optional))]
    pub flip_x: bool,
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<bool>", optional))]
    pub flip_y: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StickerStage {
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<Vec<Sticker>>", optional))]
    pub items: Vec<Sticker>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "lowercase")]
pub enum FrameKind {
    /// Border of `thickness` inside the image edges.
    Solid,
    /// Thin line inset by `thickness` from the edges.
    Inset,
    /// Border with a taller bottom edge.
    Polaroid,
}

/// Draws a frame inside the image bounds. Dimensions do not change.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FrameStage {
    /// Named `style` because `kind` is the stage discriminator.
    pub style: FrameKind,
    pub color: Color,
    /// Logical pixels.
    pub thickness: f64,
    /// Corner radius of the inner edge, logical pixels.
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub radius: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(
    tag = "kind",
    rename_all = "lowercase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WatermarkSource {
    Asset {
        asset: String,
    },
    Text {
        text: String,
        font: String,
        color: Color,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "lowercase")]
pub enum Anchor {
    Tl,
    Tc,
    Tr,
    Cl,
    C,
    Cr,
    Bl,
    Bc,
    Br,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Tile {
    /// Gaps between tiles, logical pixels.
    pub gap_x: f64,
    pub gap_y: f64,
    /// Radians, applied to every tile about its centre.
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub rotation: f64,
}

/// One stamp (image or text) at an anchor, or tiled across the image.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WatermarkStage {
    pub source: WatermarkSource,
    #[serde(default = "default_anchor")]
    #[cfg_attr(feature = "ts", ts(as = "Option<Anchor>", optional))]
    pub anchor: Anchor,
    /// Distance from the edges, logical pixels.
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub margin: f64,
    /// Stamp width as a fraction of the image width (text: font size as a fraction).
    #[serde(default = "default_scale")]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub scale: f64,
    #[serde(default = "one")]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub opacity: f64,
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub tile: Option<Tile>,
}

fn default_anchor() -> Anchor {
    Anchor::Br
}

fn default_scale() -> f64 {
    0.2
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "lowercase")]
pub enum RedactMode {
    Pixelate,
    Blur,
    /// Blocks coloured from the pixels around the region, never from the pixels
    /// inside it. The output carries no information about what it covers.
    Mosaic,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Redaction {
    pub region: Region,
    pub mode: RedactMode,
    /// Pixelate or mosaic cell size, or blur diameter, in logical source pixels.
    pub amount: f64,
    /// Width of the soft edge outside the region, in logical source pixels.
    /// Every pixel the region touches gets the full effect. Outside, the
    /// effect fades to nothing at this distance. Zero is a hard edge, and is
    /// left out of the JSON.
    #[serde(default, skip_serializing_if = "is_zero")]
    #[cfg_attr(feature = "ts", ts(as = "Option<f64>", optional))]
    pub feather: f64,
}

/// Pixelate, blur or mosaic regions. Coordinates are in the stage input's image space.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RedactStage {
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<Vec<Redaction>>", optional))]
    pub regions: Vec<Redaction>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "lowercase")]
pub enum Fit {
    Contain,
    Cover,
    Fill,
}

/// Scale to a target size in logical output pixels.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ResizeStage {
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub width: Option<u32>,
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub height: Option<u32>,
    #[serde(default = "default_fit")]
    #[cfg_attr(feature = "ts", ts(as = "Option<Fit>", optional))]
    pub fit: Fit,
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<bool>", optional))]
    pub upscale: bool,
}

fn default_fit() -> Fit {
    Fit::Contain
}

/// One stage of the fixed-order pipeline. An absent stage is the identity.
/// Order is enforced by the TypeScript compiler, not by the executor.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Stage {
    Color(ColorStage),
    Redact(RedactStage),
    Annotate(AnnotateStage),
    Crop(CropStage),
    Sticker(StickerStage),
    Frame(FrameStage),
    Watermark(WatermarkStage),
    Resize(ResizeStage),
}

impl Stage {
    pub fn name(&self) -> &'static str {
        match self {
            Stage::Color(_) => "color",
            Stage::Redact(_) => "redact",
            Stage::Annotate(_) => "annotate",
            Stage::Crop(_) => "crop",
            Stage::Sticker(_) => "sticker",
            Stage::Frame(_) => "frame",
            Stage::Watermark(_) => "watermark",
            Stage::Resize(_) => "resize",
        }
    }
}

/// The flat, versioned plan the executor runs. This is not the edit log: the
/// TypeScript `compile()` reduces the log to this structure.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "plan.ts"))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RenderPlan {
    pub version: u32,
    pub source: SourceInfo,
    /// 1.0 for a truth render, below 1.0 when the buffer is a working copy.
    pub buffer_scale: f64,
    #[serde(default)]
    #[cfg_attr(feature = "ts", ts(as = "Option<Vec<Stage>>", optional))]
    pub stages: Vec<Stage>,
}

impl RenderPlan {
    /// Identity plan: no stages, truth scale.
    pub fn identity(width: u32, height: u32) -> Self {
        Self {
            version: PLAN_VERSION,
            source: SourceInfo { width, height },
            buffer_scale: 1.0,
            stages: Vec::new(),
        }
    }

    pub fn from_json(json: &str) -> crate::Result<Self> {
        let plan: Self =
            serde_json::from_str(json).map_err(|e| crate::Error::InvalidPlan(e.to_string()))?;
        plan.validate()?;
        Ok(plan)
    }

    pub fn validate(&self) -> crate::Result<()> {
        if self.version != PLAN_VERSION {
            return Err(crate::Error::InvalidPlan(format!(
                "unsupported plan version {} (expected {})",
                self.version, PLAN_VERSION
            )));
        }
        if !(self.buffer_scale > 0.0 && self.buffer_scale <= 1.0) {
            return Err(crate::Error::InvalidPlan(format!(
                "bufferScale {} out of range (0, 1]",
                self.buffer_scale
            )));
        }
        if self.source.width == 0 || self.source.height == 0 {
            return Err(crate::Error::InvalidPlan(
                "source dimensions must be positive".into(),
            ));
        }
        for stage in &self.stages {
            match stage {
                Stage::Crop(c) => {
                    if !c.rotation.is_finite() || !unit_rect(&c.rect) {
                        return Err(crate::Error::InvalidPlan(
                            "crop rotation must be finite, rect x and y in 0..1, width and height in (0, 1]".into(),
                        ));
                    }
                }
                Stage::Redact(r) => {
                    for red in &r.regions {
                        if !(red.amount > 0.0 && red.amount <= MAX_REDACT_AMOUNT) {
                            return Err(crate::Error::InvalidPlan(format!(
                                "redact amount must be in (0, {MAX_REDACT_AMOUNT}]"
                            )));
                        }
                        if !(0.0..=MAX_REDACT_FEATHER).contains(&red.feather) {
                            return Err(crate::Error::InvalidPlan(format!(
                                "redact feather must be in 0..={MAX_REDACT_FEATHER}"
                            )));
                        }
                        match &red.region {
                            Region::Rect { rect, rotation }
                            | Region::Ellipse { rect, rotation } => {
                                if !unit_rect(rect) || !area_rotation_ok(*rotation) {
                                    return Err(crate::Error::InvalidPlan(
                                        "redact rect and ellipse need x and y in 0..1, width and height in (0, 1], a rotation within -2π..2π".into(),
                                    ));
                                }
                            }
                            Region::Path { points } => {
                                let unit = |v: f64| (0.0..=1.0).contains(&v);
                                if points.len() < 3
                                    || !points.iter().all(|p| unit(p[0]) && unit(p[1]))
                                {
                                    return Err(crate::Error::InvalidPlan(
                                        "redact path needs at least three points in 0..1".into(),
                                    ));
                                }
                            }
                        }
                    }
                }
                Stage::Annotate(a) => {
                    for shape in &a.shapes {
                        shape.validate()?;
                    }
                }
                Stage::Sticker(st) => {
                    for item in &st.items {
                        let r = item.rect;
                        let ok = [r.x, r.y, r.width, r.height, item.rotation, item.opacity]
                            .iter()
                            .all(|v| v.is_finite())
                            && r.width > 0.0
                            && r.height > 0.0
                            && (0.0..=1.0).contains(&item.opacity)
                            && !item.asset.is_empty();
                        if !ok {
                            return Err(crate::Error::InvalidPlan(
                                "sticker has invalid geometry".into(),
                            ));
                        }
                    }
                }
                Stage::Frame(f) => {
                    if !f.thickness.is_finite()
                        || f.thickness < 0.0
                        || !f.radius.is_finite()
                        || f.radius < 0.0
                    {
                        return Err(crate::Error::InvalidPlan(
                            "frame thickness and radius must be non-negative".into(),
                        ));
                    }
                }
                Stage::Watermark(w) => {
                    if let WatermarkSource::Text { text, .. } = &w.source {
                        check_text_length(text)?;
                    }
                    let ok = w.margin.is_finite()
                        && w.margin >= 0.0
                        && w.scale.is_finite()
                        && w.scale > 0.0
                        && (0.0..=1.0).contains(&w.opacity)
                        && w.tile.as_ref().is_none_or(|t| {
                            t.gap_x.is_finite()
                                && t.gap_y.is_finite()
                                && t.rotation.is_finite()
                                && t.gap_x >= 0.0
                                && t.gap_y >= 0.0
                        })
                        && match &w.source {
                            WatermarkSource::Asset { asset } => !asset.is_empty(),
                            WatermarkSource::Text { text, font, .. } => {
                                !font.is_empty() && !text.is_empty()
                            }
                        };
                    if !ok {
                        return Err(crate::Error::InvalidPlan(
                            "watermark has invalid parameters".into(),
                        ));
                    }
                }
                Stage::Resize(r) => {
                    let side_ok =
                        |v: Option<u32>| v.is_none_or(|v| (1..=MAX_RESIZE_SIDE).contains(&v));
                    if !side_ok(r.width) || !side_ok(r.height) {
                        return Err(crate::Error::InvalidPlan(format!(
                            "resize target must be in 1..={MAX_RESIZE_SIDE}"
                        )));
                    }
                }
                Stage::Color(c) => {
                    let values = [
                        c.brightness,
                        c.contrast,
                        c.saturation,
                        c.exposure,
                        c.gamma,
                        c.clarity,
                        c.vignette,
                        c.strength,
                    ];
                    if !values.iter().all(|v| v.is_finite()) || c.gamma <= 0.0 {
                        return Err(crate::Error::InvalidPlan(
                            "color parameters must be finite, gamma positive".into(),
                        ));
                    }
                }
            }
        }
        Ok(())
    }

    pub fn to_json(&self) -> String {
        serde_json::to_string(self).expect("RenderPlan is always serializable")
    }
}

impl Shape {
    fn validate(&self) -> crate::Result<()> {
        if let Shape::Text { text, .. } = self {
            check_text_length(text)?;
        }
        let finite = |v: &[f64]| v.iter().all(|x| x.is_finite());
        let rect_ok =
            |r: &Rect| finite(&[r.x, r.y, r.width, r.height]) && r.width >= 0.0 && r.height >= 0.0;
        let stroke_ok = |s: &Option<Stroke>| {
            s.as_ref()
                .is_none_or(|s| s.width.is_finite() && s.width >= 0.0)
        };
        let ok = match self {
            Shape::Rect {
                rect,
                stroke,
                radius,
                rotation,
                ..
            } => {
                rect_ok(rect)
                    && stroke_ok(stroke)
                    && radius.is_finite()
                    && *radius >= 0.0
                    && area_rotation_ok(*rotation)
            }
            Shape::Ellipse {
                rect,
                stroke,
                rotation,
                ..
            } => rect_ok(rect) && stroke_ok(stroke) && area_rotation_ok(*rotation),
            Shape::Line { from, to, stroke } => {
                finite(from) && finite(to) && stroke.width.is_finite() && stroke.width > 0.0
            }
            Shape::Arrow {
                from,
                to,
                stroke,
                head,
            } => {
                finite(from)
                    && finite(to)
                    && stroke.width.is_finite()
                    && stroke.width > 0.0
                    && head.is_none_or(|h| h.is_finite() && h >= 0.0)
            }
            Shape::Path { points, stroke, .. } => {
                points.len() >= 2
                    && points.iter().all(|p| finite(p))
                    && stroke.width.is_finite()
                    && stroke.width >= 0.0
            }
            Shape::Text {
                rect,
                size,
                line_height,
                padding,
                font,
                rotation,
                ..
            } => {
                area_rotation_ok(*rotation)
                    && rect_ok(rect)
                    && size.is_finite()
                    && *size > 0.0
                    && line_height.is_finite()
                    && *line_height > 0.0
                    && padding.is_finite()
                    && *padding >= 0.0
                    && !font.is_empty()
            }
        };
        if ok {
            Ok(())
        } else {
            Err(crate::Error::InvalidPlan(
                "annotate shape has invalid geometry".into(),
            ))
        }
    }
}

impl CropStage {
    /// Identity crop. Available to tests in other modules.
    #[doc(hidden)]
    pub fn default_for_test() -> Self {
        Self {
            rotation: 0.0,
            flip_x: false,
            flip_y: false,
            rect: Rect::FULL,
            fill: None,
            mask: None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identity_round_trips_through_json() {
        let plan = RenderPlan::identity(640, 480);
        let json = plan.to_json();
        assert_eq!(
            json,
            r#"{"version":1,"source":{"width":640,"height":480},"bufferScale":1.0,"stages":[]}"#
        );
        assert_eq!(RenderPlan::from_json(&json).unwrap(), plan);
    }

    #[test]
    fn stages_parse_with_defaults() {
        let plan = RenderPlan::from_json(
            r#"{"version":1,"source":{"width":10,"height":10},"bufferScale":1,
                "stages":[{"kind":"color","brightness":0.2},{"kind":"crop","rotation":0.5},{"kind":"resize","width":5}]}"#,
        )
        .unwrap();
        assert_eq!(plan.stages.len(), 3);
        match &plan.stages[0] {
            Stage::Color(c) => {
                assert_eq!(c.brightness, 0.2);
                assert_eq!(c.gamma, 1.0);
            }
            _ => panic!(),
        }
        match &plan.stages[1] {
            Stage::Crop(c) => assert_eq!(c.rect, Rect::FULL),
            _ => panic!(),
        }
        match &plan.stages[2] {
            Stage::Resize(r) => assert_eq!(r.fit, Fit::Contain),
            _ => panic!(),
        }
    }

    #[test]
    fn rejects_unknown_fields_bad_version_and_bad_values() {
        let bad = [
            r#"{"version":1,"source":{"width":1,"height":1},"bufferScale":1,"stages":[],"extra":1}"#,
            r#"{"version":2,"source":{"width":1,"height":1},"bufferScale":1}"#,
            r#"{"version":1,"source":{"width":1,"height":1},"bufferScale":1,"stages":[{"kind":"noop"}]}"#,
            r#"{"version":1,"source":{"width":1,"height":1},"bufferScale":1,"stages":[{"kind":"crop","rect":{"x":0,"y":0,"width":0,"height":1}}]}"#,
            r#"{"version":1,"source":{"width":1,"height":1},"bufferScale":1,"stages":[{"kind":"resize","width":0}]}"#,
            r#"{"version":1,"source":{"width":1,"height":1},"bufferScale":1,"stages":[{"kind":"color","gamma":0}]}"#,
        ];
        for json in bad {
            assert_eq!(
                RenderPlan::from_json(json).unwrap_err().code(),
                "INVALID_PLAN",
                "{json}"
            );
        }
    }

    #[test]
    fn a_redact_rotation_must_be_finite_and_within_one_turn() {
        for region in [
            Region::Rect {
                rect: Rect::FULL,
                rotation: f64::NAN,
            },
            Region::Ellipse {
                rect: Rect::FULL,
                rotation: f64::INFINITY,
            },
            // Finite in f64, but infinite as the f32 the kernel takes.
            Region::Rect {
                rect: Rect::FULL,
                rotation: 1e39,
            },
            // Finite as f32 too, but another angle than the f64 polygon.
            Region::Ellipse {
                rect: Rect::FULL,
                rotation: -1e7,
            },
            Region::Rect {
                rect: Rect::FULL,
                rotation: MAX_AREA_ROTATION + 1e-9,
            },
        ] {
            let mut plan = RenderPlan::identity(4, 4);
            plan.stages.push(Stage::Redact(RedactStage {
                regions: vec![Redaction {
                    region,
                    mode: RedactMode::Mosaic,
                    amount: 8.0,
                    feather: 0.0,
                }],
            }));
            assert_eq!(plan.validate().unwrap_err().code(), "INVALID_PLAN");
        }
    }

    #[test]
    fn an_annotate_turn_must_stay_within_one_turn() {
        let ellipse = |rotation| Shape::Ellipse {
            rect: Rect::FULL,
            stroke: None,
            fill: None,
            rotation,
        };
        assert!(ellipse(-MAX_AREA_ROTATION).validate().is_ok());
        for rotation in [1e39, 1e7, -MAX_AREA_ROTATION - 1e-9] {
            assert_eq!(
                ellipse(rotation).validate().unwrap_err().code(),
                "INVALID_PLAN"
            );
        }
    }

    #[test]
    fn a_rotation_of_zero_is_left_out_of_the_json() {
        let json = r#"{"kind":"rect","rect":{"x":0.0,"y":0.0,"width":1.0,"height":1.0}}"#;
        let parsed: Region = serde_json::from_str(json).unwrap();
        assert_eq!(
            parsed,
            Region::Rect {
                rect: Rect::FULL,
                rotation: 0.0
            }
        );
        assert_eq!(serde_json::to_string(&parsed).unwrap(), json);
        let ellipse: Region = serde_json::from_str(
            r#"{"kind":"ellipse","rect":{"x":0,"y":0,"width":1,"height":1},"rotation":0.5}"#,
        )
        .unwrap();
        assert_eq!(
            ellipse,
            Region::Ellipse {
                rect: Rect::FULL,
                rotation: 0.5
            }
        );
    }
}
