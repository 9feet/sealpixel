use crate::assets::AssetTable;
use crate::budget::{self, Budget};
use crate::geometry::{self, Geometry, Size};
use crate::kernels;
use crate::{Error, RenderPlan, Result, RgbaImage, Stage};

/// Runs every stage of `plan` in order on `img` and returns the result.
///
/// The executor is a pure function: same plan, same pixels in, same pixels out.
/// Stages are applied in the order they appear; the TypeScript compiler is
/// responsible for the canonical ordering.
pub fn execute(plan: &RenderPlan, img: RgbaImage) -> Result<RgbaImage> {
    execute_with_assets(plan, img, &AssetTable::new())
}

/// Like [`execute`] with binary assets (fonts, stickers) available to kernels.
pub fn execute_with_assets(
    plan: &RenderPlan,
    img: RgbaImage,
    assets: &AssetTable,
) -> Result<RgbaImage> {
    let actual = Size::new(img.width(), img.height());
    check_source(plan, actual)?;
    let geometry = geometry::resolve(plan, actual)?;
    // The whole cost is known, or bounded, before the first pixel changes.
    let source = Size::new(plan.source.width, plan.source.height);
    let budget = Budget::for_geometry(source, &geometry);
    budget::charge_plan(plan, &geometry, &budget)?;
    let mut current = img;
    for (stage, g) in plan.stages.iter().zip(&geometry.stages) {
        current = run_stage(stage, g, assets, &budget, current)?;
        debug_assert_eq!(Size::new(current.width(), current.height()), g.actual_out);
    }
    Ok(current)
}

/// Largest difference in pixels between a buffer side and the plan's source
/// side times the buffer's scale. A working copy and every stage output are rounded
/// to whole pixels, and a crop on a working copy rounds twice, so a working copy can miss
/// the exact product by more than half a pixel.
const SOURCE_TOLERANCE_PX: f64 = 2.0;

/// Refuses a buffer that is not the plan's source at `bufferScale`, for example
/// an image whose EXIF orientation swapped its sides. The kernels would render
/// every normalised region in the wrong place.
///
/// The width must equal `source.width * bufferScale` after rounding. Callers
/// derive `bufferScale` from the width, so this holds for every working copy. The
/// height must fit the same scale within [`SOURCE_TOLERANCE_PX`]: some scale
/// `k` must bring both sides within the tolerance of the buffer.
pub fn check_source(plan: &RenderPlan, actual: Size) -> Result<()> {
    let (lw, lh) = (plan.source.width as f64, plan.source.height as f64);
    let (aw, ah) = (actual.width as f64, actual.height as f64);
    let t = SOURCE_TOLERANCE_PX;
    let k_lo = libm::fmax((aw - t) / lw, (ah - t) / lh);
    let k_hi = libm::fmin((aw + t) / lw, (ah + t) / lh);
    if actual.width == geometry::round_px(lw * plan.buffer_scale) && k_lo <= k_hi {
        return Ok(());
    }
    Err(Error::SourceMismatch {
        source_width: plan.source.width,
        source_height: plan.source.height,
        buffer_scale: plan.buffer_scale,
        width: actual.width,
        height: actual.height,
    })
}

/// Geometry for `plan` on a buffer of the given size, without rendering.
pub fn resolve_geometry(plan: &RenderPlan, actual: Size) -> Result<Geometry> {
    geometry::resolve(plan, actual)
}

fn run_stage(
    stage: &Stage,
    g: &geometry::StageGeometry,
    assets: &AssetTable,
    budget: &Budget,
    img: RgbaImage,
) -> Result<RgbaImage> {
    match stage {
        Stage::Color(c) => Ok(kernels::color::apply(c, img)),
        Stage::Redact(r) => Ok(kernels::redact::apply(r, g, img)),
        Stage::Annotate(a) => kernels::annotate::apply_within(a, g, assets, budget, img),
        Stage::Sticker(st) => kernels::sticker::apply(st, g, assets, img),
        Stage::Frame(f) => Ok(kernels::frame::apply(f, g, img)),
        Stage::Watermark(w) => kernels::watermark::apply_within(w, g, assets, budget, img),
        Stage::Crop(c) => {
            let transform = g
                .transform
                .ok_or_else(|| Error::InvalidPlan("crop geometry has no transform".into()))?;
            Ok(kernels::crop::apply(c, g.actual_out, &transform, img))
        }
        Stage::Resize(_) => Ok(kernels::resize::resize(&img, g.actual_out, g.crop_rect)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_plan_is_identity() {
        let img = RgbaImage::from_vec(2, 1, vec![1, 2, 3, 4, 5, 6, 7, 8]).unwrap();
        let out = execute(&RenderPlan::identity(2, 1), img.clone()).unwrap();
        assert_eq!(out, img);
    }

    fn plan(width: u32, height: u32, buffer_scale: f64) -> RenderPlan {
        RenderPlan {
            buffer_scale,
            ..RenderPlan::identity(width, height)
        }
    }

    #[test]
    fn a_turned_source_is_a_source_mismatch() {
        // The plan was made for a 120x80 image; the file decodes to 80x120.
        let img = RgbaImage::new(80, 120).unwrap();
        let err = execute(&plan(120, 80, 1.0), img).unwrap_err();
        assert_eq!(err.code(), "SOURCE_MISMATCH");
        let img = RgbaImage::new(40, 60).unwrap();
        let err = execute(&plan(120, 80, 1.0 / 3.0), img).unwrap_err();
        assert_eq!(err.code(), "SOURCE_MISMATCH");
    }

    #[test]
    fn a_buffer_at_another_scale_is_a_source_mismatch() {
        let img = RgbaImage::new(60, 40).unwrap();
        assert!(execute(&plan(120, 80, 1.0), img).is_err());
        let img = RgbaImage::new(120, 80).unwrap();
        assert!(execute(&plan(120, 80, 0.5), img).is_err());
    }

    #[test]
    fn proxies_with_rounded_sides_are_accepted() {
        for (source, actual) in [
            ((120, 80), (120, 80)),
            ((240, 160), (120, 80)),
            // `working_copy_size` rounds each side; the width sets the scale.
            ((333, 1000), (33, 100)),
            ((4001, 3001), (2048, 1536)),
            // A thin crop on a working copy: both widths round to few pixels.
            ((3, 3000), (2, 1536)),
        ] {
            let img = RgbaImage::new(actual.0, actual.1).unwrap();
            let scale = actual.0 as f64 / source.0 as f64;
            execute(&plan(source.0, source.1, scale), img).unwrap();
        }
    }
}
