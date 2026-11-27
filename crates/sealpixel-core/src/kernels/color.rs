//! Colour stage: per-channel LUT (exposure, brightness, contrast, gamma), then
//! a 4x5 matrix (saturation and preset), then clarity, then vignette.
//!
//! Parameter ranges are -1..=1 unless noted; every default is the identity.
//! The mapping from parameter to effect is part of the wire contract: changing
//! it changes every golden hash.

use crate::kernels::blur::box_blur3;
use crate::plan::ColorStage;
use crate::RgbaImage;

/// Rec. 709 luma weights in 1/10000 units.
const LUMA_R: f64 = 0.2126;
const LUMA_G: f64 = 0.7152;
const LUMA_B: f64 = 0.0722;

pub fn apply(stage: &ColorStage, img: RgbaImage) -> RgbaImage {
    let (width, height) = (img.width() as usize, img.height() as usize);
    if width == 0 || height == 0 {
        return img;
    }
    let mut data = img.into_vec();

    let lut = needs_lut(stage).then(|| build_lut(stage));
    let matrix = build_matrix(stage).map(|m| FixedMatrix::new(&m));
    let clarity = (stage.clarity != 0.0).then(|| Clarity::new(stage.clarity, width, height));
    let vignette = (stage.vignette != 0.0).then(|| Vignette::new(stage.vignette, width, height));

    // Every step is per pixel except the blur inside clarity. The steps are
    // therefore fused into as few passes over the image as the blur allows:
    // LUT, matrix and luma in one pass, then clarity and vignette in a second.
    // The order per pixel is the documented one: LUT, matrix, clarity, vignette.
    let mut luma = clarity.as_ref().map(|_| vec![0u16; width * height]);
    let vignette_in_first_pass = clarity.is_none();
    if lut.is_some() || matrix.is_some() || luma.is_some() || vignette.is_some() {
        for (y, row) in data.chunks_exact_mut(width * 4).enumerate() {
            let vrow = vignette
                .as_ref()
                .filter(|_| vignette_in_first_pass)
                .map(|v| v.row(y));
            for (x, px) in row.as_chunks_mut::<4>().0.iter_mut().enumerate() {
                if let Some(lut) = &lut {
                    px[0] = lut[px[0] as usize];
                    px[1] = lut[px[1] as usize];
                    px[2] = lut[px[2] as usize];
                }
                if let Some(m) = &matrix {
                    m.apply(px);
                }
                if let Some(luma) = &mut luma {
                    luma[y * width + x] = luma12(px);
                }
                if let (Some(v), Some(ey)) = (&vignette, vrow) {
                    v.apply(px, ey, x);
                }
            }
        }
    }

    if let (Some(clarity), Some(luma)) = (clarity, luma) {
        let mut blurred = luma.clone();
        box_blur3(&mut blurred, width, height, clarity.radius);
        for (y, row) in data.chunks_exact_mut(width * 4).enumerate() {
            let vrow = vignette.as_ref().map(|v| v.row(y));
            let at = y * width;
            for (x, px) in row.as_chunks_mut::<4>().0.iter_mut().enumerate() {
                clarity.apply(px, luma[at + x], blurred[at + x]);
                if let (Some(v), Some(ey)) = (&vignette, vrow) {
                    v.apply(px, ey, x);
                }
            }
        }
    }

    RgbaImage::from_vec(width as u32, height as u32, data).expect("dimensions unchanged")
}

fn needs_lut(s: &ColorStage) -> bool {
    s.brightness != 0.0 || s.contrast != 0.0 || s.exposure != 0.0 || s.gamma != 1.0
}

/// 256-entry lookup table for the tonal adjustments.
pub fn build_lut(s: &ColorStage) -> [u8; 256] {
    let exposure_gain = libm::pow(2.0, clamp(s.exposure, -3.0, 3.0));
    let brightness = clamp(s.brightness, -1.0, 1.0) * 0.5;
    let contrast = 1.0 + clamp(s.contrast, -1.0, 1.0);
    let inv_gamma = 1.0 / clamp(s.gamma, 0.1, 10.0);
    let mut lut = [0u8; 256];
    for (i, slot) in lut.iter_mut().enumerate() {
        let mut x = i as f64 / 255.0;
        x *= exposure_gain;
        x += brightness;
        x = (x - 0.5) * contrast + 0.5;
        x = clamp(x, 0.0, 1.0);
        if inv_gamma != 1.0 {
            x = libm::pow(x, inv_gamma);
        }
        *slot = to_u8(x);
    }
    lut
}

/// Combined 4x5 matrix, or `None` when it is the identity.
pub fn build_matrix(s: &ColorStage) -> Option<[[f64; 5]; 4]> {
    let mut m = identity();
    let mut any = false;

    let sat = clamp(s.saturation, -1.0, 1.0);
    if sat != 0.0 {
        let f = 1.0 + sat;
        let (r, g, b) = (LUMA_R * (1.0 - f), LUMA_G * (1.0 - f), LUMA_B * (1.0 - f));
        let sm = [
            [r + f, g, b, 0.0, 0.0],
            [r, g + f, b, 0.0, 0.0],
            [r, g, b + f, 0.0, 0.0],
            [0.0, 0.0, 0.0, 1.0, 0.0],
        ];
        m = multiply(&sm, &m);
        any = true;
    }

    if let Some(preset) = s.matrix {
        let k = clamp(s.strength, 0.0, 1.0);
        if k > 0.0 {
            let id = identity();
            let mut blended = [[0.0; 5]; 4];
            for r in 0..4 {
                for c in 0..5 {
                    blended[r][c] = id[r][c] * (1.0 - k) + preset[r][c] * k;
                }
            }
            m = multiply(&blended, &m);
            any = true;
        }
    }

    any.then_some(m)
}

fn identity() -> [[f64; 5]; 4] {
    [
        [1.0, 0.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 0.0, 1.0, 0.0],
    ]
}

/// `a * b` for 4x5 augmented matrices (apply `b` first, then `a`).
fn multiply(a: &[[f64; 5]; 4], b: &[[f64; 5]; 4]) -> [[f64; 5]; 4] {
    let mut out = [[0.0; 5]; 4];
    for r in 0..4 {
        for c in 0..5 {
            let mut v = 0.0;
            for k in 0..4 {
                v += a[r][k] * b[k][c];
            }
            if c == 4 {
                v += a[r][4];
            }
            out[r][c] = v;
        }
    }
    out
}

/// Fractional bits of the fixed-point colour matrix.
const MATRIX_SHIFT: u32 = 14;
/// Largest magnitude of a matrix coefficient or offset. Any coefficient near
/// this bound already saturates almost every pixel; the clamp exists to bound
/// the integer sums (see [`FixedMatrix`]).
const MATRIX_LIMIT: f64 = 32.0;

/// The 4x5 matrix in fixed point, applied to 0..=255 channels.
///
/// `out = clamp((Σ c[k] · in[k] + bias + 2^13) >> 14, 0, 255)` with
/// `c[k] = round(m[k] · 2^14)` and `bias = round(m[4] · 255 · 2^14)`. The shift
/// is a floor, so the result rounds half up. The identity rows are exact.
///
/// Overflow bound: coefficients and offsets are clamped to ±32, so
/// `|c[k]| ≤ 2^19` and each product is below `2^19 · 255 < 2^27`. Four
/// products are below `2^29`, the bias is at most `32 · 255 · 2^14 < 2^27`,
/// and the whole sum stays below `2^30`, inside `i32`.
struct FixedMatrix {
    rows: [[i32; 5]; 4],
    /// The alpha row is `[0, 0, 0, 1, 0]`, so alpha stays as it is.
    alpha_identity: bool,
}

impl FixedMatrix {
    fn new(m: &[[f64; 5]; 4]) -> Self {
        let scale = f64::from(1u32 << MATRIX_SHIFT);
        let fixed = |v: f64, unit: f64| {
            crate::math::round(clamp(v, -MATRIX_LIMIT, MATRIX_LIMIT) * unit * scale) as i32
        };
        let mut rows = [[0i32; 5]; 4];
        for (row, src) in rows.iter_mut().zip(m) {
            for k in 0..4 {
                row[k] = fixed(src[k], 1.0);
            }
            row[4] = fixed(src[4], 255.0);
        }
        let alpha_identity = rows[3] == [0, 0, 0, 1 << MATRIX_SHIFT, 0];
        Self {
            rows,
            alpha_identity,
        }
    }

    #[inline]
    fn apply(&self, px: &mut [u8; 4]) {
        let input = [px[0] as i32, px[1] as i32, px[2] as i32, px[3] as i32];
        let half = 1i32 << (MATRIX_SHIFT - 1);
        let channels = if self.alpha_identity { 3 } else { 4 };
        for (i, row) in self.rows.iter().enumerate().take(channels) {
            let v = row[0] * input[0]
                + row[1] * input[1]
                + row[2] * input[2]
                + row[3] * input[3]
                + row[4]
                + half;
            px[i] = (v >> MATRIX_SHIFT).clamp(0, 255) as u8;
        }
    }
}

/// Rec. 709 luma of the colour channels, 0..=4080 (8 bits shifted to 12).
#[inline]
fn luma12(px: &[u8; 4]) -> u16 {
    let l = (px[0] as u32 * 2126 + px[1] as u32 * 7152 + px[2] as u32 * 722 + 5000) / 10000;
    (l as u16) << 4
}

/// Fractional bits of the clarity amount.
const CLARITY_SHIFT: u32 = 12;

/// Unsharp mask on luma. Radius is 1% of the shorter side, at least 1 px, so
/// the effect scales with the buffer and matches between working copy and original.
///
/// Every colour channel moves by `(luma - blurred) / 16 · amount` levels, in
/// fixed point: `delta = (d · q + 2^15) >> 16` with `d = luma - blurred` in
/// 12-bit luma units and `q = round(amount · 2^12)`. The shift is a floor, so
/// the delta rounds half up. Bound: `|d| ≤ 4080` and `|q| ≤ 4096`, so
/// `|d · q| < 2^24`.
struct Clarity {
    q: i32,
    radius: usize,
}

impl Clarity {
    fn new(clarity: f64, width: usize, height: usize) -> Self {
        let amount = clamp(clarity, -1.0, 1.0);
        let radius = ((width.min(height) as f64 * 0.01) + 0.5) as usize;
        Self {
            q: crate::math::round(amount * f64::from(1u32 << CLARITY_SHIFT)) as i32,
            radius: radius.max(1),
        }
    }

    #[inline]
    fn apply(&self, px: &mut [u8; 4], luma: u16, blurred: u16) {
        let d = luma as i32 - blurred as i32;
        let shift = CLARITY_SHIFT + 4;
        let delta = (d * self.q + (1 << (shift - 1))) >> shift;
        if delta == 0 {
            return;
        }
        for v in px.iter_mut().take(3) {
            *v = (*v as i32 + delta).clamp(0, 255) as u8;
        }
    }
}

/// Entries of the vignette table over the squared, normalised radius.
const VIGNETTE_STEPS: usize = 4096;
/// Fractional bits of the vignette factor.
const VIGNETTE_SHIFT: u32 = 15;
/// Fractional bits of the per-row and per-column table positions.
const VIGNETTE_POS_SHIFT: u32 = 16;

/// Radial darkening (positive) or brightening (negative) towards the corners.
///
/// The factor is `1 - amount · smoothstep(0.3, 1, r)`, where `r` is the
/// distance of the pixel centre from the image centre divided by the distance
/// of a corner. Integer version:
///
/// - In doubled coordinates the offsets are the integers `X = 2x + 1 - w` and
///   `Y = 2y + 1 - h`, and `r² = (X² + Y²) / (w² + h²)` exactly.
/// - `r²` is split per column and per row: `pos(x) = ⌊X² · N · 2^16 / (w² + h²)⌋`,
///   likewise per row, and the table index is `(pos(x) + pos(y)) >> 16`, in
///   `0..=N`. Each position is at most `N · 2^16 = 2^28`, so the sum fits `u32`.
///   The products use `u128`, which no image side can overflow.
/// - `table[i]` holds the factor at the bin centre `r² = (i + 0.5) / N` in
///   fixed point with 15 fractional bits. `amount` is in -1..=1, so the factor
///   is in 0..=2 and an entry is at most `2^16`.
/// - A channel becomes `min(255, (v · f + 2^14) >> 15)`, which rounds half up.
///   `v · f ≤ 255 · 2^16 < 2^24`.
struct Vignette {
    table: Vec<u32>,
    columns: Vec<u32>,
    rows: Vec<u32>,
}

impl Vignette {
    fn new(vignette: f64, width: usize, height: usize) -> Self {
        let amount = clamp(vignette, -1.0, 1.0);
        let one = f64::from(1u32 << VIGNETTE_SHIFT);
        let table = (0..=VIGNETTE_STEPS)
            .map(|i| {
                let r = f64::sqrt((i as f64 + 0.5) / VIGNETTE_STEPS as f64);
                let factor = 1.0 - amount * smoothstep(0.3, 1.0, r);
                crate::math::round(factor * one) as u32
            })
            .collect();
        let corner2 = (width as u128).pow(2) + (height as u128).pow(2);
        let positions = |len: usize| -> Vec<u32> {
            (0..len)
                .map(|i| {
                    let d = (2 * i as i128 + 1 - len as i128).unsigned_abs();
                    let pos = d * d * ((VIGNETTE_STEPS as u128) << VIGNETTE_POS_SHIFT) / corner2;
                    pos as u32
                })
                .collect()
        };
        Self {
            table,
            columns: positions(width),
            rows: positions(height),
        }
    }

    #[inline]
    fn row(&self, y: usize) -> u32 {
        self.rows[y]
    }

    #[inline]
    fn apply(&self, px: &mut [u8; 4], row: u32, x: usize) {
        let f = self.table[((self.columns[x] + row) >> VIGNETTE_POS_SHIFT) as usize];
        if f == 1 << VIGNETTE_SHIFT {
            return;
        }
        let half = 1u32 << (VIGNETTE_SHIFT - 1);
        for v in px.iter_mut().take(3) {
            *v = ((*v as u32 * f + half) >> VIGNETTE_SHIFT).min(255) as u8;
        }
    }
}

fn smoothstep(e0: f64, e1: f64, x: f64) -> f64 {
    let t = clamp((x - e0) / (e1 - e0), 0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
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

/// 0..=1 to 0..=255, round half away from zero.
#[inline]
fn to_u8(x: f64) -> u8 {
    crate::math::round(x * 255.0) as u8
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gradient() -> RgbaImage {
        let mut data = Vec::new();
        for y in 0..20u32 {
            for x in 0..30u32 {
                data.extend_from_slice(&[(x * 8) as u8, (y * 12) as u8, 90, 255]);
            }
        }
        RgbaImage::from_vec(30, 20, data).unwrap()
    }

    fn mean_rgb(img: &RgbaImage) -> f64 {
        let px = img.data().as_chunks::<4>().0;
        px.iter()
            .map(|p| (p[0] as f64 + p[1] as f64 + p[2] as f64) / 3.0)
            .sum::<f64>()
            / px.len() as f64
    }

    #[test]
    fn defaults_are_identity() {
        let img = gradient();
        assert_eq!(apply(&ColorStage::default(), img.clone()), img);
        let lut = build_lut(&ColorStage::default());
        assert!(lut.iter().enumerate().all(|(i, &v)| v as usize == i));
        assert!(build_matrix(&ColorStage::default()).is_none());
    }

    #[test]
    fn brightness_and_exposure_raise_the_mean() {
        let img = gradient();
        let base = mean_rgb(&img);
        let b = apply(
            &ColorStage {
                brightness: 0.4,
                ..Default::default()
            },
            img.clone(),
        );
        let e = apply(
            &ColorStage {
                exposure: 1.0,
                ..Default::default()
            },
            img.clone(),
        );
        assert!(mean_rgb(&b) > base + 20.0);
        assert!(mean_rgb(&e) > base + 20.0);
    }

    #[test]
    fn saturation_minus_one_is_grayscale() {
        let out = apply(
            &ColorStage {
                saturation: -1.0,
                ..Default::default()
            },
            gradient(),
        );
        for px in out.data().as_chunks::<4>().0 {
            assert!(
                (px[0] as i32 - px[1] as i32).abs() <= 1
                    && (px[1] as i32 - px[2] as i32).abs() <= 1
            );
        }
    }

    #[test]
    fn preset_matrix_with_zero_strength_is_identity() {
        let img = gradient();
        let stage = ColorStage {
            matrix: Some([
                [0.393, 0.769, 0.189, 0.0, 0.0],
                [0.349, 0.686, 0.168, 0.0, 0.0],
                [0.272, 0.534, 0.131, 0.0, 0.0],
                [0.0, 0.0, 0.0, 1.0, 0.0],
            ]),
            strength: 0.0,
            ..Default::default()
        };
        assert_eq!(apply(&stage, img.clone()), img);
    }

    #[test]
    fn vignette_darkens_corners_not_center() {
        let img = RgbaImage::from_vec(41, 41, vec![200; 41 * 41 * 4]).unwrap();
        let out = apply(
            &ColorStage {
                vignette: 1.0,
                ..Default::default()
            },
            img,
        );
        let at = |x: usize, y: usize| out.data()[(y * 41 + x) * 4];
        assert_eq!(at(20, 20), 200);
        assert!(at(0, 0) < 100);
        assert_eq!(out.data()[3], 200, "alpha untouched");
    }

    #[test]
    fn clarity_is_deterministic_and_keeps_flat_areas() {
        let flat = RgbaImage::from_vec(16, 16, vec![120; 16 * 16 * 4]).unwrap();
        let stage = ColorStage {
            clarity: 1.0,
            ..Default::default()
        };
        assert_eq!(apply(&stage, flat.clone()), flat);
        let a = apply(&stage, gradient());
        let b = apply(&stage, gradient());
        assert_eq!(a, b);
        assert_ne!(a, gradient());
    }

    /// The f64 matrix of the previous implementation, as a reference.
    fn matrix_f64(m: &[[f64; 5]; 4], px: [u8; 4]) -> [u8; 4] {
        let v = px.map(|c| c as f64 / 255.0);
        let mut out = [0u8; 4];
        for (i, row) in m.iter().enumerate() {
            let x = row[0] * v[0] + row[1] * v[1] + row[2] * v[2] + row[3] * v[3] + row[4];
            out[i] = to_u8(clamp(x, 0.0, 1.0));
        }
        out
    }

    fn pixels() -> impl Iterator<Item = [u8; 4]> {
        (0..=255u32)
            .step_by(3)
            .flat_map(|r| (0..=255u32).step_by(17).map(move |g| (r, g)))
            .flat_map(|(r, g)| {
                (0..=255u32)
                    .step_by(15)
                    .map(move |b| [r as u8, g as u8, b as u8, 200])
            })
    }

    #[test]
    fn fixed_matrix_is_within_one_level_of_f64() {
        let vintage = [
            [0.62, 0.32, 0.06, 0.0, 0.03],
            [0.22, 0.65, 0.13, 0.0, 0.02],
            [0.16, 0.24, 0.5, 0.0, 0.05],
            [0.0, 0.0, 0.0, 1.0, 0.0],
        ];
        let stage = ColorStage {
            saturation: 0.1,
            matrix: Some(vintage),
            strength: 0.7,
            ..Default::default()
        };
        let m = build_matrix(&stage).unwrap();
        let fixed = FixedMatrix::new(&m);
        for px in pixels() {
            let mut out = px;
            fixed.apply(&mut out);
            let reference = matrix_f64(&m, px);
            for c in 0..4 {
                assert!(
                    (out[c] as i32 - reference[c] as i32).abs() <= 1,
                    "{px:?}: {out:?} against {reference:?}"
                );
            }
            assert_eq!(out[3], px[3]);
        }
    }

    #[test]
    fn fixed_matrix_identity_rows_are_exact_and_extremes_do_not_overflow() {
        let id = FixedMatrix::new(&identity());
        for px in pixels() {
            let mut out = px;
            id.apply(&mut out);
            assert_eq!(out, px);
        }
        // Debug builds panic on i32 overflow; the largest sums must not reach it.
        for sign in [1.0, -1.0] {
            let big = [[sign * 1e9; 5]; 4];
            let m = FixedMatrix::new(&big);
            for px in [[255u8; 4], [0; 4], [255, 0, 255, 0]] {
                let mut out = px;
                m.apply(&mut out);
                let expected = if sign > 0.0 { 255 } else { 0 };
                assert_eq!(out, [expected; 4]);
            }
        }
    }

    #[test]
    fn vignette_is_symmetric_and_close_to_f64() {
        let (w, h) = (37usize, 22usize);
        let v = Vignette::new(0.8, w, h);
        let cx = w as f64 / 2.0;
        let cy = h as f64 / 2.0;
        let corner = f64::sqrt(cx * cx + cy * cy);
        for y in 0..h {
            for x in 0..w {
                let mut a = [200u8, 100, 30, 255];
                let mut b = a;
                v.apply(&mut a, v.row(y), x);
                v.apply(&mut b, v.row(h - 1 - y), w - 1 - x);
                assert_eq!(a, b, "point symmetry at {x},{y}");
                let dx = x as f64 + 0.5 - cx;
                let dy = y as f64 + 0.5 - cy;
                let r = f64::sqrt(dx * dx + dy * dy) / corner;
                let factor = 1.0 - 0.8 * smoothstep(0.3, 1.0, r);
                for (got, v0) in a.iter().zip([200.0, 100.0, 30.0]) {
                    let want = crate::math::round(v0 * factor);
                    assert!(
                        (*got as f64 - want).abs() <= 1.0,
                        "{x},{y}: {got} against {want}"
                    );
                }
            }
        }
    }

    #[test]
    fn vignette_positions_stay_in_the_table() {
        for (w, h) in [(1, 1), (1, 9000), (65_000, 3), (200_000, 200_000)] {
            let v = Vignette::new(1.0, w, h);
            let last = (v.columns[0] + v.rows[0]) >> VIGNETTE_POS_SHIFT;
            assert!(last as usize <= VIGNETTE_STEPS, "{w}x{h}: {last}");
        }
        let v = Vignette::new(-1.0, 4, 4);
        assert!(v.table.iter().all(|&f| f <= 2 << VIGNETTE_SHIFT));
    }

    #[test]
    fn fixed_clarity_is_within_one_level_of_f64() {
        for amount in [-1.0, -0.3, 0.3, 0.77, 1.0] {
            let c = Clarity::new(amount, 100, 100);
            for d in (-4080i32..=4080).step_by(7) {
                let (luma, blurred) = if d >= 0 {
                    (d as u16, 0)
                } else {
                    (0, (-d) as u16)
                };
                for v in [0u8, 1, 77, 128, 254, 255] {
                    let mut px = [v, v, v, 255];
                    c.apply(&mut px, luma, blurred);
                    let delta = d as f64 / 16.0 * amount;
                    let want = to_u8(clamp((v as f64 + delta) / 255.0, 0.0, 1.0));
                    assert!((px[0] as i32 - want as i32).abs() <= 1, "{amount} {d} {v}");
                    assert_eq!(px[3], 255);
                }
            }
        }
    }
}
