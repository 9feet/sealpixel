//! Redact stage: pixelate, blur or mosaic inside regions.
//!
//! Pixelate cells snap to the logical pixel grid so a working copy render shows the
//! same blocks as the full-resolution render. Blur is the shared integer box
//! blur, applied to the region's bounding box and masked in. Region coverage
//! comes from tiny-skia (anti-aliased) and blends the effect at the edges.
//!
//! Pixelate and blur compute the result from the pixels under the region, so
//! the result carries information about them. Mosaic does not: its cells take
//! their colour from a ring of pixels around the region's bounding box and a
//! variation derived from the cell's grid position, and it covers every pixel
//! the region touches in full, with no blended edge.

use crate::geometry::StageGeometry;
use crate::kernels::blur::box_blur3;
use crate::kernels::feather;
use crate::plan::{RedactMode, RedactStage, Redaction};
use crate::raster::coverage_window;
use crate::RgbaImage;

pub fn apply(stage: &RedactStage, g: &StageGeometry, img: RgbaImage) -> RgbaImage {
    if stage.regions.is_empty() {
        return img;
    }
    let (w, h) = (img.width(), img.height());
    let scale = g.actual_in.width as f64 / g.logical_in.width as f64;
    let mut data = img.into_vec();
    // Coverage over a window around the region, never over the whole image,
    // so a region costs its own size.
    let coverage_of = |red: &Redaction| {
        let area = red.region.area();
        area.path(w, h)
            .and_then(|path| coverage_window(&path, area.axis_aligned(), w, h))
    };
    let is_mosaic = |red: &&Redaction| red.mode == RedactMode::Mosaic;
    // Every pixel any region of this stage touches. Mosaic never samples these,
    // so one region's colours cannot carry another region's content. Built one
    // mask at a time, so memory stays at one mask plus this array, and only when
    // the stage has a mosaic region.
    let hidden: Option<Vec<bool>> = stage.regions.iter().any(|r| is_mosaic(&r)).then(|| {
        let mut hidden = vec![false; (w * h) as usize];
        for (window, coverage) in stage.regions.iter().filter_map(coverage_of) {
            let ww = window[2] - window[0];
            for (row, cov) in coverage.chunks_exact(ww).enumerate() {
                let start = (window[1] + row) * w as usize + window[0];
                for (h, &m) in hidden[start..start + ww].iter_mut().zip(cov) {
                    *h |= m > 0;
                }
            }
        }
        hidden
    });
    // Mosaic regions run first. A pixelate cell or the blur kernel reads beyond
    // its own region, so a pixelate or blur region that ran before a mosaic
    // region would carry the pixels under it into visible pixels. Once the
    // mosaic regions ran, nothing under them is left to carry. Pixelate and blur
    // keep their order, so a stage without mosaic renders as before.
    let order = stage
        .regions
        .iter()
        .filter(is_mosaic)
        .chain(stage.regions.iter().filter(|r| !is_mosaic(r)));
    for red in order {
        let Some((window, coverage)) = coverage_of(red) else {
            continue;
        };
        // A partly covered edge pixel blended with the effect keeps part of the
        // original. Mosaic covers such pixels in full instead. A soft edge
        // covers every touched pixel in full, in every mode, and fades out
        // only outside the region.
        let feather = red.feather * scale;
        let (window, mask) = if feather > 0.0 {
            feather::mask(window, &coverage, feather, w as usize, h as usize)
        } else {
            let mask = match red.mode {
                RedactMode::Mosaic => coverage
                    .into_iter()
                    .map(|m| if m > 0 { 255 } else { 0 })
                    .collect(),
                _ => coverage,
            };
            (window, mask)
        };
        let (ww, wh) = (window[2] - window[0], window[3] - window[1]);
        let Some(local) = mask_bbox(&mask, ww, wh) else {
            continue;
        };
        let bbox = [
            window[0] + local[0],
            window[1] + local[1],
            window[0] + local[2],
            window[1] + local[3],
        ];
        let effect = match red.mode {
            RedactMode::Pixelate => {
                pixelate(&data, w as usize, h as usize, bbox, red.amount, scale)
            }
            RedactMode::Blur => blur(&data, w as usize, h as usize, bbox, red.amount, scale),
            RedactMode::Mosaic => {
                let hidden = hidden
                    .as_deref()
                    .expect("computed when a mosaic region exists");
                mosaic(
                    &data, hidden, w as usize, h as usize, bbox, red.amount, scale,
                )
            }
        };
        blend_masked(&mut data, &effect, &mask, w as usize, bbox, window);
    }
    RgbaImage::from_vec(w, h, data).expect("dimensions unchanged")
}

/// Inclusive-exclusive pixel bounds `[x0, y0, x1, y1]` of the non-zero mask.
fn mask_bbox(mask: &[u8], w: usize, h: usize) -> Option<[usize; 4]> {
    let (mut x0, mut y0, mut x1, mut y1) = (w, h, 0usize, 0usize);
    for y in 0..h {
        let row = &mask[y * w..(y + 1) * w];
        if let Some(first) = row.iter().position(|&m| m != 0) {
            let last = row.iter().rposition(|&m| m != 0).unwrap_or(first);
            x0 = x0.min(first);
            x1 = x1.max(last + 1);
            y0 = y0.min(y);
            y1 = y + 1;
        }
    }
    (x1 > x0 && y1 > y0).then_some([x0, y0, x1, y1])
}

/// Smallest pixelate cell, in buffer pixels. The mean of a one-pixel cell is
/// that pixel, so a smaller cell would leave the region as it was.
const MIN_PIXELATE_CELL: f64 = 2.0;

/// The pixels of `data` inside `bbox`, row by row: the starting point of every
/// effect, which then replaces what it covers.
fn copy_box(data: &[u8], w: usize, [x0, y0, x1, y1]: [usize; 4]) -> Vec<u8> {
    let mut out = Vec::with_capacity((x1 - x0) * (y1 - y0) * 4);
    for y in y0..y1 {
        out.extend_from_slice(&data[(y * w + x0) * 4..(y * w + x1) * 4]);
    }
    out
}

/// Byte offset of image pixel `(x, y)` in a buffer that holds only `bbox`.
#[inline]
fn in_box(x: usize, y: usize, [x0, y0, x1, _]: [usize; 4]) -> usize {
    ((y - y0) * (x1 - x0) + (x - x0)) * 4
}

/// Returns the pixels inside `bbox` (see [`copy_box`]) replaced by the mean of
/// their grid cell. Cells are `amount` logical pixels wide, anchored at the
/// image origin, so they are identical on working copy and original. A cell is never
/// smaller than `MIN_PIXELATE_CELL` buffer pixels: below that, working copy and
/// original show different blocks, and neither shows the region's pixels.
fn pixelate(
    data: &[u8],
    w: usize,
    _h: usize,
    bbox: [usize; 4],
    amount: f64,
    scale: f64,
) -> Vec<u8> {
    let cell = (amount * scale).max(MIN_PIXELATE_CELL);
    let mut out = copy_box(data, w, bbox);
    let [x0, y0, x1, y1] = bbox;
    // Cell indices covering the bbox.
    let cx0 = libm::floor(x0 as f64 / cell) as usize;
    let cy0 = libm::floor(y0 as f64 / cell) as usize;
    let cx1 = libm::ceil(x1 as f64 / cell) as usize;
    let cy1 = libm::ceil(y1 as f64 / cell) as usize;
    let height = data.len() / (w * 4);
    for cy in cy0..cy1 {
        let py0 = libm::round(cy as f64 * cell) as usize;
        let py1 = (libm::round((cy + 1) as f64 * cell) as usize).min(height);
        if py0 >= py1 {
            continue;
        }
        for cx in cx0..cx1 {
            let px0 = libm::round(cx as f64 * cell) as usize;
            let px1 = (libm::round((cx + 1) as f64 * cell) as usize).min(w);
            if px0 >= px1 {
                continue;
            }
            // The image edge can clip a cell to a single pixel in the corner.
            // It then takes its mean from the two by two pixels that end there.
            let (sx0, sy0) = if (px1 - px0) * (py1 - py0) < 2 {
                (px1.saturating_sub(2), py1.saturating_sub(2))
            } else {
                (px0, py0)
            };
            // Premultiplied mean so transparent pixels do not tint the block.
            let mut acc = [0u64; 4];
            let mut n = 0u64;
            for y in sy0..py1 {
                for x in sx0..px1 {
                    let i = (y * w + x) * 4;
                    let a = data[i + 3] as u64;
                    acc[0] += data[i] as u64 * a;
                    acc[1] += data[i + 1] as u64 * a;
                    acc[2] += data[i + 2] as u64 * a;
                    acc[3] += a;
                    n += 1;
                }
            }
            let mean = premultiplied_mean(acc, n);
            for y in py0.max(y0)..py1.min(y1) {
                for x in px0.max(x0)..px1.min(x1) {
                    let i = in_box(x, y, bbox);
                    out[i..i + 4].copy_from_slice(&mean);
                }
            }
        }
    }
    out
}

/// Largest brightness offset a mosaic cell gets from its grid position.
const MOSAIC_VARIATION: i32 = 14;
/// Colour of a mosaic whose surroundings lie entirely outside the image.
const MOSAIC_FALLBACK: [u8; 4] = [128, 128, 128, 255];

/// Returns the pixels inside `bbox` (see [`copy_box`]) replaced by mosaic
/// cells. Nothing inside `bbox` is read: each cell's colour interpolates the
/// mean colours of four strips just outside `bbox` (above, below, left and
/// right), then shifts its brightness by a value hashed from the cell's grid
/// position. Cells use the same logical grid as pixelate, so working copy and original
/// show the same blocks.
fn mosaic(
    data: &[u8],
    hidden: &[bool],
    w: usize,
    h: usize,
    bbox: [usize; 4],
    amount: f64,
    scale: f64,
) -> Vec<u8> {
    let cell = (amount * scale).max(1.0);
    let ring = (libm::ceil(cell) as usize).max(2);
    let [x0, y0, x1, y1] = bbox;
    let (rx0, rx1) = (x0.saturating_sub(ring), (x1 + ring).min(w));
    let strip = |sx0, sx1, sy0, sy1| strip_mean(data, hidden, w, [sx0, sy0, sx1, sy1]);
    let top = strip(rx0, rx1, y0.saturating_sub(ring), y0);
    let bottom = strip(rx0, rx1, y1, (y1 + ring).min(h));
    let left = strip(x0.saturating_sub(ring), x0, y0, y1);
    let right = strip(x1, (x1 + ring).min(w), y0, y1);

    let mut out = copy_box(data, w, bbox);
    let cx0 = libm::floor(x0 as f64 / cell) as usize;
    let cy0 = libm::floor(y0 as f64 / cell) as usize;
    let cx1 = libm::ceil(x1 as f64 / cell) as usize;
    let cy1 = libm::ceil(y1 as f64 / cell) as usize;
    for cy in cy0..cy1 {
        let py0 = (libm::round(cy as f64 * cell) as usize).max(y0);
        let py1 = (libm::round((cy + 1) as f64 * cell) as usize).min(y1);
        if py0 >= py1 {
            continue;
        }
        for cx in cx0..cx1 {
            let px0 = (libm::round(cx as f64 * cell) as usize).max(x0);
            let px1 = (libm::round((cx + 1) as f64 * cell) as usize).min(x1);
            if px0 >= px1 {
                continue;
            }
            // Position of the cell's centre inside the bbox, 0..=1024 on each axis.
            let tx = fraction(px0 + px1, 2 * x0, 2 * x1);
            let ty = fraction(py0 + py1, 2 * y0, 2 * y1);
            let vertical = pair(top, bottom, ty);
            let horizontal = pair(left, right, tx);
            let base = match (vertical, horizontal) {
                (Some(v), Some(hz)) => lerp(v, hz, 512),
                (Some(c), None) | (None, Some(c)) => c,
                (None, None) => MOSAIC_FALLBACK,
            };
            let colour = vary(base, cx as u64, cy as u64);
            for y in py0..py1 {
                for x in px0..px1 {
                    let i = in_box(x, y, bbox);
                    out[i..i + 4].copy_from_slice(&colour);
                }
            }
        }
    }
    out
}

/// Mean colour of the pixels in `[x0, x1) x [y0, y1)` that no region touches,
/// or `None` when there is no such pixel.
fn strip_mean(
    data: &[u8],
    hidden: &[bool],
    w: usize,
    [x0, y0, x1, y1]: [usize; 4],
) -> Option<[u8; 4]> {
    let mut acc = [0u64; 4];
    let mut n = 0u64;
    for y in y0..y1 {
        for x in x0..x1 {
            if hidden[y * w + x] {
                continue;
            }
            let i = (y * w + x) * 4;
            let a = data[i + 3] as u64;
            acc[0] += data[i] as u64 * a;
            acc[1] += data[i + 1] as u64 * a;
            acc[2] += data[i + 2] as u64 * a;
            acc[3] += a;
            n += 1;
        }
    }
    (n > 0).then(|| premultiplied_mean(acc, n))
}

/// `(v - lo) / (hi - lo)` scaled to 0..=1024.
fn fraction(v: usize, lo: usize, hi: usize) -> u32 {
    if hi <= lo {
        return 512;
    }
    ((v.clamp(lo, hi) - lo) as u64 * 1024 / (hi - lo) as u64) as u32
}

/// Interpolates between two opposite strips, or takes the one that exists.
fn pair(a: Option<[u8; 4]>, b: Option<[u8; 4]>, t: u32) -> Option<[u8; 4]> {
    match (a, b) {
        (Some(a), Some(b)) => Some(lerp(a, b, t)),
        (Some(c), None) | (None, Some(c)) => Some(c),
        (None, None) => None,
    }
}

/// `a + (b - a) * t / 1024` per channel, rounded.
fn lerp(a: [u8; 4], b: [u8; 4], t: u32) -> [u8; 4] {
    let mut out = [0u8; 4];
    for c in 0..4 {
        let (a, b) = (a[c] as u32, b[c] as u32);
        out[c] = ((a * (1024 - t) + b * t + 512) / 1024) as u8;
    }
    out
}

/// Shifts the colour's brightness by an offset in
/// `-MOSAIC_VARIATION..=MOSAIC_VARIATION` hashed from the cell's grid position.
fn vary(colour: [u8; 4], cx: u64, cy: u64) -> [u8; 4] {
    if colour[3] == 0 {
        return colour;
    }
    let span = (2 * MOSAIC_VARIATION + 1) as u64;
    let offset = (splitmix64((cx << 32) ^ cy) % span) as i32 - MOSAIC_VARIATION;
    let shift = |v: u8| (v as i32 + offset).clamp(0, 255) as u8;
    [
        shift(colour[0]),
        shift(colour[1]),
        shift(colour[2]),
        colour[3],
    ]
}

/// SplitMix64 finaliser: a fixed, portable mix of a 64-bit value.
fn splitmix64(mut z: u64) -> u64 {
    z = z.wrapping_add(0x9e37_79b9_7f4a_7c15);
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    z ^ (z >> 31)
}

/// Mean colour of a cell from premultiplied sums; transparent cells stay transparent.
fn premultiplied_mean(acc: [u64; 4], n: u64) -> [u8; 4] {
    let Some(alpha_sum) = acc[3].checked_div(1).filter(|&a| a > 0) else {
        return [0, 0, 0, 0];
    };
    let half = alpha_sum / 2;
    [
        ((acc[0] + half) / alpha_sum) as u8,
        ((acc[1] + half) / alpha_sum) as u8,
        ((acc[2] + half) / alpha_sum) as u8,
        ((alpha_sum + n / 2) / n) as u8,
    ]
}

/// Box-blurs the bbox (padded by the radius) and returns the blurred pixels
/// inside the bbox (see [`copy_box`]).
fn blur(data: &[u8], w: usize, h: usize, bbox: [usize; 4], amount: f64, scale: f64) -> Vec<u8> {
    let radius = (libm::round(amount * scale / 2.0) as usize).max(1);
    let [x0, y0, x1, y1] = bbox;
    let px0 = x0.saturating_sub(radius * 3);
    let py0 = y0.saturating_sub(radius * 3);
    let px1 = (x1 + radius * 3).min(w);
    let py1 = (y1 + radius * 3).min(h);
    let pw = px1 - px0;
    let ph = py1 - py0;
    // Four premultiplied planes as u16 (0..=255*255 fits in u16? no: use 8-bit premultiplied).
    let mut planes: [Vec<u16>; 4] = [
        vec![0; pw * ph],
        vec![0; pw * ph],
        vec![0; pw * ph],
        vec![0; pw * ph],
    ];
    for y in 0..ph {
        for x in 0..pw {
            let i = ((y + py0) * w + (x + px0)) * 4;
            let a = data[i + 3] as u32;
            let j = y * pw + x;
            planes[0][j] = ((data[i] as u32 * a + 127) / 255) as u16;
            planes[1][j] = ((data[i + 1] as u32 * a + 127) / 255) as u16;
            planes[2][j] = ((data[i + 2] as u32 * a + 127) / 255) as u16;
            planes[3][j] = a as u16;
        }
    }
    for plane in &mut planes {
        box_blur3(plane, pw, ph, radius);
    }
    let mut out = copy_box(data, w, bbox);
    for y in y0..y1 {
        for x in x0..x1 {
            let j = (y - py0) * pw + (x - px0);
            let a = planes[3][j] as u32;
            let i = in_box(x, y, bbox);
            if a == 0 {
                out[i..i + 4].copy_from_slice(&[0, 0, 0, 0]);
                continue;
            }
            let u = |v: u16| ((v as u32 * 255 + a / 2) / a).min(255) as u8;
            out[i] = u(planes[0][j]);
            out[i + 1] = u(planes[1][j]);
            out[i + 2] = u(planes[2][j]);
            out[i + 3] = a as u8;
        }
    }
    out
}

/// `data = lerp(data, effect, mask/255)` inside `bbox`, integer math. `effect`
/// holds only `bbox`, `mask` only `window`.
fn blend_masked(
    data: &mut [u8],
    effect: &[u8],
    mask: &[u8],
    w: usize,
    bbox: [usize; 4],
    window: [usize; 4],
) {
    let [x0, y0, x1, y1] = bbox;
    let ww = window[2] - window[0];
    for y in y0..y1 {
        for x in x0..x1 {
            let m = mask[(y - window[1]) * ww + (x - window[0])] as u32;
            if m == 0 {
                continue;
            }
            let i = (y * w + x) * 4;
            let k = in_box(x, y, bbox);
            if m == 255 {
                data[i..i + 4].copy_from_slice(&effect[k..k + 4]);
                continue;
            }
            for c in 0..4 {
                let d = data[i + c] as u32;
                let e = effect[k + c] as u32;
                data[i + c] = ((d * (255 - m) + e * m + 127) / 255) as u8;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geometry::{resolve, Size};
    use crate::plan::{Rect, Region, RenderPlan, Stage};
    use crate::raster::coverage_mask;

    fn noise(w: u32, h: u32) -> RgbaImage {
        let mut data = Vec::new();
        for i in 0..(w * h) {
            data.extend_from_slice(&[(i * 37) as u8, (i * 91) as u8, (i * 13) as u8, 255]);
        }
        RgbaImage::from_vec(w, h, data).unwrap()
    }

    fn run(stage: RedactStage, img: RgbaImage) -> RgbaImage {
        let mut plan = RenderPlan::identity(img.width(), img.height());
        plan.stages.push(Stage::Redact(stage.clone()));
        let g = resolve(&plan, Size::new(img.width(), img.height())).unwrap();
        apply(&stage, &g.stages[0], img)
    }

    #[test]
    fn empty_stage_is_identity() {
        let img = noise(10, 10);
        assert_eq!(run(RedactStage { regions: vec![] }, img.clone()), img);
    }

    /// Noise with no linear structure: `noise` is linear in the pixel index,
    /// so the centre of an odd cell can equal the cell's mean by construction.
    fn hashed_noise(w: u32, h: u32) -> RgbaImage {
        let data = (0..(w * h) as u64)
            .flat_map(|i| {
                let [r, g, b, ..] = splitmix64(i).to_le_bytes();
                [r, g, b, 255]
            })
            .collect();
        RgbaImage::from_vec(w, h, data).unwrap()
    }

    /// Renders `stage` on a source of `logical` size whose buffer is `img`, as a
    /// working copy render does when the two differ.
    fn run_scaled(stage: RedactStage, logical: (u32, u32), img: RgbaImage) -> RgbaImage {
        let mut plan = RenderPlan::identity(logical.0, logical.1);
        plan.stages.push(Stage::Redact(stage.clone()));
        let g = resolve(&plan, Size::new(img.width(), img.height())).unwrap();
        apply(&stage, &g.stages[0], img)
    }

    fn whole_image() -> Region {
        Region::Rect {
            rect: Rect {
                x: 0.0,
                y: 0.0,
                width: 1.0,
                height: 1.0,
            },
            rotation: 0.0,
        }
    }

    /// The index of the first pixel the redaction left as it was, if any.
    fn first_unchanged(out: &RgbaImage, img: &RgbaImage) -> Option<usize> {
        out.data()
            .chunks(4)
            .zip(img.data().chunks(4))
            .position(|(o, s)| o == s)
    }

    #[test]
    fn pixelate_never_keeps_an_original_pixel_whatever_the_amount() {
        // Odd sizes, so the last column and row of cells are clipped by the
        // image edge, down to a single pixel in the corner.
        let img = hashed_noise(63, 61);
        for amount in [0.5, 1.0, 1.4, 2.0, 2.5, 3.0] {
            let out = run(
                one(whole_image(), RedactMode::Pixelate, amount),
                img.clone(),
            );
            assert_eq!(
                first_unchanged(&out, &img),
                None,
                "amount {amount} kept an original pixel"
            );
        }
    }

    #[test]
    fn pixelate_on_a_working_copy_never_keeps_an_original_pixel() {
        // A quarter-size buffer: an amount of 2 logical px is half a buffer pixel.
        let img = hashed_noise(63, 61);
        for amount in [0.5, 1.0, 1.4, 2.0, 4.0, 6.0] {
            let out = run_scaled(
                one(whole_image(), RedactMode::Pixelate, amount),
                (252, 244),
                img.clone(),
            );
            assert_eq!(
                first_unchanged(&out, &img),
                None,
                "amount {amount} kept an original pixel on the working copy"
            );
        }
    }

    #[test]
    fn pixelate_makes_cells_uniform_and_leaves_outside_untouched() {
        let img = noise(16, 16);
        let out = run(
            RedactStage {
                regions: vec![Redaction {
                    region: Region::Rect {
                        rect: Rect {
                            x: 0.0,
                            y: 0.0,
                            width: 0.5,
                            height: 0.5,
                        },
                        rotation: 0.0,
                    },
                    mode: RedactMode::Pixelate,
                    amount: 4.0,
                    feather: 0.0,
                }],
            },
            img.clone(),
        );
        let px = |x: u32, y: u32| {
            &out.data()[((y * 16 + x) * 4) as usize..((y * 16 + x) * 4 + 4) as usize]
        };
        assert_eq!(px(0, 0), px(3, 3));
        assert_ne!(px(0, 0), px(4, 0));
        assert_eq!(
            &out.data()[(15 * 16 + 15) * 4..],
            &img.data()[(15 * 16 + 15) * 4..]
        );
    }

    #[test]
    fn blur_smooths_inside_the_region() {
        let img = noise(24, 24);
        let out = run(
            RedactStage {
                regions: vec![Redaction {
                    region: Region::Path {
                        points: vec![[0.1, 0.1], [0.9, 0.1], [0.5, 0.9]],
                    },
                    mode: RedactMode::Blur,
                    amount: 8.0,
                    feather: 0.0,
                }],
            },
            img.clone(),
        );
        let var = |im: &RgbaImage| {
            let mut sum = 0i64;
            for y in 8..12 {
                for x in 10..14 {
                    let i = (y * 24 + x) * 4;
                    let j = i + 4;
                    sum += (im.data()[i] as i64 - im.data()[j] as i64).abs();
                }
            }
            sum
        };
        assert!(var(&out) < var(&img));
        assert_eq!(&out.data()[0..4], &img.data()[0..4], "outside untouched");
    }

    /// Every pixel the region touches, as the kernel sees it.
    fn touched(region: &Region, w: u32, h: u32) -> Vec<bool> {
        coverage_mask(&region.area().path(w, h).unwrap(), w, h)
            .into_iter()
            .map(|m| m > 0)
            .collect()
    }

    /// `img` with every pixel the region touches replaced by different content.
    fn replace_hidden(img: &RgbaImage, region: &Region, salt: u8) -> RgbaImage {
        let hidden = touched(region, img.width(), img.height());
        let mut data = img.data().to_vec();
        for (i, &inside) in hidden.iter().enumerate() {
            if inside {
                let v = (i as u8).wrapping_mul(53).wrapping_add(salt);
                data[i * 4..i * 4 + 4].copy_from_slice(&[v, v ^ 0x5a, 255 - v, 255]);
            }
        }
        RgbaImage::from_vec(img.width(), img.height(), data).unwrap()
    }

    fn one(region: Region, mode: RedactMode, amount: f64) -> RedactStage {
        RedactStage {
            regions: vec![Redaction {
                region,
                mode,
                amount,
                feather: 0.0,
            }],
        }
    }

    fn fractional_rect() -> Region {
        Region::Rect {
            rect: Rect {
                x: 0.213,
                y: 0.187,
                width: 0.431,
                height: 0.379,
            },
            rotation: 0.0,
        }
    }

    fn turned_rect() -> Region {
        Region::Rect {
            rect: Rect {
                x: 0.213,
                y: 0.187,
                width: 0.431,
                height: 0.379,
            },
            rotation: 0.6,
        }
    }

    fn turned_ellipse() -> Region {
        Region::Ellipse {
            rect: Rect {
                x: 0.18,
                y: 0.22,
                width: 0.55,
                height: 0.35,
            },
            rotation: -0.4,
        }
    }

    fn triangle() -> Region {
        Region::Path {
            points: vec![[0.15, 0.2], [0.85, 0.3], [0.4, 0.8]],
        }
    }

    #[test]
    fn mosaic_output_does_not_depend_on_the_hidden_pixels() {
        let img = noise(48, 40);
        for region in [
            fractional_rect(),
            triangle(),
            turned_rect(),
            turned_ellipse(),
        ] {
            for amount in [0.5, 1.0, 3.0, 7.5, 16.0] {
                let stage = one(region.clone(), RedactMode::Mosaic, amount);
                let a = run(stage.clone(), img.clone());
                for salt in [0u8, 91, 200] {
                    let b = run(stage.clone(), replace_hidden(&img, &region, salt));
                    assert_eq!(a, b, "{region:?} amount {amount} salt {salt}");
                }
            }
        }
    }

    #[test]
    fn pixelate_and_blur_do_depend_on_the_hidden_pixels() {
        // The property mosaic adds: the cosmetic modes do not have it.
        let img = noise(48, 40);
        for mode in [RedactMode::Pixelate, RedactMode::Blur] {
            let stage = one(fractional_rect(), mode, 8.0);
            let a = run(stage.clone(), img.clone());
            let b = run(stage, replace_hidden(&img, &fractional_rect(), 17));
            assert_ne!(a, b, "{mode:?}");
        }
    }

    #[test]
    fn mosaic_covers_every_touched_pixel_and_nothing_else() {
        let img = noise(48, 40);
        for region in [fractional_rect(), turned_rect(), turned_ellipse()] {
            let out = run(one(region.clone(), RedactMode::Mosaic, 6.0), img.clone());
            let hidden = touched(&region, 48, 40);
            for (i, &inside) in hidden.iter().enumerate() {
                let (o, s) = (&out.data()[i * 4..i * 4 + 4], &img.data()[i * 4..i * 4 + 4]);
                if !inside {
                    assert_eq!(o, s, "{region:?}: pixel {i} outside the region changed");
                }
            }
        }
    }

    #[test]
    fn an_ellipse_leaves_the_corners_of_its_rect_untouched() {
        let img = noise(40, 40);
        let rect = Rect {
            x: 0.25,
            y: 0.25,
            width: 0.5,
            height: 0.5,
        };
        for mode in [RedactMode::Pixelate, RedactMode::Blur, RedactMode::Mosaic] {
            let ellipse = Region::Ellipse {
                rect,
                rotation: 0.0,
            };
            let out = run(one(ellipse, mode, 4.0), img.clone());
            let px = |im: &RgbaImage, x: usize, y: usize| {
                im.data()[(y * 40 + x) * 4..(y * 40 + x) * 4 + 4].to_vec()
            };
            // The rect spans 10..30. Its corner pixel lies outside the ellipse.
            assert_eq!(px(&out, 10, 10), px(&img, 10, 10), "{mode:?}");
            assert_ne!(px(&out, 20, 20), px(&img, 20, 20), "{mode:?}");
        }
    }

    #[test]
    fn a_turned_rect_covers_what_its_path_covers() {
        // A turned rect and the four-point path of its corners cover the same
        // pixels, up to the anti-aliasing of the edges.
        let img = noise(60, 40);
        let rect = Rect {
            x: 0.3,
            y: 0.3,
            width: 0.4,
            height: 0.3,
        };
        let turned = Region::Rect {
            rect,
            rotation: 0.5,
        };
        let corners: Vec<[f64; 2]> = turned
            .area()
            .polygon(60.0, 40.0)
            .iter()
            .map(|&(x, y)| [x / 60.0, y / 40.0])
            .collect();
        let path = Region::Path { points: corners };
        let a = touched(&turned, 60, 40);
        let b = touched(&path, 60, 40);
        let differ = a.iter().zip(&b).filter(|(x, y)| x != y).count();
        assert!(differ <= 12, "{differ} pixels differ");
        let mosaic_a = run(one(turned, RedactMode::Mosaic, 4.0), img.clone());
        assert_ne!(mosaic_a, img);
    }

    #[test]
    fn mosaic_cells_are_uniform_and_vary_between_cells() {
        let img = noise(64, 64);
        let rect = Region::Rect {
            rect: Rect {
                x: 0.25,
                y: 0.25,
                width: 0.5,
                height: 0.5,
            },
            rotation: 0.0,
        };
        let out = run(one(rect, RedactMode::Mosaic, 8.0), img);
        let px = |x: usize, y: usize| out.data()[(y * 64 + x) * 4..(y * 64 + x) * 4 + 4].to_vec();
        // Cells are 8 px on the origin grid: 16..24 is one cell.
        assert_eq!(px(16, 16), px(23, 23));
        let cells: std::collections::HashSet<Vec<u8>> = (0..4)
            .flat_map(|cy| (0..4).map(move |cx| (cx, cy)))
            .map(|(cx, cy)| px(16 + cx * 8, 16 + cy * 8))
            .collect();
        assert!(cells.len() > 4, "cells look alike: {cells:?}");
    }

    #[test]
    fn mosaic_over_the_whole_image_uses_the_fallback_colour() {
        let img = noise(12, 10);
        let all = Region::Rect {
            rect: Rect {
                x: 0.0,
                y: 0.0,
                width: 1.0,
                height: 1.0,
            },
            rotation: 0.0,
        };
        let a = run(one(all.clone(), RedactMode::Mosaic, 4.0), img.clone());
        let b = run(
            one(all.clone(), RedactMode::Mosaic, 4.0),
            replace_hidden(&img, &all, 3),
        );
        assert_eq!(a, b);
        let grey = a
            .data()
            .chunks(4)
            .all(|p| p[3] == 255 && p[0] == p[1] && p[1] == p[2]);
        assert!(grey, "fallback cells are grey");
    }

    #[test]
    fn mosaic_does_not_sample_another_region_in_either_order() {
        let img = noise(48, 40);
        let a = Region::Rect {
            rect: Rect {
                x: 0.1,
                y: 0.2,
                width: 0.3,
                height: 0.5,
            },
            rotation: 0.0,
        };
        // Starts two pixels right of `a`, so each lies in the other's ring.
        let b = Region::Rect {
            rect: Rect {
                x: 0.1 + 0.3 + 2.0 / 48.0,
                y: 0.25,
                width: 0.3,
                height: 0.4,
            },
            rotation: 0.0,
        };
        for (first, second, mode) in [
            (&a, &b, RedactMode::Pixelate),
            (&b, &a, RedactMode::Pixelate),
            (&a, &b, RedactMode::Mosaic),
            (&b, &a, RedactMode::Mosaic),
        ] {
            let stage = RedactStage {
                regions: vec![
                    Redaction {
                        region: first.clone(),
                        mode,
                        amount: 4.0,
                        feather: 0.0,
                    },
                    Redaction {
                        region: second.clone(),
                        mode: RedactMode::Mosaic,
                        amount: 4.0,
                        feather: 0.0,
                    },
                ],
            };
            let hidden_a = replace_hidden(&img, &a, 77);
            let changed = replace_hidden(&hidden_a, &b, 5);
            let before = run(stage.clone(), img.clone());
            let after = run(stage, changed);
            if mode == RedactMode::Mosaic {
                assert_eq!(before, after, "mosaic after mosaic");
            } else {
                assert_ne!(before, after, "the pixelate region shows its own content");
            }
        }
    }

    #[test]
    fn pixelate_or_blur_listed_first_cannot_carry_what_a_mosaic_covers() {
        let img = noise(48, 40);
        let plate = Region::Rect {
            rect: Rect {
                x: 0.4,
                y: 0.3,
                width: 0.3,
                height: 0.3,
            },
            rotation: 0.0,
        };
        let neighbours = [
            // Two pixels left of the plate: its cells reach into it.
            Region::Rect {
                rect: Rect {
                    x: 0.05,
                    y: 0.25,
                    width: 0.4 - 0.05 - 2.0 / 48.0,
                    height: 0.4,
                },
                rotation: 0.0,
            },
            // Overlapping the plate.
            Region::Rect {
                rect: Rect {
                    x: 0.3,
                    y: 0.2,
                    width: 0.25,
                    height: 0.3,
                },
                rotation: 0.0,
            },
        ];
        for neighbour in &neighbours {
            for mode in [RedactMode::Pixelate, RedactMode::Blur] {
                let stage = RedactStage {
                    regions: vec![
                        Redaction {
                            region: neighbour.clone(),
                            mode,
                            amount: 8.0,
                            feather: 0.0,
                        },
                        Redaction {
                            region: plate.clone(),
                            mode: RedactMode::Mosaic,
                            amount: 4.0,
                            feather: 0.0,
                        },
                    ],
                };
                let a = run(stage.clone(), img.clone());
                let b = run(stage, replace_hidden(&img, &plate, 131));
                assert_eq!(a, b, "{mode:?} beside {neighbour:?}");
            }
        }
    }

    fn feathered(region: Region, mode: RedactMode, amount: f64, feather: f64) -> RedactStage {
        RedactStage {
            regions: vec![Redaction {
                region,
                mode,
                amount,
                feather,
            }],
        }
    }

    #[test]
    fn a_feathered_mosaic_does_not_depend_on_the_hidden_pixels() {
        let img = noise(64, 48);
        for region in [
            fractional_rect(),
            triangle(),
            turned_rect(),
            turned_ellipse(),
        ] {
            for (amount, feather) in [(3.0, 2.0), (6.0, 7.5), (8.0, 30.0)] {
                let stage = feathered(region.clone(), RedactMode::Mosaic, amount, feather);
                let a = run(stage.clone(), img.clone());
                assert_ne!(
                    a,
                    run(one(region.clone(), RedactMode::Mosaic, amount), img.clone())
                );
                for salt in [0u8, 91, 200] {
                    let b = run(stage.clone(), replace_hidden(&img, &region, salt));
                    assert_eq!(
                        a, b,
                        "{region:?} amount {amount} feather {feather} salt {salt}"
                    );
                }
            }
        }
    }

    #[test]
    fn a_feather_covers_every_touched_pixel_in_full() {
        // A pixelate cell of 8 px over a rect with fractional edges. With a
        // soft edge, every touched pixel shows the full cell colour, so two
        // touched pixels of one cell are equal. Without it, an edge pixel
        // blends the cell colour with the original.
        let img = noise(48, 40);
        let region = fractional_rect();
        let hidden = touched(&region, 48, 40);
        let cells_uniform = |out: &RgbaImage| {
            let px = |i: usize| out.data()[i * 4..i * 4 + 4].to_vec();
            let mut first: std::collections::HashMap<(usize, usize), Vec<u8>> = Default::default();
            hidden.iter().enumerate().filter(|(_, &h)| h).all(|(i, _)| {
                let cell = ((i % 48) / 8, (i / 48) / 8);
                first.entry(cell).or_insert_with(|| px(i)).clone() == px(i)
            })
        };
        let soft = run(
            feathered(region.clone(), RedactMode::Pixelate, 8.0, 4.0),
            img.clone(),
        );
        assert!(cells_uniform(&soft));
        let hard = run(one(region, RedactMode::Pixelate, 8.0), img);
        assert!(!cells_uniform(&hard));
    }

    #[test]
    fn a_feather_fades_outside_the_region_and_stops_at_its_width() {
        let img = noise(80, 60);
        // 20 x 15 px at (30, 20): whole pixels, so the touched pixels are
        // exactly 30..50 x 20..35.
        let region = Region::Rect {
            rect: Rect {
                x: 30.0 / 80.0,
                y: 20.0 / 60.0,
                width: 20.0 / 80.0,
                height: 15.0 / 60.0,
            },
            rotation: 0.0,
        };
        for mode in [RedactMode::Pixelate, RedactMode::Blur, RedactMode::Mosaic] {
            let out = run(feathered(region.clone(), mode, 6.0, 8.0), img.clone());
            let changed = |x: usize, y: usize| {
                out.data()[(y * 80 + x) * 4..(y * 80 + x) * 4 + 4]
                    != img.data()[(y * 80 + x) * 4..(y * 80 + x) * 4 + 4]
            };
            // Eight or more pixels from the region: unchanged.
            for y in 0..60 {
                for x in 0..80 {
                    let dx = (30i32 - x as i32).max(x as i32 - 49).max(0);
                    let dy = (20i32 - y as i32).max(y as i32 - 34).max(0);
                    if dx * dx + dy * dy >= 64 {
                        assert!(!changed(x, y), "{mode:?}: ({x}, {y}) changed");
                    }
                }
            }
            // Inside the band some pixels change.
            assert!(
                (22..30).any(|x| changed(x, 27)),
                "{mode:?}: no fade on the left"
            );
        }
    }

    #[test]
    fn a_feather_scales_with_the_working_copy() {
        // On a half-size buffer, a feather of 8 logical px reaches 4 buffer px.
        let img = noise(40, 30);
        let region = Region::Rect {
            rect: Rect {
                x: 0.375,
                y: 1.0 / 3.0,
                width: 0.25,
                height: 0.25,
            },
            rotation: 0.0,
        };
        let out = run_scaled(
            feathered(region, RedactMode::Mosaic, 4.0, 8.0),
            (80, 60),
            img.clone(),
        );
        let changed = |x: usize, y: usize| {
            out.data()[(y * 40 + x) * 4..(y * 40 + x) * 4 + 4]
                != img.data()[(y * 40 + x) * 4..(y * 40 + x) * 4 + 4]
        };
        // The region covers x 15..25 on the buffer.
        assert!(changed(13, 15));
        assert!(!changed(11, 15));
    }
}
