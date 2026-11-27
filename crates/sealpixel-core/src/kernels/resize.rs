//! Separable convolution resampler. Lanczos3 when shrinking, Catmull-Rom when
//! enlarging, per axis. Alpha is premultiplied for the convolution and
//! unpremultiplied afterwards.
//!
//! Written in plain `f64` (see `crate::math`) instead of a SIMD library so native and
//! wasm builds produce identical bytes. Performance work belongs to M6.

use crate::geometry::Size;
use crate::RgbaImage;

/// Resamples `img` to `out`, optionally reading only the source window
/// `crop = [x, y, width, height]` in source pixels.
pub fn resize(img: &RgbaImage, out: Size, crop: Option<[f64; 4]>) -> RgbaImage {
    resample(img, out, crop, RING_VALUES)
}

fn resample(img: &RgbaImage, out: Size, crop: Option<[f64; 4]>, ring_values: usize) -> RgbaImage {
    let (sw, sh) = (img.width() as usize, img.height() as usize);
    let window = crop.unwrap_or([0.0, 0.0, sw as f64, sh as f64]);
    if out.width as usize == sw && out.height as usize == sh && crop.is_none() {
        return img.clone();
    }

    let ow = out.width as usize;
    let oh = out.height as usize;
    let wx = weights(window[0], window[2], sw, ow);
    let wy = weights(window[1], window[3], sh, oh);

    // The horizontal pass runs one source row at a time and keeps only the
    // rows the vertical pass still reads, in a ring. A full premultiplied f64
    // copy of the image, or of the horizontal pass, would cost 32 bytes per
    // pixel: more than wasm32 can address at the sizes a server accepts, and an
    // upscale makes the second one larger still. Every value and every sum is
    // the same as in a two-pass resize over whole planes, in the same order.
    //
    // The ring holds `span` rows. A strong vertical shrink to a wide output
    // makes `span * ow` large, so the output is computed in column strips that
    // keep the ring under `ring_values`. Output columns are independent, so
    // the strips do not change a byte.
    let span = ring_span(&wy);
    let strip = (ring_values / (span * 4)).clamp(1, ow);
    let mut ring = vec![0.0f64; span * strip * 4];
    let mut src = vec![0.0f64; sw * 4];
    let mut data = vec![0u8; ow * oh * 4];
    for sx0 in (0..ow).step_by(strip) {
        let sx1 = (sx0 + strip).min(ow);
        let columns = &wx[sx0..sx1];
        // Source columns this strip reads.
        let first = columns.iter().flatten().map(|t| t.0).min().unwrap_or(0);
        let last_col = columns.iter().flatten().map(|t| t.0).max().unwrap_or(0);
        let row_len = (sx1 - sx0) * 4;
        let mut filtered = 0usize;
        for (oy, taps) in wy.iter().enumerate() {
            let last = taps.iter().map(|t| t.0).max();
            while last.is_some_and(|last| filtered <= last) {
                let y = filtered;
                // Premultiplied f64 row: [r, g, b, a] interleaved.
                let row = &img.data()[(y * sw + first) * 4..(y * sw + last_col + 1) * 4];
                let dst = &mut src[first * 4..(last_col + 1) * 4];
                for (d, px) in dst
                    .as_chunks_mut::<4>()
                    .0
                    .iter_mut()
                    .zip(row.as_chunks::<4>().0)
                {
                    let a = px[3] as f64;
                    *d = [
                        px[0] as f64 * a / 255.0,
                        px[1] as f64 * a / 255.0,
                        px[2] as f64 * a / 255.0,
                        a,
                    ];
                }
                let slot = (y % span) * row_len;
                for (k, taps) in columns.iter().enumerate() {
                    let mut acc = [0.0f64; 4];
                    for &(i, w) in taps {
                        let p = &src[i * 4..i * 4 + 4];
                        for c in 0..4 {
                            acc[c] += p[c] * w;
                        }
                    }
                    ring[slot + k * 4..slot + k * 4 + 4].copy_from_slice(&acc);
                }
                filtered += 1;
            }
            for k in 0..sx1 - sx0 {
                let mut acc = [0.0f64; 4];
                for &(i, w) in taps {
                    let at = (i % span) * row_len + k * 4;
                    let p = &ring[at..at + 4];
                    for c in 0..4 {
                        acc[c] += p[c] * w;
                    }
                }
                let o = (oy * ow + sx0 + k) * 4;
                data[o..o + 4].copy_from_slice(&unpremultiply(acc));
            }
        }
    }
    RgbaImage::from_vec(out.width, out.height, data).expect("dimensions validated by geometry")
}

/// Largest ring, in f64 values: 32 MiB.
const RING_VALUES: usize = 1 << 22;

/// Rows the ring must hold: when output row `d` is computed, every source row
/// up to the largest tap seen so far has been filtered, and the smallest tap of
/// row `d` must still be in the ring.
fn ring_span(wy: &[Taps]) -> usize {
    let mut newest = 0usize;
    let mut span = 1usize;
    for taps in wy {
        let (Some(lo), Some(hi)) = (
            taps.iter().map(|t| t.0).min(),
            taps.iter().map(|t| t.0).max(),
        ) else {
            continue;
        };
        newest = newest.max(hi);
        span = span.max(newest - lo + 1);
    }
    span
}

/// Downscales so the longer side is at most `max_side`. Never upscales.
pub fn working_copy_size(size: Size, max_side: u32) -> Size {
    let longest = size.width.max(size.height);
    if longest <= max_side || max_side == 0 {
        return size;
    }
    let k = max_side as f64 / longest as f64;
    Size::new(
        crate::geometry::round_px(size.width as f64 * k),
        crate::geometry::round_px(size.height as f64 * k),
    )
}

type Taps = Vec<(usize, f64)>;

/// Per-output-sample taps `(source index, weight)` along one axis. `origin`
/// and `extent` select the source window in source pixels.
fn weights(origin: f64, extent: f64, src_len: usize, dst_len: usize) -> Vec<Taps> {
    let scale = extent / dst_len as f64; // source px per output px
    let shrinking = scale > 1.0;
    let (radius, filter): (f64, fn(f64) -> f64) = if shrinking {
        (3.0, lanczos3)
    } else {
        (2.0, catmull_rom)
    };
    let support = radius * if shrinking { scale } else { 1.0 };
    let inv = if shrinking { 1.0 / scale } else { 1.0 };
    let max_i = src_len as f64 - 1.0;
    (0..dst_len)
        .map(|d| {
            let center = origin + (d as f64 + 0.5) * scale - 0.5;
            let lo = f64::ceil(center - support);
            let hi = f64::floor(center + support);
            let mut taps: Taps = Vec::new();
            let mut sum = 0.0;
            let mut i = lo;
            while i <= hi {
                let w = filter((i - center) * inv);
                if w != 0.0 {
                    let idx = clamp(i, 0.0, max_i) as usize;
                    taps.push((idx, w));
                    sum += w;
                }
                i += 1.0;
            }
            if sum != 0.0 {
                for t in &mut taps {
                    t.1 /= sum;
                }
            }
            taps
        })
        .collect()
}

fn sinc(x: f64) -> f64 {
    if x == 0.0 {
        1.0
    } else {
        let px = core::f64::consts::PI * x;
        libm::sin(px) / px
    }
}

fn lanczos3(x: f64) -> f64 {
    let ax = libm::fabs(x);
    if ax >= 3.0 {
        0.0
    } else {
        sinc(ax) * sinc(ax / 3.0)
    }
}

/// Cubic with B = 0, C = 0.5.
fn catmull_rom(x: f64) -> f64 {
    let ax = libm::fabs(x);
    if ax < 1.0 {
        ((1.5 * ax - 2.5) * ax) * ax + 1.0
    } else if ax < 2.0 {
        ((-0.5 * ax + 2.5) * ax - 4.0) * ax + 2.0
    } else {
        0.0
    }
}

fn unpremultiply(p: [f64; 4]) -> [u8; 4] {
    let a = clamp(p[3], 0.0, 255.0);
    if a <= 0.0 {
        return [0, 0, 0, 0];
    }
    let f = 255.0 / a;
    [
        crate::math::round(clamp(p[0] * f, 0.0, 255.0)) as u8,
        crate::math::round(clamp(p[1] * f, 0.0, 255.0)) as u8,
        crate::math::round(clamp(p[2] * f, 0.0, 255.0)) as u8,
        crate::math::round(a) as u8,
    ]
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

    fn solid(w: u32, h: u32, px: [u8; 4]) -> RgbaImage {
        RgbaImage::from_vec(w, h, px.repeat((w * h) as usize)).unwrap()
    }

    #[test]
    fn filters_are_normalised_and_symmetric() {
        assert_eq!(lanczos3(0.0), 1.0);
        assert_eq!(catmull_rom(0.0), 1.0);
        assert_eq!(lanczos3(1.5), lanczos3(-1.5));
        assert_eq!(catmull_rom(0.7), catmull_rom(-0.7));
        assert_eq!(lanczos3(3.0), 0.0);
        assert_eq!(catmull_rom(2.0), 0.0);
        for taps in weights(0.0, 100.0, 100, 37) {
            let sum: f64 = taps.iter().map(|t| t.1).sum();
            assert!((sum - 1.0).abs() < 1e-12);
        }
    }

    #[test]
    fn solid_colour_survives_any_scale() {
        let img = solid(50, 30, [10, 200, 90, 255]);
        for (w, h) in [(25, 15), (100, 60), (7, 41), (50, 30)] {
            let out = resize(&img, Size::new(w, h), None);
            assert_eq!((out.width(), out.height()), (w, h));
            assert!(
                out.data()
                    .as_chunks::<4>()
                    .0
                    .iter()
                    .all(|p| *p == [10, 200, 90, 255]),
                "{w}x{h}"
            );
        }
    }

    #[test]
    fn transparent_pixels_do_not_bleed_colour() {
        // Left half opaque red, right half transparent green. Downscale 2x.
        let mut data = Vec::new();
        for _ in 0..4 {
            for x in 0..8u32 {
                data.extend_from_slice(if x < 4 {
                    &[255, 0, 0, 255]
                } else {
                    &[0, 255, 0, 0]
                });
            }
        }
        let img = RgbaImage::from_vec(8, 4, data).unwrap();
        let out = resize(&img, Size::new(4, 2), None);
        let p = &out.data()[0..4];
        assert_eq!(p[3], 255);
        assert_eq!(p[1], 0, "no green bleeding from transparent neighbours");
    }

    #[test]
    fn cover_window_selects_centre() {
        // 8x4: left half red, right half blue. Window = centre 4x4 -> mix.
        let mut data = Vec::new();
        for _ in 0..4 {
            for x in 0..8u32 {
                data.extend_from_slice(if x < 4 {
                    &[255, 0, 0, 255]
                } else {
                    &[0, 0, 255, 255]
                });
            }
        }
        let img = RgbaImage::from_vec(8, 4, data).unwrap();
        let out = resize(&img, Size::new(2, 2), Some([2.0, 0.0, 4.0, 4.0]));
        assert!(
            out.data()[0] > 200 && out.data()[4 + 2] > 200,
            "{:?}",
            out.data()
        );
    }

    #[test]
    fn working_copy_size_only_shrinks() {
        assert_eq!(
            working_copy_size(Size::new(4000, 3000), 2048),
            Size::new(2048, 1536)
        );
        assert_eq!(
            working_copy_size(Size::new(1000, 500), 2048),
            Size::new(1000, 500)
        );
        assert_eq!(
            working_copy_size(Size::new(333, 1000), 100),
            Size::new(33, 100)
        );
    }

    /// The two-pass resize over whole planes that `resize` streams.
    fn two_pass(img: &RgbaImage, out: Size, crop: Option<[f64; 4]>) -> Vec<u8> {
        let (sw, sh) = (img.width() as usize, img.height() as usize);
        let window = crop.unwrap_or([0.0, 0.0, sw as f64, sh as f64]);
        let src: Vec<f64> = img
            .data()
            .as_chunks::<4>()
            .0
            .iter()
            .flat_map(|px| {
                let a = px[3] as f64;
                [
                    px[0] as f64 * a / 255.0,
                    px[1] as f64 * a / 255.0,
                    px[2] as f64 * a / 255.0,
                    a,
                ]
            })
            .collect();
        let (ow, oh) = (out.width as usize, out.height as usize);
        let wx = weights(window[0], window[2], sw, ow);
        let wy = weights(window[1], window[3], sh, oh);
        let mut tmp = vec![0.0f64; ow * sh * 4];
        for y in 0..sh {
            for (ox, taps) in wx.iter().enumerate() {
                for &(i, w) in taps {
                    for c in 0..4 {
                        tmp[(y * ow + ox) * 4 + c] += src[(y * sw + i) * 4 + c] * w;
                    }
                }
            }
        }
        let mut data = Vec::new();
        for taps in &wy {
            for x in 0..ow {
                let mut acc = [0.0f64; 4];
                for &(i, w) in taps {
                    for c in 0..4 {
                        acc[c] += tmp[(i * ow + x) * 4 + c] * w;
                    }
                }
                data.extend_from_slice(&unpremultiply(acc));
            }
        }
        data
    }

    #[test]
    fn streaming_matches_the_two_pass_resize_byte_for_byte() {
        let mut data = Vec::new();
        for i in 0..(97 * 61) as u32 {
            data.extend_from_slice(&[
                (i * 7) as u8,
                (i * 13 + i / 97) as u8,
                (i * 3) as u8,
                (i * 29 % 256) as u8,
            ]);
        }
        let img = RgbaImage::from_vec(97, 61, data).unwrap();
        let cases = [
            (Size::new(48, 30), None),
            (Size::new(1, 1), None),
            (Size::new(97, 1), None),
            (Size::new(3, 61), None),
            (Size::new(200, 130), None),
            (Size::new(97, 200), None),
            (Size::new(20, 20), Some([18.0, 0.0, 61.0, 61.0])),
            (Size::new(33, 12), Some([0.0, 4.5, 97.0, 36.0])),
        ];
        for (out, crop) in cases {
            let expected = two_pass(&img, out, crop);
            assert_eq!(
                resize(&img, out, crop).data(),
                &expected[..],
                "{out:?} {crop:?}"
            );
            // A ring too small for one full row forces column strips.
            for ring in [1, 64, 1000] {
                assert_eq!(
                    resample(&img, out, crop, ring).data(),
                    &expected[..],
                    "{out:?} {crop:?} ring {ring}"
                );
            }
        }
    }

    #[test]
    fn deterministic() {
        let mut data = Vec::new();
        for i in 0..(37 * 23) as u32 {
            data.extend_from_slice(&[
                (i * 7) as u8,
                (i * 13) as u8,
                (i * 3) as u8,
                200 + (i % 56) as u8,
            ]);
        }
        let img = RgbaImage::from_vec(37, 23, data).unwrap();
        let a = resize(&img, Size::new(19, 31), None);
        let b = resize(&img, Size::new(19, 31), None);
        assert_eq!(a, b);
    }
}
