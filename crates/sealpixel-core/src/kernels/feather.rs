//! The soft edge (feather) of a redact region.
//!
//! The soft edge lies only outside the region. Every pixel that the region
//! touches gets the full effect. Outside, the effect fades with the distance
//! to the nearest touched pixel, from full at the region to nothing at the
//! feather width, along a smoothstep.
//!
//! Everything here is integer arithmetic, so the native and the wasm builds
//! give the same bytes. The distance is the exact Euclidean distance transform
//! of Felzenszwalb and Huttenlocher, with the parabola intersections compared
//! as exact fractions. Squared distances are stored as `u32`, capped at the
//! first value that the falloff maps to nothing, so one buffer of 4 bytes per
//! pixel serves both passes.

/// Fixed-point steps per pixel of the feather width and of a distance.
const SUB: i64 = 16;
/// One in the 16-bit fixed point of the falloff.
const ONE: u64 = 1 << 16;

/// The mask of a region with a soft edge of `feather` buffer pixels.
///
/// `window` and `coverage` are the region's coverage, as
/// [`crate::raster::coverage_window`] returns them. The result covers
/// `window` grown by the feather width and clipped to the `width` x `height`
/// image. Its value is 255 where the coverage is above zero, and the falloff of
/// the distance to the nearest such pixel elsewhere.
pub fn mask(
    window: [usize; 4],
    coverage: &[u8],
    feather: f64,
    width: usize,
    height: usize,
) -> ([usize; 4], Vec<u8>) {
    // The feather width in 1/16 px. At least one step, so that a feather
    // below 1/32 px still makes the region edge hard and full.
    let width_q = (crate::math::round(feather * SUB as f64) as i64).max(1);
    let reach = ((width_q + SUB - 1) / SUB) as usize;
    let grown = [
        window[0].saturating_sub(reach),
        window[1].saturating_sub(reach),
        (window[2] + reach).min(width),
        (window[3] + reach).min(height),
    ];
    let gw = grown[2] - grown[0];
    let gh = grown[3] - grown[1];
    let ww = window[2] - window[0];
    let mut inside = vec![false; gw * gh];
    for (row, cov) in coverage.chunks_exact(ww).enumerate() {
        let start = (window[1] - grown[1] + row) * gw + (window[0] - grown[0]);
        for (i, &c) in inside[start..start + ww].iter_mut().zip(cov) {
            *i = c > 0;
        }
    }
    // The falloff is 0 from `reach` pixels on: `width_q <= reach * SUB`. So
    // every squared distance of `reach^2` or more gives the same mask value.
    let cap = (reach * reach) as u32;
    let squared = distance_transform(&inside, gw, gh, cap);
    let limit = width_q * width_q;
    let mask = inside
        .iter()
        .zip(&squared)
        .map(|(&inside, &d2)| match (inside, d2) {
            (true, _) => 255,
            (false, NONE) => 0,
            (false, d2) => falloff(d2 as i64, width_q, limit),
        })
        .collect();
    (grown, mask)
}

/// The value of a cell with no `true` cell in the grid.
pub const NONE: u32 = u32::MAX;

/// `255 * (1 - smoothstep(d / feather))`, rounded, for a squared distance
/// `d2` in pixels and a feather width `width_q` in 1/16 px.
fn falloff(d2: i64, width_q: i64, limit: i64) -> u8 {
    // The distance in 1/16 px, rounded down.
    let Some(d2_q) = d2.checked_mul(SUB * SUB) else {
        return 0;
    };
    if d2_q >= limit {
        return 0;
    }
    let d_q = (d2_q as u64).isqrt();
    let t = d_q * ONE / width_q as u64;
    if t >= ONE {
        return 0;
    }
    // smoothstep(t) = t^2 (3 - 2t), in 16-bit fixed point. t < 2^16, so the
    // product stays below 2^50.
    let s = t * t * (3 * ONE - 2 * t) / (ONE * ONE);
    ((255 * (ONE - s) + ONE / 2) / ONE) as u8
}

/// Squared Euclidean distance of every cell to the nearest `true` cell of the
/// `w` x `h` grid, or `cap` when that is `cap` or more, or [`NONE`] when the
/// grid has no `true` cell. `cap` is below [`NONE`].
///
/// Every value below `cap` is exact. A column distance `g` with `g^2 >= cap`
/// is stored as the smallest `g_cap` with `g_cap^2 >= cap`. Such a parabola
/// still gives `cap` or more, so it never wins over a nearer cell, and every
/// stored value fits in `u32`.
pub fn distance_transform(inside: &[bool], w: usize, h: usize, cap: u32) -> Vec<u32> {
    debug_assert!(cap < NONE);
    let g_cap = {
        let r = (cap as u64).isqrt();
        if r * r >= cap as u64 {
            r
        } else {
            r + 1
        }
    } as usize;
    // Pass 1: the distance to the nearest `true` cell in the same column,
    // at most `g_cap`.
    let mut d = vec![NONE; w * h];
    for x in 0..w {
        let mut last: Option<usize> = None;
        for y in 0..h {
            if inside[y * w + x] {
                last = Some(y);
            }
            if let Some(l) = last {
                d[y * w + x] = (y - l).min(g_cap) as u32;
            }
        }
        let mut next: Option<usize> = None;
        for y in (0..h).rev() {
            if inside[y * w + x] {
                next = Some(y);
            }
            if let Some(n) = next {
                let g = (n - y).min(g_cap) as u32;
                let cell = &mut d[y * w + x];
                *cell = (*cell).min(g);
            }
        }
    }
    // Pass 2: per row, the lower envelope of the parabolas
    // `(x - q)^2 + column(q)^2` over the columns `q` with a finite value.
    // The envelope is built from the whole row before the row is written, so
    // the pass works in place.
    let mut v: Vec<i64> = Vec::with_capacity(w);
    let mut fv: Vec<i64> = Vec::with_capacity(w);
    // The left boundary of each parabola of the envelope, a fraction
    // `num / den` with `den > 0`. The first boundary is minus infinity.
    let mut z: Vec<(i64, i64)> = Vec::with_capacity(w);
    for row in d.chunks_exact_mut(w.max(1)).take(h) {
        v.clear();
        fv.clear();
        z.clear();
        for (q, &g) in row.iter().enumerate() {
            if g == NONE {
                continue;
            }
            let (q, f) = (q as i64, g as i64 * g as i64);
            loop {
                let Some(&last) = v.last() else {
                    v.push(q);
                    fv.push(f);
                    z.push((i64::MIN, 1));
                    break;
                };
                let k = v.len() - 1;
                let num = (f + q * q) - (fv[k] + last * last);
                let den = 2 * (q - last);
                if k > 0 && !greater(num, den, z[k]) {
                    v.pop();
                    fv.pop();
                    z.pop();
                    continue;
                }
                v.push(q);
                fv.push(f);
                z.push((num, den));
                break;
            }
        }
        if v.is_empty() {
            continue;
        }
        let mut k = 0;
        for (x, cell) in row.iter_mut().enumerate() {
            let x = x as i64;
            while k + 1 < v.len() && less(z[k + 1], x) {
                k += 1;
            }
            let dx = x - v[k];
            *cell = (dx * dx + fv[k]).min(cap as i64) as u32;
        }
    }
    d
}

/// `a / b > c / d` for `b > 0` and `d > 0`. `(i64::MIN, 1)` is minus infinity.
fn greater(a: i64, b: i64, (c, d): (i64, i64)) -> bool {
    if c == i64::MIN {
        return true;
    }
    (a as i128) * (d as i128) > (c as i128) * (b as i128)
}

/// `num / den < x` for `den > 0`.
fn less((num, den): (i64, i64), x: i64) -> bool {
    (num as i128) < (x as i128) * (den as i128)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn brute(inside: &[bool], w: usize, h: usize) -> Vec<Option<i64>> {
        (0..w * h)
            .map(|i| {
                let (x, y) = ((i % w) as i64, (i / w) as i64);
                (0..w * h)
                    .filter(|&j| inside[j])
                    .map(|j| {
                        let (u, v) = ((j % w) as i64, (j / w) as i64);
                        (x - u) * (x - u) + (y - v) * (y - v)
                    })
                    .min()
            })
            .collect()
    }

    #[test]
    fn the_distance_transform_equals_the_brute_force_distance() {
        let mut seed = 0x9e37_79b9_u64;
        let mut next = move || {
            seed = seed
                .wrapping_mul(6_364_136_223_846_793_005)
                .wrapping_add(1_442_695_040_888_963_407);
            seed >> 33
        };
        for (w, h) in [(1, 1), (7, 1), (1, 9), (13, 11), (31, 17)] {
            for density in [0, 1, 3, 20, 60] {
                let inside: Vec<bool> = (0..w * h).map(|_| next() % 100 < density).collect();
                let exact = brute(&inside, w, h);
                for cap in [NONE - 1, 1, 2, 9, 10, 50] {
                    let expected: Vec<u32> = exact
                        .iter()
                        .map(|d| d.map_or(NONE, |d| (d as u32).min(cap)))
                        .collect();
                    assert_eq!(
                        distance_transform(&inside, w, h, cap),
                        expected,
                        "{w}x{h} at {density}%, cap {cap}"
                    );
                }
            }
        }
    }

    #[test]
    fn the_falloff_runs_from_full_to_nothing_and_never_rises() {
        let width_q = 10 * SUB;
        let limit = width_q * width_q;
        assert_eq!(falloff(0, width_q, limit), 255);
        assert_eq!(falloff(100, width_q, limit), 0);
        assert_eq!(falloff(25, width_q, limit), 128);
        let mut previous = 255;
        for d2 in 0..=120 {
            let a = falloff(d2, width_q, limit);
            assert!(a <= previous, "d2 {d2}: {a} after {previous}");
            previous = a;
        }
    }

    #[test]
    fn the_mask_is_full_where_the_region_touches_and_grows_by_the_feather() {
        // A 4 x 2 coverage window at (10, 10) in a 40 x 30 image, partly covered.
        let coverage = [0, 40, 255, 0, 0, 255, 255, 1];
        let (grown, mask) = mask([10, 10, 14, 12], &coverage, 3.5, 40, 30);
        assert_eq!(grown, [6, 6, 18, 16]);
        let gw = grown[2] - grown[0];
        let at = |x: usize, y: usize| mask[(y - grown[1]) * gw + (x - grown[0])];
        for (i, &c) in coverage.iter().enumerate() {
            let (x, y) = (10 + i % 4, 10 + i / 4);
            assert_eq!(at(x, y) == 255, c > 0, "({x}, {y})");
        }
        // Right above a touched pixel, one pixel away: almost full.
        assert!(at(11, 9) > 200);
        // Four pixels away, beyond the feather of 3.5 px: nothing.
        assert_eq!(at(11, 5 + 1), 0);
        assert_eq!(at(6, 6), 0);
    }

    #[test]
    fn the_mask_is_clipped_to_the_image() {
        let coverage = [255; 4];
        let (grown, mask) = mask([0, 0, 2, 2], &coverage, 64.0, 10, 8);
        assert_eq!(grown, [0, 0, 10, 8]);
        assert_eq!(mask.len(), 80);
    }
}
