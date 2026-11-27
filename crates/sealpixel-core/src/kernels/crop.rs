//! Crop stage: flip, rotate about the centre, cut a rectangle of the rotated
//! bounding box, fill exposed areas.
//!
//! Implemented as an inverse mapping: every output pixel centre is mapped back
//! into the source with the affine from `geometry` and sampled bilinearly in
//! premultiplied integer space (see `sample`). Taps outside the source read
//! the fill colour.

use crate::geometry::{Affine, Size};
use crate::plan::{CropMask, CropStage};
use crate::RgbaImage;

/// The fill colour as straight-alpha u8. A fully transparent fill is
/// `[0, 0, 0, 0]`, as a transparent tap carries no colour.
fn fill_pixel(fill: Option<[f64; 4]>) -> [u8; 4] {
    match fill {
        None => [0, 0, 0, 0],
        Some([r, g, b, a]) => {
            let to_u8 = |v: f64| crate::math::round(clamp01(v) * 255.0) as u8;
            let a = to_u8(a);
            if a == 0 {
                return [0, 0, 0, 0];
            }
            [to_u8(r), to_u8(g), to_u8(b), a]
        }
    }
}

pub fn apply(stage: &CropStage, out: Size, transform: &Affine, img: RgbaImage) -> RgbaImage {
    let cropped = if let Some(offset) = integer_translation(transform) {
        copy_rect(&img, out, offset, fill_pixel(stage.fill))
    } else {
        sample(&img, out, transform, fill_pixel(stage.fill))
    };
    match stage.mask {
        Some(CropMask::Circle) => circle_mask(cropped),
        None => cropped,
    }
}

/// Multiplies alpha by the coverage of the ellipse inscribed in the image.
/// The edge is anti-aliased over one pixel using the normalised radial
/// distance scaled back to pixels along the shorter axis, with exact IEEE
/// operations and `libm`-identical rounding (see `crate::math`), so
/// native and wasm agree bit for bit.
fn circle_mask(img: RgbaImage) -> RgbaImage {
    let (w, h) = (img.width(), img.height());
    let rx = w as f64 / 2.0;
    let ry = h as f64 / 2.0;
    let edge = libm::fmin(rx, ry);
    let mut data = img.into_vec();
    for y in 0..h {
        let dy = (y as f64 + 0.5 - ry) / ry;
        for x in 0..w {
            let dx = (x as f64 + 0.5 - rx) / rx;
            let d = f64::sqrt(dx * dx + dy * dy);
            // Distance from the edge in pixels along the shorter axis; +0.5 centres the ramp on the outline.
            let coverage = clamp01((1.0 - d) * edge + 0.5);
            if coverage < 1.0 {
                let i = ((y * w + x) * 4 + 3) as usize;
                data[i] = crate::math::round(data[i] as f64 * coverage) as u8;
            }
        }
    }
    RgbaImage::from_vec(w, h, data).expect("dimensions unchanged")
}

/// `Some((dx, dy))` when the transform is a pure integer translation.
fn integer_translation(t: &Affine) -> Option<(i64, i64)> {
    let [a, b, c, d, e, f] = *t;
    if a == 1.0 && b == 0.0 && c == 0.0 && d == 1.0 && e == f64::floor(e) && f == f64::floor(f) {
        Some((e as i64, f as i64))
    } else {
        None
    }
}

/// Exact copy for axis-aligned, integer-offset crops. Areas outside the source
/// receive the (straight) fill colour.
fn copy_rect(img: &RgbaImage, out: Size, offset: (i64, i64), fill_px: [u8; 4]) -> RgbaImage {
    let (w, h) = (img.width() as i64, img.height() as i64);
    let src = img.data();
    let mut data = Vec::with_capacity((out.width as usize) * (out.height as usize) * 4);
    for oy in 0..out.height as i64 {
        let sy = oy + offset.1;
        for ox in 0..out.width as i64 {
            let sx = ox + offset.0;
            if sx >= 0 && sx < w && sy >= 0 && sy < h {
                let i = ((sy * w + sx) * 4) as usize;
                data.extend_from_slice(&src[i..i + 4]);
            } else {
                data.extend_from_slice(&fill_px);
            }
        }
    }
    RgbaImage::from_vec(out.width, out.height, data).expect("dimensions validated by geometry")
}

/// Fractional bits of a bilinear tap position.
const SUBPIXEL_BITS: u32 = 8;
const SUBPIXEL: u32 = 1 << SUBPIXEL_BITS;

/// Bilinear inverse mapping in integer arithmetic.
///
/// The source position of each output pixel centre comes from the affine in
/// `f64`, as before. It is quantised once to the nearest 1/256 px with
/// `floor(s · 256 + 0.5)`: the
/// top bits are the tap, the low 8 bits the fraction `fx`, `fy` in 0..256. The
/// four weights `(256 - fx)(256 - fy)`, `fx(256 - fy)`, ... sum to `2^16`.
///
/// Interpolation is premultiplied: `pa = Σ w · a` and `pc = Σ w · c · a`. The
/// straight colour is `round(pc / pa)` and the alpha `round(pa / 2^16)`, both
/// rounded half up. Taking the ratio of the two sums unpremultiplies without
/// an intermediate rounding. Bounds: `c · a ≤ 65025`, so
/// `pc ≤ 65025 · 2^16 < 2^32`, and `pc + pa / 2` stays below `2^32` as
/// `pa / 2 ≤ 255 · 2^15`. When all four taps are opaque, `pa = 255 · 2^16`
/// and the colour is `(Σ w · c + 2^15) >> 16`, the same value without the division.
fn sample(img: &RgbaImage, out: Size, t: &Affine, fill: [u8; 4]) -> RgbaImage {
    let (w, h) = (img.width() as i64, img.height() as i64);
    let src = img.data();
    let tap = |x: i64, y: i64| -> [u8; 4] {
        if x < 0 || y < 0 || x >= w || y >= h {
            return fill;
        }
        let i = ((y * w + x) * 4) as usize;
        [src[i], src[i + 1], src[i + 2], src[i + 3]]
    };
    let scale = f64::from(SUBPIXEL);
    let mut data = vec![0u8; (out.width as usize) * (out.height as usize) * 4];
    let mut o = 0;
    for oy in 0..out.height {
        let py = oy as f64 + 0.5;
        for ox in 0..out.width {
            let px = ox as f64 + 0.5;
            // Source position of this output pixel centre, then shift to
            // sample-centre space so integer coordinates land on pixel centres.
            let sx = t[0] * px + t[2] * py + t[4] - 0.5;
            let sy = t[1] * px + t[3] * py + t[5] - 0.5;
            // Nearest 1/256 px, so a position a rounding error away from a
            // pixel centre (a 90° turn, for example) samples that pixel alone.
            let qx = f64::floor(sx * scale + 0.5) as i64;
            let qy = f64::floor(sy * scale + 0.5) as i64;
            let (x0, y0) = (qx >> SUBPIXEL_BITS, qy >> SUBPIXEL_BITS);
            let fx = (qx & (SUBPIXEL as i64 - 1)) as u32;
            let fy = (qy & (SUBPIXEL as i64 - 1)) as u32;
            let taps = [
                tap(x0, y0),
                tap(x0 + 1, y0),
                tap(x0, y0 + 1),
                tap(x0 + 1, y0 + 1),
            ];
            let weights = [
                (SUBPIXEL - fx) * (SUBPIXEL - fy),
                fx * (SUBPIXEL - fy),
                (SUBPIXEL - fx) * fy,
                fx * fy,
            ];
            data[o..o + 4].copy_from_slice(&blend(&taps, &weights));
            o += 4;
        }
    }
    RgbaImage::from_vec(out.width, out.height, data).expect("dimensions validated by geometry")
}

/// One bilinear output pixel from four straight-alpha taps and weights that
/// sum to `2^16` (see [`sample`] for the rounding and the bounds).
#[inline]
fn blend(taps: &[[u8; 4]; 4], weights: &[u32; 4]) -> [u8; 4] {
    const HALF: u32 = 1 << 15;
    if taps.iter().all(|p| p[3] == 255) {
        let mut out = [255u8; 4];
        for (c, slot) in out.iter_mut().enumerate().take(3) {
            let sum: u32 = taps
                .iter()
                .zip(weights)
                .map(|(p, &w)| p[c] as u32 * w)
                .sum();
            *slot = ((sum + HALF) >> 16) as u8;
        }
        return out;
    }
    let pa: u32 = taps
        .iter()
        .zip(weights)
        .map(|(p, &w)| p[3] as u32 * w)
        .sum();
    if pa == 0 {
        return [0, 0, 0, 0];
    }
    let mut out = [0u8; 4];
    for (c, slot) in out.iter_mut().enumerate().take(3) {
        let pc: u32 = taps
            .iter()
            .zip(weights)
            .map(|(p, &w)| p[c] as u32 * p[3] as u32 * w)
            .sum();
        *slot = ((pc + pa / 2) / pa).min(255) as u8;
    }
    out[3] = ((pa + HALF) >> 16) as u8;
    out
}

#[inline]
fn clamp01(v: f64) -> f64 {
    clamp(v, 0.0, 1.0)
}

#[inline]
fn clamp(v: f64, lo: f64, hi: f64) -> f64 {
    if v < lo {
        lo
    } else if v > hi {
        hi
    } else {
        v
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geometry::resolve;
    use crate::plan::{Rect, RenderPlan, Stage};

    fn checker(w: u32, h: u32) -> RgbaImage {
        let mut data = Vec::new();
        for y in 0..h {
            for x in 0..w {
                let on = (x + y) % 2 == 0;
                data.extend_from_slice(if on {
                    &[255, 0, 0, 255]
                } else {
                    &[0, 0, 255, 255]
                });
            }
        }
        RgbaImage::from_vec(w, h, data).unwrap()
    }

    #[test]
    fn circle_mask_keeps_the_centre_and_clears_the_corners() {
        let img = RgbaImage::from_vec(40, 40, vec![200u8; 40 * 40 * 4]).unwrap();
        let out = circle_mask(img);
        let px = |x: u32, y: u32| out.data()[((y * 40 + x) * 4 + 3) as usize];
        assert_eq!(px(20, 20), 200, "centre keeps its alpha");
        assert_eq!(px(0, 0), 0, "corner is transparent");
        assert_eq!(px(39, 39), 0);
        assert!(
            px(20, 0) >= 190,
            "top edge midpoint is (almost fully) inside the circle: {}",
            px(20, 0)
        );
        // The rim is anti-aliased: some pixels are partially covered.
        let partial = (0..40u32)
            .flat_map(|y| (0..40u32).map(move |x| (x, y)))
            .filter(|&(x, y)| px(x, y) > 0 && px(x, y) < 200)
            .count();
        assert!(partial > 20 && partial < 400, "rim pixels: {partial}");
    }

    fn run(stage: CropStage, img: RgbaImage) -> RgbaImage {
        let mut plan = RenderPlan::identity(img.width(), img.height());
        plan.stages.push(Stage::Crop(stage.clone()));
        let g = resolve(&plan, Size::new(img.width(), img.height())).unwrap();
        let s = &g.stages[0];
        apply(&stage, s.actual_out, &s.transform.unwrap(), img)
    }

    #[test]
    fn identity_crop_is_exact() {
        let img = checker(7, 5);
        assert_eq!(run(CropStage::default_for_test(), img.clone()), img);
    }

    #[test]
    fn flips_match_reference_transforms() {
        let img = checker(6, 4);
        let fx = run(
            CropStage {
                flip_x: true,
                ..CropStage::default_for_test()
            },
            img.clone(),
        );
        assert_eq!(fx, img.flip_horizontal());
        let fy = run(
            CropStage {
                flip_y: true,
                ..CropStage::default_for_test()
            },
            img.clone(),
        );
        assert_eq!(fy, img.flip_vertical());
    }

    #[test]
    fn rotate_90_matches_reference_rotation() {
        let img = checker(6, 4);
        let r = run(
            CropStage {
                rotation: core::f64::consts::FRAC_PI_2,
                ..CropStage::default_for_test()
            },
            img.clone(),
        );
        assert_eq!(r, img.rotate90());
    }

    #[test]
    fn axis_aligned_sub_rect_is_exact_copy() {
        let img = checker(8, 8);
        let out = run(
            CropStage {
                rect: Rect {
                    x: 0.25,
                    y: 0.5,
                    width: 0.5,
                    height: 0.25,
                },
                ..CropStage::default_for_test()
            },
            img.clone(),
        );
        assert_eq!((out.width(), out.height()), (4, 2));
        // Pixel (0,0) of the output is source (2,4): (2+4)%2==0 -> red.
        assert_eq!(&out.data()[0..4], &[255, 0, 0, 255]);
    }

    #[test]
    fn rotation_exposes_fill() {
        let img = checker(10, 10);
        let out = run(
            CropStage {
                rotation: 0.4,
                fill: Some([0.0, 1.0, 0.0, 1.0]),
                ..CropStage::default_for_test()
            },
            img,
        );
        assert_eq!(&out.data()[0..4], &[0, 255, 0, 255], "corner is fill");
        let c = ((out.height() / 2) * out.width() + out.width() / 2) as usize * 4;
        assert_ne!(&out.data()[c..c + 4], &[0, 255, 0, 255], "centre is image");
    }

    #[test]
    fn transparent_fill_when_absent() {
        let out = run(
            CropStage {
                rotation: 0.4,
                ..CropStage::default_for_test()
            },
            checker(10, 10),
        );
        assert_eq!(out.data()[3], 0);
    }

    /// One bilinear sample in premultiplied f64, as the stage computed it before.
    fn reference_sample(img: &RgbaImage, sx: f64, sy: f64) -> [f64; 4] {
        let (w, h) = (img.width() as i64, img.height() as i64);
        let tap = |x: i64, y: i64| -> [f64; 4] {
            if x < 0 || y < 0 || x >= w || y >= h {
                return [0.0; 4];
            }
            let i = ((y * w + x) * 4) as usize;
            let p = &img.data()[i..i + 4];
            let a = p[3] as f64;
            [
                p[0] as f64 * a / 255.0,
                p[1] as f64 * a / 255.0,
                p[2] as f64 * a / 255.0,
                a,
            ]
        };
        let (x0, y0) = (sx.floor(), sy.floor());
        let (fx, fy) = (sx - x0, sy - y0);
        let (x0, y0) = (x0 as i64, y0 as i64);
        let (p00, p10, p01, p11) = (
            tap(x0, y0),
            tap(x0 + 1, y0),
            tap(x0, y0 + 1),
            tap(x0 + 1, y0 + 1),
        );
        let mut acc = [0.0; 4];
        for c in 0..4 {
            let top = p00[c] + (p10[c] - p00[c]) * fx;
            let bottom = p01[c] + (p11[c] - p01[c]) * fx;
            acc[c] = top + (bottom - top) * fy;
        }
        acc
    }

    #[test]
    fn integer_bilinear_is_close_to_f64() {
        let (w, h) = (23u32, 17u32);
        let mut data = Vec::new();
        for i in 0..w * h {
            let v = i.wrapping_mul(2_654_435_761);
            let alpha = [0u8, 1, 128, 255][(v >> 30) as usize];
            data.extend_from_slice(&[(v >> 8) as u8, (v >> 16) as u8, (v >> 24) as u8, alpha]);
        }
        let img = RgbaImage::from_vec(w, h, data).unwrap();
        let stage = CropStage {
            rotation: 0.37,
            ..CropStage::default_for_test()
        };
        let mut plan = RenderPlan::identity(w, h);
        plan.stages.push(Stage::Crop(stage.clone()));
        let g = resolve(&plan, Size::new(w, h)).unwrap();
        let (out_size, t) = (g.stages[0].actual_out, g.stages[0].transform.unwrap());
        let out = apply(&stage, out_size, &t, img.clone());
        for oy in 0..out_size.height {
            for ox in 0..out_size.width {
                let (px, py) = (ox as f64 + 0.5, oy as f64 + 0.5);
                let sx = t[0] * px + t[2] * py + t[4] - 0.5;
                let sy = t[1] * px + t[3] * py + t[5] - 0.5;
                let r = reference_sample(&img, sx, sy);
                let i = ((oy * out_size.width + ox) * 4) as usize;
                let got = &out.data()[i..i + 4];
                // Positions are quantised to 1/256 px, so allow one level of alpha.
                assert!(
                    (got[3] as f64 - r[3]).abs() <= 1.5,
                    "alpha at {ox},{oy}: {got:?} {r:?}"
                );
                // Colour matters only where there is enough alpha to see it.
                if r[3] >= 32.0 {
                    for c in 0..3 {
                        let want = r[c] * 255.0 / r[3];
                        assert!(
                            (got[c] as f64 - want).abs() <= 2.0,
                            "channel {c} at {ox},{oy}: {got:?} against {want}"
                        );
                    }
                }
            }
        }
    }
}
