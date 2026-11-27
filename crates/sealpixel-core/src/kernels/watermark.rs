//! Watermark stage: an image or text stamp at an anchor, or tiled.

use ab_glyph::FontRef;
use tiny_skia::Pixmap;

use crate::assets::AssetTable;
use crate::budget::{Budget, ITEM_COST};
use crate::geometry::StageGeometry;
use crate::kernels::annotate::{draw_text, measure_text, Ctx, TextSpec};
use crate::kernels::composite::{asset_pixmap, draw_stamp};
use crate::plan::{Anchor, Rect, TextAlign, WatermarkSource, WatermarkStage};
use crate::raster::{from_pixmap, to_pixmap};
use crate::{Error, Result, RgbaImage};

pub fn apply(
    stage: &WatermarkStage,
    g: &StageGeometry,
    assets: &AssetTable,
    img: RgbaImage,
) -> Result<RgbaImage> {
    apply_within(stage, g, assets, &Budget::unlimited(), img)
}

/// [`apply`] that charges the stamp and every tile to `budget` before drawing.
pub fn apply_within(
    stage: &WatermarkStage,
    g: &StageGeometry,
    assets: &AssetTable,
    budget: &Budget,
    img: RgbaImage,
) -> Result<RgbaImage> {
    let (w, h) = (img.width() as f32, img.height() as f32);
    let scale = g.actual_in.width as f32 / g.logical_in.width as f32;
    let budget_scale = g.actual_in.width as f64 / g.logical_in.width as f64;
    let stamp = make_stamp(stage, assets, w, budget, budget_scale)?;
    if stamp.width() == 0 || stamp.height() == 0 {
        return Ok(img);
    }
    let (sw, sh) = (stamp.width() as f32, stamp.height() as f32);
    let margin = stage.margin as f32 * scale;
    let opacity = stage.opacity as f32;
    // Drawing a stamp touches at most its turned bounding box.
    let stamp_cost = |rotation: f64| {
        let (s, c) = (
            libm::fabs(libm::sin(rotation)),
            libm::fabs(libm::cos(rotation)),
        );
        let (sw, sh) = (sw as f64, sh as f64);
        (sw * c + sh * s + 2.0) * (sw * s + sh * c + 2.0)
    };
    let mut target = to_pixmap(&img);

    match &stage.tile {
        None => {
            budget.charge(ITEM_COST)?;
            budget.charge_pixels(stamp_cost(0.0), budget_scale)?;
            let (cx, cy) = anchor_center(stage.anchor, w, h, sw, sh, margin);
            draw_stamp(
                &mut target,
                &stamp,
                cx,
                cy,
                sw,
                sh,
                0.0,
                false,
                false,
                opacity,
            );
        }
        Some(tile) => {
            let gx = tile.gap_x as f32 * scale;
            let gy = tile.gap_y as f32 * scale;
            let step_x = (sw + gx).max(1.0);
            let step_y = (sh + gy).max(1.0);
            // Cover the whole image including rotated overhang: start one step before the origin.
            let cols = (w / step_x).ceil() as i32 + 2;
            let rows = (h / step_y).ceil() as i32 + 2;
            let tiles = (i64::from(cols) + 1) * (i64::from(rows) + 1);
            budget.charge((tiles as u64).saturating_mul(ITEM_COST))?;
            budget.charge_pixels(tiles as f64 * stamp_cost(tile.rotation), budget_scale)?;
            for row in -1..rows {
                for col in -1..cols {
                    let cx = col as f32 * step_x + sw / 2.0 + margin;
                    let cy = row as f32 * step_y + sh / 2.0 + margin;
                    draw_stamp(
                        &mut target,
                        &stamp,
                        cx,
                        cy,
                        sw,
                        sh,
                        tile.rotation,
                        false,
                        false,
                        opacity,
                    );
                }
            }
        }
    }
    Ok(from_pixmap(&target))
}

/// Renders the stamp at its final pixel size: `scale` of the image width for
/// images (aspect preserved), or a font size of `scale` times the width for text.
fn make_stamp(
    stage: &WatermarkStage,
    assets: &AssetTable,
    image_width: f32,
    budget: &Budget,
    budget_scale: f64,
) -> Result<Pixmap> {
    match &stage.source {
        WatermarkSource::Asset { asset } => {
            let src = asset_pixmap(assets, asset)?;
            let target_w = (stage.scale as f32 * image_width).max(1.0);
            let target_h = (target_w * src.height() as f32 / src.width() as f32).max(1.0);
            budget.charge_pixels(target_w as f64 * target_h as f64, budget_scale)?;
            let mut out = Pixmap::new(target_w.ceil() as u32, target_h.ceil() as u32)
                .ok_or_else(|| Error::InvalidPlan("watermark stamp too large".into()))?;
            draw_stamp(
                &mut out,
                &src,
                target_w / 2.0,
                target_h / 2.0,
                target_w,
                target_h,
                0.0,
                false,
                false,
                1.0,
            );
            Ok(out)
        }
        WatermarkSource::Text { text, font, color } => {
            let bytes = assets.get(font)?;
            let font_ref = FontRef::try_from_slice(bytes)
                .map_err(|e| Error::InvalidPlan(format!("font \"{font}\": {e}")))?;
            let px = (stage.scale as f32 * image_width).max(1.0);
            let (tw, th) = measure_text(&font_ref, text, px, 1.2);
            let (pw, ph) = ((tw.ceil() as u32).max(1), (th.ceil() as u32).max(1));
            budget.charge_pixels(f64::from(pw) * f64::from(ph), budget_scale)?;
            let mut out = Pixmap::new(pw, ph)
                .ok_or_else(|| Error::InvalidPlan("watermark text too large".into()))?;
            // Draw at scale 1 in a stamp-sized context: size is already in pixels.
            let ctx = Ctx {
                w: pw as f32,
                h: ph as f32,
                scale: 1.0,
                origin: (0.0, 0.0),
                budget,
                budget_scale,
            };
            let rect = Rect {
                x: 0.0,
                y: 0.0,
                width: 1.0,
                height: 1.0,
            };
            draw_text(
                &ctx,
                &mut out,
                &font_ref,
                TextSpec {
                    rect: &rect,
                    text,
                    size: px as f64,
                    color,
                    align: TextAlign::Left,
                    line_height: 1.2,
                    background: None,
                    padding: 0.0,
                },
            )?;
            Ok(out)
        }
    }
}

fn anchor_center(anchor: Anchor, w: f32, h: f32, sw: f32, sh: f32, margin: f32) -> (f32, f32) {
    let left = margin + sw / 2.0;
    let right = w - margin - sw / 2.0;
    let top = margin + sh / 2.0;
    let bottom = h - margin - sh / 2.0;
    let (cx, cy) = (w / 2.0, h / 2.0);
    match anchor {
        Anchor::Tl => (left, top),
        Anchor::Tc => (cx, top),
        Anchor::Tr => (right, top),
        Anchor::Cl => (left, cy),
        Anchor::C => (cx, cy),
        Anchor::Cr => (right, cy),
        Anchor::Bl => (left, bottom),
        Anchor::Bc => (cx, bottom),
        Anchor::Br => (right, bottom),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::codec::{encode, OutputOptions};
    use crate::geometry::{resolve, Size};
    use crate::plan::{RenderPlan, Stage, Tile};

    const FONT: &[u8] = include_bytes!("../../../../fixtures/assets/Roboto-Regular.ttf");

    fn run(stage: WatermarkStage, img: RgbaImage, assets: &AssetTable) -> RgbaImage {
        let mut plan = RenderPlan::identity(img.width(), img.height());
        plan.stages.push(Stage::Watermark(stage.clone()));
        let g = resolve(&plan, Size::new(img.width(), img.height())).unwrap();
        apply(&stage, &g.stages[0], assets, img).unwrap()
    }

    fn white(w: u32, h: u32) -> RgbaImage {
        RgbaImage::from_vec(w, h, vec![255; (w * h * 4) as usize]).unwrap()
    }

    #[test]
    fn asset_stamp_lands_at_the_bottom_right() {
        let mut assets = AssetTable::new();
        let red = RgbaImage::from_vec(4, 2, [255, 0, 0, 255].repeat(8)).unwrap();
        assets.put("wm", encode(&red, &OutputOptions::png()).unwrap());
        let out = run(
            WatermarkStage {
                source: WatermarkSource::Asset { asset: "wm".into() },
                anchor: Anchor::Br,
                margin: 2.0,
                scale: 0.25,
                opacity: 1.0,
                tile: None,
            },
            white(80, 40),
            &assets,
        );
        let px = |x: u32, y: u32| {
            &out.data()[((y * 80 + x) * 4) as usize..((y * 80 + x) * 4 + 4) as usize]
        };
        assert_eq!(px(75, 35), &[255, 0, 0, 255]);
        assert_eq!(px(2, 2), &[255, 255, 255, 255]);
    }

    #[test]
    fn tiled_text_covers_the_image() {
        let mut assets = AssetTable::new();
        assets.put("font.roboto", FONT.to_vec());
        let out = run(
            WatermarkStage {
                source: WatermarkSource::Text {
                    text: "sealpixel".into(),
                    font: "font.roboto".into(),
                    color: [0.0, 0.0, 0.0, 1.0],
                },
                anchor: Anchor::C,
                margin: 0.0,
                scale: 0.1,
                opacity: 0.5,
                tile: Some(Tile {
                    gap_x: 10.0,
                    gap_y: 10.0,
                    rotation: -0.5,
                }),
            },
            white(160, 120),
            &assets,
        );
        let dark = out
            .data()
            .as_chunks::<4>()
            .0
            .iter()
            .filter(|p| p[0] < 240)
            .count();
        assert!(dark > 500, "{dark}");
        let quadrants = [(20u32, 20u32), (140, 20), (20, 100), (140, 100)];
        for (qx, qy) in quadrants {
            let any_dark = (qy.saturating_sub(15)..qy + 15).any(|y| {
                (qx.saturating_sub(15)..qx + 15)
                    .any(|x| out.data()[((y * 160 + x) * 4) as usize] < 240)
            });
            assert!(any_dark, "quadrant {qx},{qy} has no watermark");
        }
    }
}
