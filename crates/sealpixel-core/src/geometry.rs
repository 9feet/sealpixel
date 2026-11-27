//! The only place where trigonometry and rounding happen.
//!
//! `resolve` computes, for every stage, the logical (full-resolution) and
//! actual (buffer, possibly working copy) dimensions plus the affine transform a
//! kernel needs. TypeScript never recomputes any of this; the UI asks the
//! core through `resolve_geometry`.
//!
//! Every float operation goes through `libm` so native and wasm agree bit for
//! bit. Rounding is round-half-away-from-zero via `libm::round`.

use serde::{Deserialize, Serialize};

use crate::plan::{Fit, RenderPlan, Stage};
use crate::{Error, Result, RgbaImage};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "geometry.ts"))]
#[serde(deny_unknown_fields)]
pub struct Size {
    pub width: u32,
    pub height: u32,
}

impl Size {
    pub const fn new(width: u32, height: u32) -> Self {
        Self { width, height }
    }
}

/// Affine transform `[a, b, c, d, e, f]` mapping `(x, y)` to
/// `(a*x + c*y + e, b*x + d*y + f)`.
pub type Affine = [f64; 6];

/// Geometry of one stage in both coordinate systems.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "geometry.ts"))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StageGeometry {
    pub name: String,
    pub logical_in: Size,
    pub logical_out: Size,
    pub actual_in: Size,
    pub actual_out: Size,
    /// Crop only: maps actual output pixel coordinates to actual input pixel
    /// coordinates (inverse mapping, what the sampler needs).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub transform: Option<Affine>,
    /// Resize with `cover`: the source rectangle (actual px) that is scaled to the output.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub crop_rect: Option<[f64; 4]>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[cfg_attr(feature = "ts", ts(export, export_to = "geometry.ts"))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Geometry {
    pub stages: Vec<StageGeometry>,
    pub logical_out: Size,
    pub actual_out: Size,
    /// `actual_in.width / logical_in.width` of the source: the buffer scale.
    pub scale: f64,
}

/// Rounds half away from zero and clamps to at least one pixel.
pub fn round_px(value: f64) -> u32 {
    let r = libm::round(value);
    if r < 1.0 {
        1
    } else if r > u32::MAX as f64 {
        u32::MAX
    } else {
        r as u32
    }
}

/// Resolves the geometry for `plan` executed on a buffer of `actual` size.
pub fn resolve(plan: &RenderPlan, actual: Size) -> Result<Geometry> {
    let mut logical = Size::new(plan.source.width, plan.source.height);
    if actual.width == 0 || actual.height == 0 {
        return Err(Error::InvalidPlan(
            "actual dimensions must be positive".into(),
        ));
    }
    let scale = actual.width as f64 / logical.width as f64;
    // Only a working copy caps a resize at its own size. A truth render must produce
    // the logical output, or `upscale` would never enlarge the final image.
    let working_copy = plan.buffer_scale < 1.0 || scale < 1.0;
    let mut actual = actual;
    let mut stages = Vec::with_capacity(plan.stages.len());
    for stage in &plan.stages {
        let g = match stage {
            Stage::Color(_)
            | Stage::Redact(_)
            | Stage::Annotate(_)
            | Stage::Sticker(_)
            | Stage::Frame(_)
            | Stage::Watermark(_) => StageGeometry {
                name: stage.name().into(),
                logical_in: logical,
                logical_out: logical,
                actual_in: actual,
                actual_out: actual,
                transform: None,
                crop_rect: None,
            },
            Stage::Crop(c) => {
                let (logical_out, _) =
                    crop_output(logical, c.rotation, c.rect.width, c.rect.height);
                let (actual_out, transform) = crop_actual(actual, c, scale_for(logical, actual));
                StageGeometry {
                    name: "crop".into(),
                    logical_in: logical,
                    logical_out,
                    actual_in: actual,
                    actual_out,
                    transform: Some(transform),
                    crop_rect: None,
                }
            }
            Stage::Resize(r) => {
                let logical_out = resize_output(logical, r.width, r.height, r.fit, r.upscale);
                let s = scale_for(logical, actual);
                let mut actual_out = Size::new(
                    round_px(logical_out.width as f64 * s),
                    round_px(logical_out.height as f64 * s),
                );
                // A working copy is never upscaled: cap its output at its input.
                if working_copy
                    && (actual_out.width > actual.width || actual_out.height > actual.height)
                {
                    let k = libm::fmin(
                        actual.width as f64 / actual_out.width as f64,
                        actual.height as f64 / actual_out.height as f64,
                    );
                    actual_out = Size::new(
                        round_px(actual_out.width as f64 * k),
                        round_px(actual_out.height as f64 * k),
                    );
                }
                let crop_rect = match r.fit {
                    Fit::Cover => Some(cover_rect(actual, actual_out)),
                    _ => None,
                };
                StageGeometry {
                    name: "resize".into(),
                    logical_in: logical,
                    logical_out,
                    actual_in: actual,
                    actual_out,
                    transform: None,
                    crop_rect,
                }
            }
        };
        // Refuse a stage output the kernels could not allocate, for example an
        // upscale beyond `RgbaImage::MAX_PIXELS`.
        RgbaImage::check_dims(g.actual_out.width, g.actual_out.height)?;
        logical = g.logical_out;
        actual = g.actual_out;
        stages.push(g);
    }
    Ok(Geometry {
        stages,
        logical_out: logical,
        actual_out: actual,
        scale,
    })
}

fn scale_for(logical: Size, actual: Size) -> f64 {
    actual.width as f64 / logical.width as f64
}

/// Bounding box of `size` rotated by `rotation` radians.
pub fn rotated_bbox(size: Size, rotation: f64) -> (f64, f64) {
    let (s, c) = (
        libm::fabs(libm::sin(rotation)),
        libm::fabs(libm::cos(rotation)),
    );
    let w = size.width as f64;
    let h = size.height as f64;
    (w * c + h * s, w * s + h * c)
}

/// Output size of a crop plus the bounding box it was cut from.
fn crop_output(size: Size, rotation: f64, rect_w: f64, rect_h: f64) -> (Size, (f64, f64)) {
    let (bw, bh) = rotated_bbox(size, rotation);
    (
        Size::new(round_px(rect_w * bw), round_px(rect_h * bh)),
        (bw, bh),
    )
}

/// Actual output size and the inverse transform (output px to input px).
fn crop_actual(actual: Size, c: &crate::plan::CropStage, _scale: f64) -> (Size, Affine) {
    let (out, (bw, bh)) = crop_output(actual, c.rotation, c.rect.width, c.rect.height);
    let w = actual.width as f64;
    let h = actual.height as f64;
    let (sin, cos) = (libm::sin(c.rotation), libm::cos(c.rotation));
    // Forward: src -> centre -> flip -> rotate -> bbox origin -> crop origin.
    // Inverse composed below: out -> bbox -> centre -> rotate(-r) -> unflip -> src.
    let fx = if c.flip_x { -1.0 } else { 1.0 };
    let fy = if c.flip_y { -1.0 } else { 1.0 };
    // Point in output space: p. bbox = p + (rect.x*bw, rect.y*bh). centred = bbox - (bw/2, bh/2).
    // unrotated = R(-r) * centred. src = (fx*ux + w/2, fy*uy + h/2).
    // R(-r) = [cos, sin; -sin, cos] applied to (x, y): (cos*x + sin*y, -sin*x + cos*y).
    let ox = c.rect.x * bw - bw / 2.0;
    let oy = c.rect.y * bh - bh / 2.0;
    let a = fx * cos;
    let b = fy * -sin;
    let cc = fx * sin;
    let d = fy * cos;
    let e = fx * (cos * ox + sin * oy) + w / 2.0;
    let f = fy * (-sin * ox + cos * oy) + h / 2.0;
    (out, [a, b, cc, d, e, f])
}

fn resize_output(
    size: Size,
    width: Option<u32>,
    height: Option<u32>,
    fit: Fit,
    upscale: bool,
) -> Size {
    let w = size.width as f64;
    let h = size.height as f64;
    let clamp = |s: f64| if upscale { s } else { libm::fmin(s, 1.0) };
    match (width, height) {
        (None, None) => size,
        (Some(tw), None) => {
            let s = clamp(tw as f64 / w);
            Size::new(round_px(w * s), round_px(h * s))
        }
        (None, Some(th)) => {
            let s = clamp(th as f64 / h);
            Size::new(round_px(w * s), round_px(h * s))
        }
        (Some(tw), Some(th)) => match fit {
            Fit::Contain => {
                let s = clamp(libm::fmin(tw as f64 / w, th as f64 / h));
                Size::new(round_px(w * s), round_px(h * s))
            }
            Fit::Cover => {
                let s = clamp(libm::fmax(tw as f64 / w, th as f64 / h));
                // Output is the target box, limited by what the scaled source can fill.
                Size::new(
                    round_px(libm::fmin(tw as f64, w * s)),
                    round_px(libm::fmin(th as f64, h * s)),
                )
            }
            Fit::Fill => {
                let sw = clamp(tw as f64 / w);
                let sh = clamp(th as f64 / h);
                Size::new(round_px(w * sw), round_px(h * sh))
            }
        },
    }
}

/// Centred source rectangle `[x, y, width, height]` with the output's aspect ratio.
fn cover_rect(input: Size, output: Size) -> [f64; 4] {
    let iw = input.width as f64;
    let ih = input.height as f64;
    let target = output.width as f64 / output.height as f64;
    if iw / ih > target {
        let w = ih * target;
        [(iw - w) / 2.0, 0.0, w, ih]
    } else {
        let h = iw / target;
        [0.0, (ih - h) / 2.0, iw, h]
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::plan::{CropStage, Rect, ResizeStage};

    fn plan_with(stages: Vec<Stage>) -> RenderPlan {
        let mut p = RenderPlan::identity(400, 300);
        p.stages = stages;
        p
    }

    fn apply(t: &Affine, x: f64, y: f64) -> (f64, f64) {
        (t[0] * x + t[2] * y + t[4], t[1] * x + t[3] * y + t[5])
    }

    #[test]
    fn round_px_is_half_away_from_zero_and_at_least_one() {
        assert_eq!(round_px(2.5), 3);
        assert_eq!(round_px(2.4999), 2);
        assert_eq!(round_px(0.2), 1);
        assert_eq!(round_px(-3.0), 1);
    }

    #[test]
    fn identity_crop_is_identity_transform() {
        let g = resolve(
            &plan_with(vec![Stage::Crop(CropStage::default_for_test())]),
            Size::new(400, 300),
        )
        .unwrap();
        let s = &g.stages[0];
        assert_eq!(s.logical_out, Size::new(400, 300));
        assert_eq!(s.actual_out, Size::new(400, 300));
        let t = s.transform.unwrap();
        assert_eq!(apply(&t, 0.0, 0.0), (0.0, 0.0));
        assert_eq!(apply(&t, 400.0, 300.0), (400.0, 300.0));
    }

    #[test]
    fn rotate_90_swaps_dimensions_and_maps_corners() {
        let c = CropStage {
            rotation: core::f64::consts::FRAC_PI_2,
            ..CropStage::default_for_test()
        };
        let g = resolve(&plan_with(vec![Stage::Crop(c)]), Size::new(400, 300)).unwrap();
        let s = &g.stages[0];
        assert_eq!(s.logical_out, Size::new(300, 400));
        let t = s.transform.unwrap();
        // Output top-left came from source bottom-left when rotating clockwise.
        let (x, y) = apply(&t, 0.0, 0.0);
        assert!(
            (x - 0.0).abs() < 1e-9 && (y - 300.0).abs() < 1e-9,
            "{x} {y}"
        );
        let (x, y) = apply(&t, 300.0, 400.0);
        assert!(
            (x - 400.0).abs() < 1e-9 && (y - 0.0).abs() < 1e-9,
            "{x} {y}"
        );
    }

    #[test]
    fn full_turn_is_identity_within_rounding() {
        let c = CropStage {
            rotation: 2.0 * core::f64::consts::PI,
            ..CropStage::default_for_test()
        };
        let g = resolve(&plan_with(vec![Stage::Crop(c)]), Size::new(400, 300)).unwrap();
        assert_eq!(g.stages[0].logical_out, Size::new(400, 300));
    }

    #[test]
    fn flip_x_mirrors_horizontally() {
        let c = CropStage {
            flip_x: true,
            ..CropStage::default_for_test()
        };
        let g = resolve(&plan_with(vec![Stage::Crop(c)]), Size::new(400, 300)).unwrap();
        let t = g.stages[0].transform.unwrap();
        assert_eq!(apply(&t, 0.0, 0.0), (400.0, 0.0));
        assert_eq!(apply(&t, 400.0, 300.0), (0.0, 300.0));
    }

    #[test]
    fn buffer_scales_actual_dims_consistently() {
        let c = CropStage {
            rect: Rect {
                x: 0.25,
                y: 0.25,
                width: 0.5,
                height: 0.5,
            },
            ..CropStage::default_for_test()
        };
        let g = resolve(&plan_with(vec![Stage::Crop(c)]), Size::new(200, 150)).unwrap();
        let s = &g.stages[0];
        assert_eq!(s.logical_out, Size::new(200, 150));
        assert_eq!(s.actual_out, Size::new(100, 75));
        assert_eq!(g.scale, 0.5);
        assert_eq!(apply(&s.transform.unwrap(), 0.0, 0.0), (50.0, 37.5));
    }

    #[test]
    fn resize_modes() {
        let r = |w, h, fit, up| {
            Stage::Resize(ResizeStage {
                width: w,
                height: h,
                fit,
                upscale: up,
            })
        };
        let out = |st| {
            resolve(&plan_with(vec![st]), Size::new(400, 300))
                .unwrap()
                .logical_out
        };
        assert_eq!(
            out(r(Some(200), None, Fit::Contain, false)),
            Size::new(200, 150)
        );
        assert_eq!(
            out(r(None, Some(150), Fit::Contain, false)),
            Size::new(200, 150)
        );
        assert_eq!(
            out(r(Some(100), Some(100), Fit::Contain, false)),
            Size::new(100, 75)
        );
        assert_eq!(
            out(r(Some(100), Some(100), Fit::Cover, false)),
            Size::new(100, 100)
        );
        assert_eq!(
            out(r(Some(100), Some(50), Fit::Fill, false)),
            Size::new(100, 50)
        );
        assert_eq!(
            out(r(Some(800), None, Fit::Contain, false)),
            Size::new(400, 300)
        );
        assert_eq!(
            out(r(Some(800), None, Fit::Contain, true)),
            Size::new(800, 600)
        );
    }

    #[test]
    fn resize_never_upscales_a_working_copy() {
        let st = Stage::Resize(ResizeStage {
            width: Some(800),
            height: None,
            fit: Fit::Contain,
            upscale: true,
        });
        let mut plan = plan_with(vec![st]);
        plan.buffer_scale = 0.25;
        let g = resolve(&plan, Size::new(100, 75)).unwrap();
        assert_eq!(g.logical_out, Size::new(800, 600));
        assert_eq!(g.actual_out, Size::new(100, 75));
    }

    #[test]
    fn resize_upscales_a_truth_buffer() {
        let st = Stage::Resize(ResizeStage {
            width: Some(800),
            height: None,
            fit: Fit::Contain,
            upscale: true,
        });
        let mut plan = RenderPlan::identity(100, 75);
        plan.stages = vec![st];
        let g = resolve(&plan, Size::new(100, 75)).unwrap();
        assert_eq!(g.logical_out, Size::new(800, 600));
        assert_eq!(g.actual_out, g.logical_out);
    }

    #[test]
    fn resize_beyond_the_pixel_limit_is_an_error() {
        let st = Stage::Resize(ResizeStage {
            width: Some(65_535),
            height: None,
            fit: Fit::Contain,
            upscale: true,
        });
        let mut plan = RenderPlan::identity(100, 75);
        plan.stages = vec![st];
        assert!(matches!(
            resolve(&plan, Size::new(100, 75)),
            Err(Error::TooLarge { .. })
        ));
    }

    #[test]
    fn cover_rect_is_centred() {
        assert_eq!(
            cover_rect(Size::new(400, 300), Size::new(100, 100)),
            [50.0, 0.0, 300.0, 300.0]
        );
        assert_eq!(
            cover_rect(Size::new(300, 400), Size::new(100, 100)),
            [0.0, 50.0, 300.0, 300.0]
        );
    }
}
