//! Float helpers for hot pixel loops.
//!
//! `libm::round` is a software routine on every target, and on wasm32 stable
//! Rust also lowers `libm::floor` and `libm::sqrt` to software. IEEE 754
//! defines `floor`, `ceil`, `trunc` and `sqrt` exactly (sqrt is correctly
//! rounded), so `f64::floor` and `f64::sqrt` give the same bits as `libm` on
//! every target, as one instruction on wasm32, x86_64 and aarch64. Transcendental
//! functions (`sin`, `pow`, ...) are not exact and still go through `libm`.

/// Round half away from zero, bit-identical to `libm::round` for every input,
/// NaN and the infinities included.
///
/// `trunc` is exact. For `|x| < 2^52` the difference `x - trunc(x)` is exact as
/// well, because both operands lie on the grid of `x`'s last place and the
/// result is smaller than 1. For `|x| >= 2^52` every `f64` is an integer, so
/// the difference is 0. `t ± 1` is exact because `|t| < 2^52` whenever the
/// difference is non-zero.
#[inline]
pub fn round(x: f64) -> f64 {
    let t = x.trunc();
    let d = x - t;
    // Branch-free: the comparisons are data-dependent in pixel loops, and a
    // mispredicted branch costs more than the two conversions.
    // The sum turns `-0.0` into `+0.0`; `copysign` restores the sign, which
    // `libm::round` always takes from `x`.
    (t + f64::from(u8::from(d >= 0.5)) - f64::from(u8::from(d <= -0.5))).copysign(x)
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    fn same(x: f64) {
        let (a, b) = (round(x), libm::round(x));
        assert!(
            a.to_bits() == b.to_bits() || (a.is_nan() && b.is_nan()),
            "round({x:e}) = {a:e}, libm gives {b:e}"
        );
    }

    #[test]
    fn edge_cases_match_libm() {
        let tricky = [
            0.0,
            -0.0,
            0.5,
            -0.5,
            1.5,
            2.5,
            -2.5,
            0.49999999999999994,
            -0.49999999999999994,
            4503599627370495.5,
            4503599627370496.0,
            -4503599627370495.5,
            9007199254740993.0,
            f64::MIN_POSITIVE,
            f64::MAX,
            f64::MIN,
            f64::INFINITY,
            f64::NEG_INFINITY,
            f64::NAN,
            254.5,
            255.49999999999997,
        ];
        for x in tricky {
            same(x);
        }
    }

    #[test]
    fn every_u8_quotient_matches_libm() {
        // The kernels round products like `v * 255 / a` and `v / 255 * f`.
        for a in 1..=255u32 {
            for v in 0..=255u32 {
                same(v as f64 * 255.0 / a as f64);
                same(v as f64 / 255.0 * 255.0);
                same(v as f64 * a as f64 / 255.0);
            }
        }
    }

    proptest! {
        #[test]
        fn random_bits_match_libm(bits in any::<u64>()) {
            same(f64::from_bits(bits));
        }

        #[test]
        fn random_pixel_range_matches_libm(x in -1000.0f64..1000.0) {
            same(x);
            same(x.trunc() + 0.5);
        }
    }
}
