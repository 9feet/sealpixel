//! The work limit of one render.
//!
//! A render is one synchronous call into the core. Nothing outside the call can
//! stop it once it runs, so the plan itself has to bound what it costs. Every
//! render gets a budget of work units, where one unit is about one pixel that a
//! kernel reads or writes. [`charge_plan`] charges every stage and every
//! region, shape and sticker before the first pixel changes. Kernels charge the
//! work that only they can size (text glyphs, turned-text layers, watermark
//! tiles) before they do it. A render that runs out of budget stops with
//! [`Error::WorkLimit`], which crosses the FFI boundary as `TOO_LARGE`.
//!
//! Units are logical pixels, so a working copy render and the full-resolution render
//! of the same plan are charged the same.

use core::cell::Cell;

use crate::geometry::{Geometry, Size};
use crate::plan::{RedactMode, RedactStage, Redaction, RenderPlan, Shape, Stage, StickerStage};
use crate::{Error, Result};

/// Budget of one render as a multiple of its largest buffer in logical pixels.
pub const WORK_FACTOR: u64 = 32;

/// Smallest buffer size, in pixels, that the budget is computed from, so a
/// small image gets the same number of items as a 4-megapixel one.
pub const WORK_FLOOR: u64 = 1 << 22;

/// Fixed cost of one region, shape, sticker, glyph run or watermark tile, on
/// top of its area. It bounds the number of items that cover almost nothing.
pub const ITEM_COST: u64 = 1024;

/// Cost of laying out and outlining one character of text, drawn or not.
pub const GLYPH_COST: u64 = 64;

/// Box blur reads each pixel of its reach in three passes over four planes.
const BLUR_WEIGHT: u64 = 4;

/// The distance transform of a soft edge passes over its box twice, and the
/// mask once more.
const FEATHER_WEIGHT: u64 = 3;

/// Work units left for one render. Cheap to share: kernels take `&Budget`.
#[derive(Debug)]
pub struct Budget {
    limit: u64,
    spent: Cell<u64>,
}

impl Budget {
    /// The budget of a render with this geometry: [`WORK_FACTOR`] times the
    /// largest logical buffer of any stage, but at least [`WORK_FLOOR`] pixels.
    pub fn for_geometry(source: Size, geometry: &Geometry) -> Self {
        let pixels = |s: Size| u64::from(s.width) * u64::from(s.height);
        let largest = geometry
            .stages
            .iter()
            .flat_map(|g| [pixels(g.logical_in), pixels(g.logical_out)])
            .fold(pixels(source), u64::max);
        // A plan can name a logical size far beyond any buffer. The limit then
        // saturates instead of overflowing.
        Self::with_limit(WORK_FACTOR.saturating_mul(largest.max(WORK_FLOOR)))
    }

    pub fn with_limit(limit: u64) -> Self {
        Self {
            limit,
            spent: Cell::new(0),
        }
    }

    /// No limit. For kernels called outside the pipeline, as in unit tests.
    pub fn unlimited() -> Self {
        Self::with_limit(u64::MAX)
    }

    pub fn limit(&self) -> u64 {
        self.limit
    }

    pub fn spent(&self) -> u64 {
        self.spent.get()
    }

    /// Spends `units`, or fails when the total would exceed the limit.
    pub fn charge(&self, units: u64) -> Result<()> {
        let spent = self.spent.get().saturating_add(units);
        self.spent.set(spent);
        if spent > self.limit {
            return Err(Error::WorkLimit { limit: self.limit });
        }
        Ok(())
    }

    /// Spends `area` pixels of a buffer that is `scale` times the logical size.
    pub fn charge_pixels(&self, area: f64, scale: f64) -> Result<()> {
        let logical = area / (scale * scale);
        self.charge(units(logical))
    }
}

/// Non-negative float to units, rounded up. NaN counts as nothing: validation
/// rejects every non-finite input before a plan gets here.
fn units(v: f64) -> u64 {
    if v >= u64::MAX as f64 {
        u64::MAX
    } else if v > 0.0 {
        libm::ceil(v) as u64
    } else {
        0
    }
}

/// Charges everything in `plan` that its geometry alone can size.
pub fn charge_plan(plan: &RenderPlan, geometry: &Geometry, budget: &Budget) -> Result<()> {
    for (stage, g) in plan.stages.iter().zip(&geometry.stages) {
        let size = g.logical_in;
        let pixels = |s: Size| s.width as f64 * s.height as f64;
        budget.charge(units(pixels(g.logical_in).max(pixels(g.logical_out))))?;
        match stage {
            Stage::Redact(r) => charge_redact(r, size, budget)?,
            Stage::Annotate(a) => {
                for shape in &a.shapes {
                    budget.charge(ITEM_COST.saturating_add(units(shape_cost(shape, size))))?;
                }
            }
            Stage::Sticker(st) => charge_stickers(st, size, budget)?,
            Stage::Color(_)
            | Stage::Crop(_)
            | Stage::Frame(_)
            | Stage::Watermark(_)
            | Stage::Resize(_) => {}
        }
    }
    Ok(())
}

/// Pixel box `[x0, y0, x1, y1]` clipped to `size`, or `None` when empty.
fn clip(b: [f64; 4], size: Size) -> Option<[f64; 4]> {
    let (w, h) = (size.width as f64, size.height as f64);
    let x0 = b[0].max(0.0);
    let y0 = b[1].max(0.0);
    let x1 = b[2].min(w);
    let y1 = b[3].min(h);
    (x1 > x0 && y1 > y0).then_some([x0, y0, x1, y1])
}

fn area(b: [f64; 4]) -> f64 {
    (b[2] - b[0]) * (b[3] - b[1])
}

fn grow(b: [f64; 4], by: f64) -> [f64; 4] {
    [b[0] - by, b[1] - by, b[2] + by, b[3] + by]
}

/// A region costs its mask, the pixels its effect reads and the pixels it writes.
fn charge_redact(stage: &RedactStage, size: Size, budget: &Budget) -> Result<()> {
    for red in &stage.regions {
        budget.charge(ITEM_COST.saturating_add(units(region_cost(red, size))))?;
    }
    Ok(())
}

fn region_cost(red: &Redaction, size: Size) -> f64 {
    let region = red.region.area();
    let Some(bounds) = region.bounds(size.width as f64, size.height as f64) else {
        return 0.0;
    };
    // One pixel of margin for anti-aliasing.
    let b = grow(bounds, 1.0);
    let Some(inside) = clip(b, size) else {
        return 0.0;
    };
    let mask = mask_cost(region.axis_aligned(), b, inside);
    // A soft edge grows the box the effect reads and writes, and costs a
    // distance transform over that box.
    let (b, inside, transform) = if red.feather > 0.0 {
        let grown = grow(b, libm::ceil(red.feather));
        let inside = clip(grown, size).unwrap_or(inside);
        (grown, inside, FEATHER_WEIGHT as f64 * area(inside))
    } else {
        (b, inside, 0.0)
    };
    let amount = red.amount;
    let reach = match red.mode {
        RedactMode::Pixelate => area(clip(grow(b, amount.max(2.0)), size).unwrap_or(inside)),
        RedactMode::Blur => {
            let radius = libm::round(amount / 2.0).max(1.0);
            BLUR_WEIGHT as f64 * area(clip(grow(b, 3.0 * radius), size).unwrap_or(inside))
        }
        RedactMode::Mosaic => {
            area(clip(grow(b, libm::ceil(amount).max(2.0)), size).unwrap_or(inside))
        }
    };
    mask + transform + reach + area(inside)
}

/// The pixels `raster::coverage_window` rasterises for a region whose box,
/// grown by the anti-aliasing margin, is `b`, and `inside` clipped to the
/// image. The window lies on whole pixels. A region other than an unturned
/// rectangle that crosses the image edge is rasterised from the image origin.
fn mask_cost(axis_aligned: bool, b: [f64; 4], inside: [f64; 4]) -> f64 {
    let snapped = [
        libm::floor(inside[0]),
        libm::floor(inside[1]),
        libm::ceil(inside[2]),
        libm::ceil(inside[3]),
    ];
    if inside != b && !axis_aligned {
        snapped[2] * snapped[3]
    } else {
        area(snapped)
    }
}

fn charge_stickers(stage: &StickerStage, size: Size, budget: &Budget) -> Result<()> {
    let (w, h) = (size.width as f64, size.height as f64);
    for item in &stage.items {
        let (bw, bh) = (item.rect.width * w, item.rect.height * h);
        let cx = item.rect.x * w + bw / 2.0;
        let cy = item.rect.y * h + bh / 2.0;
        let drawn = turned_box(cx, cy, bw, bh, item.rotation);
        let cost = clip(grow(drawn, 1.0), size).map_or(0.0, area);
        budget.charge(ITEM_COST.saturating_add(units(cost)))?;
    }
    Ok(())
}

/// Bounding box of a `w` x `h` box centred at `(cx, cy)` and turned by `rotation`.
fn turned_box(cx: f64, cy: f64, w: f64, h: f64, rotation: f64) -> [f64; 4] {
    let (s, c) = (
        libm::fabs(libm::sin(rotation)),
        libm::fabs(libm::cos(rotation)),
    );
    let (hw, hh) = ((w * c + h * s) / 2.0, (w * s + h * c) / 2.0);
    [cx - hw, cy - hh, cx + hw, cy + hh]
}

/// Pixels a stroke of `width` along `length` covers, with its caps and joins.
fn stroke_cost(length: f64, width: f64, joins: usize) -> f64 {
    let band = width + 2.0;
    length * band + (joins as f64 + 1.0) * band * band
}

fn distance(a: [f64; 2], b: [f64; 2], size: Size) -> f64 {
    let dx = (b[0] - a[0]) * size.width as f64;
    let dy = (b[1] - a[1]) * size.height as f64;
    libm::sqrt(dx * dx + dy * dy)
}

/// Upper estimate of the pixels tiny-skia touches for one shape. Text glyphs
/// are charged by the kernel, which lays them out.
fn shape_cost(shape: &Shape, size: Size) -> f64 {
    let image = size.width as f64 * size.height as f64;
    let (w, h) = (size.width as f64, size.height as f64);
    let fill_box = |r: &crate::plan::Rect, rotation: f64| {
        let (bw, bh) = (r.width * w, r.height * h);
        let b = turned_box(r.x * w + bw / 2.0, r.y * h + bh / 2.0, bw, bh, rotation);
        clip(grow(b, 1.0), size).map_or(0.0, area)
    };
    match shape {
        Shape::Rect {
            rect,
            stroke,
            fill,
            rotation,
            ..
        }
        | Shape::Ellipse {
            rect,
            stroke,
            fill,
            rotation,
        } => {
            let filled = if fill.is_some() {
                fill_box(rect, *rotation)
            } else {
                0.0
            };
            let stroked = stroke.as_ref().map_or(0.0, |s| {
                stroke_cost(2.0 * (rect.width * w + rect.height * h), s.width, 4)
            });
            filled + stroked.min(image)
        }
        Shape::Line { from, to, stroke } => {
            stroke_cost(distance(*from, *to, size), stroke.width, 1).min(image)
        }
        Shape::Arrow {
            from,
            to,
            stroke,
            head,
        } => {
            let head = head.unwrap_or(stroke.width * 4.0) + 2.0;
            (stroke_cost(distance(*from, *to, size), stroke.width, 1) + head * head).min(image)
        }
        Shape::Path {
            points,
            stroke,
            closed,
            fill,
        } => {
            let length: f64 = points.windows(2).map(|p| distance(p[0], p[1], size)).sum();
            let filled = if *closed && fill.is_some() {
                let b = points
                    .iter()
                    .fold([f64::MAX, f64::MAX, f64::MIN, f64::MIN], |b, p| {
                        [
                            b[0].min(p[0] * w),
                            b[1].min(p[1] * h),
                            b[2].max(p[0] * w),
                            b[3].max(p[1] * h),
                        ]
                    });
                clip(grow(b, 1.0), size).map_or(0.0, area)
            } else {
                0.0
            };
            filled + stroke_cost(length, stroke.width, points.len())
        }
        // Every character is laid out and outlined. A turned text is laid out
        // twice: once to size its layer, once to draw on it. The kernel
        // charges the layer and its composite, which only the font can size.
        Shape::Text { text, rotation, .. } => {
            let glyphs = (text.chars().count() as u64 * GLYPH_COST) as f64;
            if *rotation == 0.0 {
                glyphs
            } else {
                2.0 * glyphs
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geometry::resolve;
    use crate::plan::{Rect, Region};

    fn full_region() -> Redaction {
        Redaction {
            region: Region::Rect {
                rect: Rect::FULL,
                rotation: 0.0,
            },
            mode: RedactMode::Pixelate,
            amount: 8.0,
            feather: 0.0,
        }
    }

    #[test]
    fn the_limit_scales_with_the_largest_buffer_above_the_floor() {
        let plan = RenderPlan::identity(10, 10);
        let g = resolve(&plan, Size::new(10, 10)).unwrap();
        assert_eq!(
            Budget::for_geometry(Size::new(10, 10), &g).limit(),
            WORK_FACTOR * WORK_FLOOR
        );
        let big = Size::new(4000, 3000);
        let plan = RenderPlan::identity(big.width, big.height);
        let g = resolve(&plan, Size::new(400, 300)).unwrap();
        assert_eq!(
            Budget::for_geometry(big, &g).limit(),
            WORK_FACTOR * 12_000_000
        );
    }

    #[test]
    fn charges_add_up_and_stop_at_the_limit() {
        let b = Budget::with_limit(10);
        assert!(b.charge(6).is_ok());
        assert!(b.charge(4).is_ok());
        assert_eq!(b.charge(1).unwrap_err().code(), "TOO_LARGE");
        assert_eq!(b.spent(), 11);
    }

    #[test]
    fn a_region_costs_its_area_not_the_image() {
        let size = Size::new(4000, 3000);
        let small = Redaction {
            region: Region::Rect {
                rect: Rect {
                    x: 0.5,
                    y: 0.5,
                    width: 0.001,
                    height: 0.001,
                },
                rotation: 0.0,
            },
            mode: RedactMode::Pixelate,
            amount: 4.0,
            feather: 0.0,
        };
        assert!(region_cost(&small, size) < 1_000.0);
        assert!(region_cost(&full_region(), size) >= 12_000_000.0);
    }

    #[test]
    fn working_copy_and_truth_are_charged_the_same() {
        let mut plan = RenderPlan::identity(4000, 3000);
        plan.stages.push(Stage::Redact(RedactStage {
            regions: vec![full_region(); 3],
        }));
        let charge = |actual: Size| {
            let g = resolve(&plan, actual).unwrap();
            let b = Budget::unlimited();
            charge_plan(&plan, &g, &b).unwrap();
            b.spent()
        };
        assert_eq!(charge(Size::new(4000, 3000)), charge(Size::new(400, 300)));
    }

    #[test]
    fn a_turned_rect_or_an_ellipse_across_the_edge_costs_the_fill_from_the_origin() {
        let size = Size::new(4000, 3000);
        // A small area at the right edge, far from the origin.
        let rect = Rect {
            x: 0.99,
            y: 0.9,
            width: 0.01,
            height: 0.01,
        };
        let cost = |region: Region| {
            region_cost(
                &Redaction {
                    region,
                    mode: RedactMode::Pixelate,
                    amount: 4.0,
                    feather: 0.0,
                },
                size,
            )
        };
        let plain = cost(Region::Rect {
            rect,
            rotation: 0.0,
        });
        assert!(plain < 10_000.0, "{plain}");
        for region in [
            Region::Rect {
                rect,
                rotation: 0.3,
            },
            Region::Ellipse {
                rect,
                rotation: 0.0,
            },
        ] {
            let c = cost(region.clone());
            assert!(c >= 4000.0 * 2700.0, "{region:?}: {c}");
        }
    }

    #[test]
    fn the_mask_cost_holds_every_pixel_the_coverage_window_rasterises() {
        use crate::raster::coverage_window;
        let size = Size::new(300, 200);
        // Turned near the top-left corner, so that the window crosses the
        // edge, and with fractional bounds that the window rounds outward.
        for (rect, rotation) in [
            (
                Rect {
                    x: 0.4013,
                    y: 0.0017,
                    width: 0.1371,
                    height: 0.0913,
                },
                0.7,
            ),
            (
                Rect {
                    x: 0.0021,
                    y: 0.3017,
                    width: 0.0571,
                    height: 0.2113,
                },
                -1.1,
            ),
        ] {
            let region = Region::Rect { rect, rotation };
            let area = region.area();
            let path = area.path(size.width, size.height).unwrap();
            let (window, _) = coverage_window(&path, false, size.width, size.height).unwrap();
            // Untiled, the fill of a window that crosses the edge starts at the origin.
            let filled = (window[2] * window[3]) as f64;
            let b = grow(area.bounds(300.0, 200.0).unwrap(), 1.0);
            let inside = clip(b, size).unwrap();
            assert_ne!(inside, b, "{rect:?} must cross the edge");
            let charged = mask_cost(false, b, inside);
            assert!(charged >= filled, "{rect:?}: {charged} < {filled}");
        }
    }

    #[test]
    fn a_feather_grows_the_cost_by_its_box_and_its_distance_transform() {
        let size = Size::new(4000, 3000);
        let region = |feather: f64| Redaction {
            region: Region::Rect {
                rect: Rect {
                    x: 0.5,
                    y: 0.5,
                    width: 0.01,
                    height: 0.01,
                },
                rotation: 0.0,
            },
            mode: RedactMode::Pixelate,
            amount: 4.0,
            feather,
        };
        let hard = region_cost(&region(0.0), size);
        let soft = region_cost(&region(100.0), size);
        // The box grows from about 42 x 32 px to about 242 x 232 px.
        assert!(soft > 3.0 * 242.0 * 232.0, "{soft}");
        assert!(soft < 6.0 * 250.0 * 240.0, "{soft}");
        assert!(hard < 10_000.0, "{hard}");
    }
}
