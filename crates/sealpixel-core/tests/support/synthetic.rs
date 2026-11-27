//! The synthetic sources of `fixtures/large-plan-goldens.json`. The tests
//! generate them, so no large image is committed. `scripts/check-cli-parity.mjs`
//! has the same generator in JavaScript. Each case records the sha256 of its
//! source, so the two generators cannot drift apart unnoticed.
//!
//! The pattern has smooth gradients for the resamplers, hard 64 px edges for
//! the interpolation, and hashed noise so that no row or column repeats. The
//! `alpha` pattern adds four alpha levels, 0 included, in 32 × 128 px bands.

/// Straight-alpha RGBA8 pixels of a `width` × `height` synthetic source.
pub fn pixels(width: u32, height: u32, pattern: &str) -> Vec<u8> {
    let alpha = match pattern {
        "opaque" => false,
        "alpha" => true,
        other => panic!("unknown synthetic pattern {other}"),
    };
    let mut data = Vec::with_capacity(width as usize * height as usize * 4);
    for y in 0..height {
        for x in 0..width {
            let mut n = x.wrapping_mul(0x9e37_79b1) ^ y.wrapping_mul(0x85eb_ca77);
            n ^= n >> 15;
            n = n.wrapping_mul(0x2c1b_3c6d);
            n ^= n >> 12;
            let gx = x * 255 / (width - 1).max(1);
            let gy = y * 255 / (height - 1).max(1);
            let r = if ((x >> 6) ^ (y >> 6)) & 1 == 1 {
                255 - gx
            } else {
                gx
            };
            let g = (gy + (n & 31)).min(255);
            let b = n >> 24;
            let a = if alpha {
                [0, 96, 192, 255][(((x >> 5) + (y >> 7)) & 3) as usize]
            } else {
                255
            };
            data.extend_from_slice(&[r as u8, g as u8, b as u8, a]);
        }
    }
    data
}
