//! Shared compositing: decode an image asset into a pixmap and draw a stamp
//! with scale, rotation, flips and opacity using tiny-skia's bilinear sampler.

use tiny_skia::{FilterQuality, Pixmap, PixmapPaint, Transform};

use crate::assets::AssetTable;
use crate::codec;
use crate::raster::{self, to_pixmap};
use crate::Result;

/// Decodes an image asset into a premultiplied pixmap.
pub fn asset_pixmap(assets: &AssetTable, id: &str) -> Result<Pixmap> {
    let bytes = assets.get(id)?;
    let decoded = codec::decode(bytes)?;
    Ok(to_pixmap(&decoded.image))
}

/// Draws `stamp` so that its box fits `w` x `h` pixels centred at `(cx, cy)`,
/// rotated by `rotation` radians and flipped as requested.
#[allow(clippy::too_many_arguments)]
pub fn draw_stamp(
    target: &mut Pixmap,
    stamp: &Pixmap,
    cx: f32,
    cy: f32,
    w: f32,
    h: f32,
    rotation: f64,
    flip_x: bool,
    flip_y: bool,
    opacity: f32,
) {
    if w <= 0.0 || h <= 0.0 || opacity <= 0.0 {
        return;
    }
    let sx = w / stamp.width() as f32 * if flip_x { -1.0 } else { 1.0 };
    let sy = h / stamp.height() as f32 * if flip_y { -1.0 } else { 1.0 };
    let transform = Transform::from_translate(
        -(stamp.width() as f32) / 2.0,
        -(stamp.height() as f32) / 2.0,
    )
    .post_scale(sx, sy)
    .post_concat(raster::rotation(rotation))
    .post_translate(cx, cy);
    let paint = PixmapPaint {
        opacity: opacity.clamp(0.0, 1.0),
        quality: FilterQuality::Bilinear,
        ..PixmapPaint::default()
    };
    target.draw_pixmap(0, 0, stamp.as_ref(), &paint, transform, None);
}
