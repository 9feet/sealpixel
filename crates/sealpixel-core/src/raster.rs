//! Bridge between `RgbaImage` (straight alpha) and tiny-skia's premultiplied
//! `Pixmap`, plus shared rasterisation helpers.

use tiny_skia::{FillRule, Paint, Path, PathBuilder, Pixmap, Transform};

use crate::plan::Rect;
use crate::RgbaImage;

/// Straight-alpha RGBA8 to a premultiplied pixmap.
///
/// An opaque pixel is the same bytes in both forms (`(c · 255 + 127) / 255 = c`),
/// so the image is copied as a whole and only the other pixels are converted.
pub fn to_pixmap(img: &RgbaImage) -> Pixmap {
    let mut pixmap = Pixmap::new(img.width(), img.height()).expect("dimensions validated");
    let data = pixmap.data_mut();
    data.copy_from_slice(img.data());
    for px in data.as_chunks_mut::<4>().0 {
        let a = px[3] as u32;
        if a == 255 {
            continue;
        }
        for c in px.iter_mut().take(3) {
            *c = ((*c as u32 * a + 127) / 255) as u8;
        }
    }
    pixmap
}

/// Premultiplied pixmap back to straight alpha with round-half-up division.
///
/// As in [`to_pixmap`], opaque pixels are copied unchanged:
/// `(c · 255 + 127) / 255 = c`.
pub fn from_pixmap(pixmap: &Pixmap) -> RgbaImage {
    let mut data = pixmap.data().to_vec();
    for px in data.as_chunks_mut::<4>().0 {
        let a = px[3] as u32;
        if a == 255 {
            continue;
        }
        if a == 0 {
            *px = [0, 0, 0, 0];
            continue;
        }
        for c in px.iter_mut().take(3) {
            *c = ((*c as u32 * 255 + a / 2) / a).min(255) as u8;
        }
    }
    RgbaImage::from_vec(pixmap.width(), pixmap.height(), data).expect("same dimensions")
}

/// Rotation by `radians`, clockwise on screen, with `sin` and `cos` from
/// `libm`. tiny-skia's own rotations (`from_rotate`, `post_rotate`,
/// `from_rotate_at`) call `f32::sin` and `f32::cos`, which use the platform's
/// maths library natively and a different implementation on wasm32, so the
/// two builds drew different pixels at some angles.
///
/// The angle takes the same `f32` degree round trip that tiny-skia takes. The
/// wasm build already computed these values, so its output does not change.
pub fn rotation(radians: f64) -> Transform {
    let angle = (radians as f32).to_degrees().to_radians();
    let (sin, cos) = (libm::sinf(angle), libm::cosf(angle));
    Transform::from_row(cos, sin, -sin, cos, 0.0, 0.0)
}

/// [`rotation`] about the point `(cx, cy)`, composed as tiny-skia's
/// `Transform::from_rotate_at` composes it.
pub fn rotation_at(radians: f64, cx: f32, cy: f32) -> Transform {
    Transform::from_translate(cx, cy)
        .pre_concat(rotation(radians))
        .pre_translate(-cx, -cy)
}

/// Normalised rect to pixel rect in a `width` x `height` buffer.
pub fn rect_px(r: &Rect, width: u32, height: u32) -> tiny_skia::Rect {
    let w = width as f32;
    let h = height as f32;
    tiny_skia::Rect::from_xywh(
        (r.x as f32) * w,
        (r.y as f32) * h,
        ((r.width as f32) * w).max(0.01),
        ((r.height as f32) * h).max(0.01),
    )
    .expect("finite, positive after clamp")
}

/// Closed polygon from normalised points.
pub fn polygon_path(points: &[[f64; 2]], width: u32, height: u32) -> Option<Path> {
    polygon_path_px(points, width as f32, height as f32)
}

/// [`polygon_path`] in a buffer whose size is given as `f32`.
pub fn polygon_path_px(points: &[[f64; 2]], width: f32, height: f32) -> Option<Path> {
    if points.len() < 3 {
        return None;
    }
    let mut pb = PathBuilder::new();
    for (i, p) in points.iter().enumerate() {
        let x = (p[0] as f32) * width;
        let y = (p[1] as f32) * height;
        if i == 0 {
            pb.move_to(x, y);
        } else {
            pb.line_to(x, y);
        }
    }
    pb.close();
    pb.finish()
}

/// Coverage mask (0..=255) of a path, anti-aliased, in a `width` x `height` buffer.
pub fn coverage_mask(path: &Path, width: u32, height: u32) -> Vec<u8> {
    let mut pixmap = Pixmap::new(width, height).expect("dimensions validated");
    let mut paint = Paint::default();
    paint.set_color_rgba8(255, 255, 255, 255);
    paint.anti_alias = true;
    pixmap.fill_path(path, &paint, FillRule::Winding, Transform::identity(), None);
    pixmap.pixels().iter().map(|p| p.alpha()).collect()
}

/// Largest side tiny-skia fills in one piece. A larger pixmap is filled in
/// tiles of this size, anchored at its origin, each with its own clip.
const FILL_TILE: u32 = 8191;

/// Coverage of `path` in a `width` x `height` image, computed only near the
/// pixels the path can touch.
///
/// Returns the window `[x0, y0, x1, y1]` (half-open, inside the image) and its
/// mask, row by row. Every byte equals the same pixel of
/// [`coverage_mask`] over the whole image, so a region costs its own size, not
/// the image's. The window reproduces the whole-image fill exactly: it keeps
/// tiny-skia's tile grid, and it moves the path by whole pixels only where the
/// move cannot change a clipped edge. That holds for a path that stays inside
/// its tile, and for an axis-aligned rectangle anywhere. Any other path is
/// filled from the origin of its tile, as the whole-image fill does.
pub fn coverage_window(
    path: &Path,
    axis_aligned: bool,
    width: u32,
    height: u32,
) -> Option<([usize; 4], Vec<u8>)> {
    let b = path.bounds();
    // The pixels tiny-skia can cover, plus one pixel so that no edge lies on
    // the window's clip where it did not lie on the image's.
    let ir = [
        b.left().floor(),
        b.top().floor(),
        b.right().ceil(),
        b.bottom().ceil(),
    ];
    let clamp = |v: f32, max: u32| v.clamp(0.0, max as f32) as u32;
    let window = [
        clamp(ir[0] - 1.0, width),
        clamp(ir[1] - 1.0, height),
        clamp(ir[2] + 1.0, width),
        clamp(ir[3] + 1.0, height),
    ];
    if window[0] >= window[2] || window[1] >= window[3] {
        return None;
    }
    let tiled = width > FILL_TILE || height > FILL_TILE;
    let (tile_w, tile_h) = if tiled {
        (FILL_TILE, FILL_TILE)
    } else {
        (width, height)
    };
    let ww = (window[2] - window[0]) as usize;
    let wh = (window[3] - window[1]) as usize;
    let mut mask = vec![0u8; ww * wh];
    let mut paint = Paint::default();
    paint.set_color_rgba8(255, 255, 255, 255);
    paint.anti_alias = true;
    for ty in (window[1] / tile_h)..=((window[3] - 1) / tile_h) {
        for tx in (window[0] / tile_w)..=((window[2] - 1) / tile_w) {
            let tile = [
                tx * tile_w,
                ty * tile_h,
                (tx * tile_w + tile_w).min(width),
                (ty * tile_h + tile_h).min(height),
            ];
            let part = [
                window[0].max(tile[0]),
                window[1].max(tile[1]),
                window[2].min(tile[2]),
                window[3].min(tile[3]),
            ];
            let contained = ir[0] >= tile[0] as f32
                && ir[1] >= tile[1] as f32
                && ir[2] <= tile[2] as f32
                && ir[3] <= tile[3] as f32;
            let (ox, oy) = if axis_aligned || contained {
                (part[0], part[1])
            } else {
                (tile[0], tile[1])
            };
            let Some(mut pixmap) = Pixmap::new(part[2] - ox, part[3] - oy) else {
                continue;
            };
            let moved = if (ox, oy) == (0, 0) {
                Some(path.clone())
            } else {
                path.clone()
                    .transform(Transform::from_translate(-(ox as f32), -(oy as f32)))
            };
            let Some(moved) = moved else {
                continue;
            };
            pixmap.fill_path(
                &moved,
                &paint,
                FillRule::Winding,
                Transform::identity(),
                None,
            );
            let pw = pixmap.width() as usize;
            let pixels = pixmap.pixels();
            for y in part[1]..part[3] {
                let src = (y - oy) as usize * pw + (part[0] - ox) as usize;
                let dst = (y - window[1]) as usize * ww + (part[0] - window[0]) as usize;
                let n = (part[2] - part[0]) as usize;
                for (d, p) in mask[dst..dst + n].iter_mut().zip(&pixels[src..src + n]) {
                    *d = p.alpha();
                }
            }
        }
    }
    let window = window.map(|v| v as usize);
    Some((window, mask))
}

/// Coverage mask for an axis-aligned rectangle (exact, with fractional edges).
pub fn rect_mask(rect: &tiny_skia::Rect, width: u32, height: u32) -> Vec<u8> {
    let path = PathBuilder::from_rect(*rect);
    coverage_mask(&path, width, height)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn conversions_match_the_per_pixel_formulas_for_every_value() {
        let mut data = Vec::new();
        for a in 0..=255u8 {
            for c in 0..=255u8 {
                data.extend_from_slice(&[c, 255 - c, c / 2, a]);
            }
        }
        let img = RgbaImage::from_vec(256, 256, data).unwrap();
        let pixmap = to_pixmap(&img);
        for (src, dst) in img.data().as_chunks::<4>().0.iter().zip(pixmap.pixels()) {
            let a = src[3] as u32;
            let p = |c: u8| ((c as u32 * a + 127) / 255) as u8;
            let want = [p(src[0]), p(src[1]), p(src[2]), src[3]];
            assert_eq!([dst.red(), dst.green(), dst.blue(), dst.alpha()], want);
        }
        let back = from_pixmap(&pixmap);
        for (px, out) in pixmap.pixels().iter().zip(back.data().as_chunks::<4>().0) {
            let a = px.alpha() as u32;
            let u = |c: u8| ((c as u32 * 255 + a / 2) / a).min(255) as u8;
            let want = if a == 0 {
                [0, 0, 0, 0]
            } else {
                [u(px.red()), u(px.green()), u(px.blue()), px.alpha()]
            };
            assert_eq!(*out, want);
        }
    }

    #[test]
    fn pixmap_round_trip_is_exact_for_opaque_and_close_for_alpha() {
        let mut data = Vec::new();
        for i in 0..256u32 {
            data.extend_from_slice(&[
                i as u8,
                (255 - i) as u8,
                77,
                if i % 2 == 0 { 255 } else { 128 },
            ]);
        }
        let img = RgbaImage::from_vec(16, 16, data).unwrap();
        let back = from_pixmap(&to_pixmap(&img));
        for (a, b) in img
            .data()
            .as_chunks::<4>()
            .0
            .iter()
            .zip(back.data().as_chunks::<4>().0)
        {
            if a[3] == 255 {
                assert_eq!(a, b);
            } else {
                for c in 0..3 {
                    assert!((a[c] as i32 - b[c] as i32).abs() <= 1, "{a:?} vs {b:?}");
                }
                assert_eq!(a[3], b[3]);
            }
        }
    }

    /// Every byte of the window equals the same pixel of the whole-image mask,
    /// and the whole-image mask is zero outside the window.
    fn assert_window_matches(path: &Path, axis_aligned: bool, w: u32, h: u32, what: &str) {
        let full = coverage_mask(path, w, h);
        let Some((win, mask)) = coverage_window(path, axis_aligned, w, h) else {
            assert!(
                full.iter().all(|&m| m == 0),
                "{what}: no window, some coverage"
            );
            return;
        };
        let ww = win[2] - win[0];
        for y in 0..h as usize {
            for x in 0..w as usize {
                let inside = (win[0]..win[2]).contains(&x) && (win[1]..win[3]).contains(&y);
                let expected = full[y * w as usize + x];
                let actual = if inside {
                    mask[(y - win[1]) * ww + (x - win[0])]
                } else {
                    0
                };
                assert_eq!(actual, expected, "{what}: pixel ({x}, {y})");
            }
        }
    }

    #[test]
    fn a_coverage_window_equals_the_whole_image_mask() {
        let mut seed = 0x5eed_u64;
        let mut next = move || {
            seed = seed
                .wrapping_mul(6_364_136_223_846_793_005)
                .wrapping_add(1_442_695_040_888_963_407);
            (seed >> 11) as f64 / (1u64 << 53) as f64
        };
        // 9000 px crosses tiny-skia's fill tile of 8191 px.
        for (w, h) in [(97, 61), (300, 200), (9000, 40), (40, 9000)] {
            for case in 0..150 {
                let rect = Rect {
                    x: next() * 1.4 - 0.3,
                    y: next() * 1.4 - 0.3,
                    width: if case % 5 == 0 {
                        next() * 0.01
                    } else {
                        next() * 0.8
                    } + 1e-4,
                    height: if case % 7 == 0 {
                        next() * 0.01
                    } else {
                        next() * 0.8
                    } + 1e-4,
                };
                let path = PathBuilder::from_rect(rect_px(&rect, w, h));
                assert_window_matches(&path, true, w, h, &format!("{w}x{h} rect {rect:?}"));
                let n = 3 + case % 4;
                let spread = if case % 3 == 0 { 0.05 } else { 0.7 };
                let (cx, cy) = (next() * 1.4 - 0.2, next() * 1.4 - 0.2);
                let points: Vec<[f64; 2]> = (0..n)
                    .map(|_| [cx + (next() - 0.5) * spread, cy + (next() - 0.5) * spread])
                    .collect();
                if let Some(path) = polygon_path(&points, w, h) {
                    assert_window_matches(&path, false, w, h, &format!("{w}x{h} path {points:?}"));
                }
            }
        }
    }

    #[test]
    fn rotation_takes_sin_and_cos_from_libm() {
        // At 0.281 rad the platform `f32::sin` of macOS and the wasm32 one
        // differ in the last bit; `libm` is the same on every target.
        let angle = (0.281f32).to_degrees().to_radians();
        let t = rotation(0.281);
        assert_eq!(t.sx.to_bits(), libm::cosf(angle).to_bits());
        assert_eq!(t.ky.to_bits(), libm::sinf(angle).to_bits());
        assert_eq!(t.kx.to_bits(), (-libm::sinf(angle)).to_bits());
        assert_eq!(t.sy.to_bits(), libm::cosf(angle).to_bits());
    }

    #[test]
    fn rotation_at_keeps_its_centre_fixed() {
        let t = rotation_at(0.9, 12.0, -3.5);
        let mut p = [tiny_skia::Point::from_xy(12.0, -3.5)];
        t.map_points(&mut p);
        assert!((p[0].x - 12.0).abs() < 1e-5 && (p[0].y + 3.5).abs() < 1e-5);
    }

    #[test]
    fn masks_cover_the_expected_area() {
        let r = tiny_skia::Rect::from_xywh(2.0, 2.0, 4.0, 4.0).unwrap();
        let m = rect_mask(&r, 8, 8);
        assert_eq!(m[3 * 8 + 3], 255);
        assert_eq!(m[0], 0);
        let tri = polygon_path(&[[0.0, 0.0], [1.0, 0.0], [0.0, 1.0]], 8, 8).unwrap();
        let c = coverage_mask(&tri, 8, 8);
        assert_eq!(c[1], 255);
        assert_eq!(c[7 * 8 + 7], 0);
    }
}
