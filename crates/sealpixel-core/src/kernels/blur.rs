//! Integer box blur on single-channel planes with clamped edges. Three passes
//! approximate a Gaussian. Deterministic: all arithmetic is u32.
//!
//! Both directions walk the plane row by row. The vertical pass keeps one
//! running sum per column and updates the whole row of sums at once, so it
//! reads memory in order instead of striding down each column.

/// One horizontal-then-vertical box blur pass of `radius` on a `width` x `height`
/// plane of `u16` samples. Output samples are rounded averages.
pub fn box_blur_pass(src: &[u16], dst: &mut [u16], width: usize, height: usize, radius: usize) {
    let mut tmp = vec![0u16; width * height];
    let mut sums = vec![0u32; width];
    pass(src, &mut tmp, dst, &mut sums, width, height, radius);
}

/// Three box passes; `radius` per pass.
pub fn box_blur3(plane: &mut [u16], width: usize, height: usize, radius: usize) {
    if radius == 0 {
        return;
    }
    let mut buf = vec![0u16; width * height];
    let mut tmp = vec![0u16; width * height];
    let mut sums = vec![0u32; width];
    pass(plane, &mut tmp, &mut buf, &mut sums, width, height, radius);
    pass(&buf, &mut tmp, plane, &mut sums, width, height, radius);
    pass(plane, &mut tmp, &mut buf, &mut sums, width, height, radius);
    plane.copy_from_slice(&buf);
}

fn pass(
    src: &[u16],
    tmp: &mut [u16],
    dst: &mut [u16],
    sums: &mut [u32],
    width: usize,
    height: usize,
    radius: usize,
) {
    let div = Divider::new((2 * radius + 1) as u32);
    blur_rows(src, tmp, width, height, radius, &div);
    blur_cols(tmp, dst, sums, width, height, radius, &div);
}

/// `(sum + window / 2) / window` without a hardware division per sample.
///
/// For `window < 4096` it multiplies by `m = ⌈2^40 / window⌉` and shifts by 40.
/// This equals the division for every `n < 2^40 / window`: `n · m / 2^40` exceeds
/// `n / window` by less than `n / 2^40 < 1 / window`, which cannot reach the next
/// integer. A rounded sum is at most `window · 65535 + window / 2`, below
/// `2^40 / window` whenever `window < 4096`. Larger windows divide.
struct Divider {
    window: u32,
    magic: u64,
}

const DIVIDER_SHIFT: u32 = 40;

impl Divider {
    fn new(window: u32) -> Self {
        let magic = if window < 4096 {
            (1u64 << DIVIDER_SHIFT).div_ceil(window as u64)
        } else {
            0
        };
        Self { window, magic }
    }

    #[inline]
    fn average(&self, sum: u32) -> u16 {
        let n = sum + self.window / 2;
        if self.magic != 0 {
            ((n as u64 * self.magic) >> DIVIDER_SHIFT) as u16
        } else {
            (n / self.window) as u16
        }
    }
}

fn blur_rows(
    src: &[u16],
    dst: &mut [u16],
    width: usize,
    height: usize,
    radius: usize,
    div: &Divider,
) {
    for y in 0..height {
        let row = &src[y * width..(y + 1) * width];
        let out = &mut dst[y * width..(y + 1) * width];
        // Running sum with clamped edges.
        let mut sum: u32 = 0;
        for i in 0..=radius {
            sum += row[i.min(width - 1)] as u32;
        }
        sum += row[0] as u32 * radius as u32; // left clamp contributions
        for x in 0..width {
            out[x] = div.average(sum);
            let add = row[(x + radius + 1).min(width - 1)] as u32;
            let sub = row[x.saturating_sub(radius)] as u32;
            sum = sum + add - sub;
        }
    }
}

/// The same running sum as [`blur_rows`], down every column at once.
fn blur_cols(
    src: &[u16],
    dst: &mut [u16],
    sums: &mut [u32],
    width: usize,
    height: usize,
    radius: usize,
    div: &Divider,
) {
    let row = |y: usize| &src[y.min(height - 1) * width..][..width];
    sums.fill(0);
    for i in 0..=radius {
        for (s, &v) in sums.iter_mut().zip(row(i)) {
            *s += v as u32;
        }
    }
    for (s, &v) in sums.iter_mut().zip(row(0)) {
        *s += v as u32 * radius as u32;
    }
    for y in 0..height {
        let out = &mut dst[y * width..(y + 1) * width];
        for (o, &s) in out.iter_mut().zip(sums.iter()) {
            *o = div.average(s);
        }
        let add = row(y + radius + 1);
        let sub = row(y.saturating_sub(radius));
        for ((s, &a), &b) in sums.iter_mut().zip(add).zip(sub) {
            *s = *s + a as u32 - b as u32;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn constant_plane_is_unchanged() {
        let mut plane = vec![700u16; 5 * 4];
        box_blur3(&mut plane, 5, 4, 2);
        assert!(plane.iter().all(|&v| v == 700));
    }

    #[test]
    fn single_pass_averages_with_clamped_edges() {
        // Row of width 3: [0, 300, 0], radius 1 -> [100, 100, 100] horizontally,
        // then vertical pass on height 1 is identity.
        let src = vec![0u16, 300, 0];
        let mut dst = vec![0u16; 3];
        box_blur_pass(&src, &mut dst, 3, 1, 1);
        assert_eq!(dst, vec![100, 100, 100]);
    }

    #[test]
    fn radius_zero_is_identity() {
        let mut plane = vec![1u16, 2, 3, 4];
        box_blur3(&mut plane, 2, 2, 0);
        assert_eq!(plane, vec![1, 2, 3, 4]);
    }

    /// The column-by-column vertical pass this module used before.
    fn reference_pass(src: &[u16], width: usize, height: usize, radius: usize) -> Vec<u16> {
        let window = (2 * radius + 1) as u32;
        let mut tmp = vec![0u16; width * height];
        for y in 0..height {
            let row = &src[y * width..(y + 1) * width];
            let mut sum: u32 = (0..=radius).map(|i| row[i.min(width - 1)] as u32).sum();
            sum += row[0] as u32 * radius as u32;
            for x in 0..width {
                tmp[y * width + x] = ((sum + window / 2) / window) as u16;
                sum = sum + row[(x + radius + 1).min(width - 1)] as u32
                    - row[x.saturating_sub(radius)] as u32;
            }
        }
        let mut dst = vec![0u16; width * height];
        for x in 0..width {
            let at = |y: usize| tmp[y.min(height - 1) * width + x] as u32;
            let mut sum: u32 = (0..=radius).map(at).sum();
            sum += at(0) * radius as u32;
            for y in 0..height {
                dst[y * width + x] = ((sum + window / 2) / window) as u16;
                sum = sum + at(y + radius + 1) - at(y.saturating_sub(radius));
            }
        }
        dst
    }

    #[test]
    fn matches_the_column_by_column_reference() {
        let (w, h) = (37, 23);
        let src: Vec<u16> = (0..w * h)
            .map(|i| ((i as u32).wrapping_mul(2_654_435_761) >> 16) as u16)
            .collect();
        for radius in [1, 2, 5, 22, 40] {
            let mut dst = vec![0u16; w * h];
            box_blur_pass(&src, &mut dst, w, h, radius);
            assert_eq!(dst, reference_pass(&src, w, h, radius), "radius {radius}");
        }
    }

    #[test]
    fn divider_equals_division() {
        for window in (1u32..4200).step_by(1).filter(|w| w % 2 == 1) {
            let d = Divider::new(window);
            let max = window * 65535;
            let step = (max / 5000).max(1);
            for sum in (0..=max).step_by(step as usize).chain([max, max - 1]) {
                assert_eq!(
                    d.average(sum) as u32,
                    (sum + window / 2) / window,
                    "{sum} / {window}"
                );
            }
        }
    }
}
