//! Sticker stage: image assets placed in crop space.

use std::collections::BTreeMap;

use crate::assets::AssetTable;
use crate::geometry::StageGeometry;
use crate::kernels::composite::{asset_pixmap, draw_stamp};
use crate::plan::StickerStage;
use crate::raster::{from_pixmap, to_pixmap};
use crate::{Result, RgbaImage};

pub fn apply(
    stage: &StickerStage,
    _g: &StageGeometry,
    assets: &AssetTable,
    img: RgbaImage,
) -> Result<RgbaImage> {
    if stage.items.is_empty() {
        return Ok(img);
    }
    let (w, h) = (img.width() as f32, img.height() as f32);
    let mut target = to_pixmap(&img);
    // Each distinct asset is decoded once per stage, however many items use it.
    let mut decoded = BTreeMap::new();
    for item in &stage.items {
        let stamp = match decoded.entry(item.asset.as_str()) {
            std::collections::btree_map::Entry::Occupied(e) => e.into_mut(),
            std::collections::btree_map::Entry::Vacant(e) => {
                e.insert(asset_pixmap(assets, &item.asset)?)
            }
        };
        let bw = item.rect.width as f32 * w;
        let bh = item.rect.height as f32 * h;
        let cx = item.rect.x as f32 * w + bw / 2.0;
        let cy = item.rect.y as f32 * h + bh / 2.0;
        draw_stamp(
            &mut target,
            stamp,
            cx,
            cy,
            bw,
            bh,
            item.rotation,
            item.flip_x,
            item.flip_y,
            item.opacity as f32,
        );
    }
    Ok(from_pixmap(&target))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::codec::{encode, OutputOptions};
    use crate::geometry::{resolve, Size};
    use crate::plan::{Rect, RenderPlan, Stage, Sticker};

    fn solid(w: u32, h: u32, px: [u8; 4]) -> RgbaImage {
        RgbaImage::from_vec(w, h, px.repeat((w * h) as usize)).unwrap()
    }

    #[test]
    fn places_the_asset_in_the_rect_with_opacity() {
        let mut assets = AssetTable::new();
        assets.put(
            "s",
            encode(&solid(4, 4, [255, 0, 0, 255]), &OutputOptions::png()).unwrap(),
        );
        let stage = StickerStage {
            items: vec![Sticker {
                asset: "s".into(),
                rect: Rect {
                    x: 0.5,
                    y: 0.5,
                    width: 0.5,
                    height: 0.5,
                },
                rotation: 0.0,
                opacity: 0.5,
                flip_x: false,
                flip_y: false,
            }],
        };
        let mut plan = RenderPlan::identity(20, 20);
        plan.stages.push(Stage::Sticker(stage.clone()));
        let g = resolve(&plan, Size::new(20, 20)).unwrap();
        let out = apply(
            &stage,
            &g.stages[0],
            &assets,
            solid(20, 20, [0, 0, 255, 255]),
        )
        .unwrap();
        let px = |x: u32, y: u32| {
            &out.data()[((y * 20 + x) * 4) as usize..((y * 20 + x) * 4 + 4) as usize]
        };
        assert_eq!(px(2, 2), &[0, 0, 255, 255]);
        let p = px(15, 15);
        assert!(p[0] > 100 && p[2] > 100, "{p:?}");
        let err = apply(
            &stage,
            &g.stages[0],
            &AssetTable::new(),
            solid(20, 20, [0, 0, 0, 255]),
        )
        .unwrap_err();
        assert_eq!(err.code(), "MISSING_ASSET");
    }

    #[test]
    fn every_item_of_one_asset_is_drawn() {
        let mut assets = AssetTable::new();
        assets.put(
            "s",
            encode(&solid(4, 4, [255, 0, 0, 255]), &OutputOptions::png()).unwrap(),
        );
        let item = |x: f64| Sticker {
            asset: "s".into(),
            rect: Rect {
                x,
                y: 0.0,
                width: 0.25,
                height: 1.0,
            },
            rotation: 0.0,
            opacity: 1.0,
            flip_x: false,
            flip_y: false,
        };
        let stage = StickerStage {
            items: vec![item(0.0), item(0.5), item(0.75)],
        };
        let mut plan = RenderPlan::identity(20, 4);
        plan.stages.push(Stage::Sticker(stage.clone()));
        let g = resolve(&plan, Size::new(20, 4)).unwrap();
        let out = apply(
            &stage,
            &g.stages[0],
            &assets,
            solid(20, 4, [0, 0, 255, 255]),
        )
        .unwrap();
        // Row 1, column x.
        let px = |x: usize| &out.data()[(20 + x) * 4..(20 + x) * 4 + 4];
        for x in [2, 12, 17] {
            assert_eq!(px(x), &[255, 0, 0, 255], "column {x}");
        }
        assert_eq!(px(7), &[0, 0, 255, 255], "column 7 has no sticker");
    }
}
