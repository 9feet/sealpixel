//! `acme.invert` kernel: `rgb = lerp(rgb, 255 - rgb, strength)` with integer math.

use sealpixel_kernel::{params, sealpixel_kernel, Image};

#[derive(serde::Deserialize)]
struct Params {
    /// 0..=1, applied in 1/256 steps.
    #[serde(default = "one")]
    strength: f64,
}

fn one() -> f64 {
    1.0
}

fn invert(img: &mut Image<'_>, json: &str) -> Result<(), u32> {
    let p: Params = params(json)?;
    let k = (p.strength.clamp(0.0, 1.0) * 256.0) as u32;
    for px in img.pixels_mut() {
        for c in px.iter_mut().take(3) {
            let v = *c as u32;
            let inv = 255 - v;
            *c = ((v * (256 - k) + inv * k + 128) >> 8) as u8;
        }
    }
    Ok(())
}

sealpixel_kernel!(invert);
