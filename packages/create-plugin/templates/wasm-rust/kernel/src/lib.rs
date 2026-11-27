//! Kernel for `__PLUGIN_ID__`. Build with:
//! `cargo build --release --target wasm32-unknown-unknown` and copy
//! `target/wasm32-unknown-unknown/release/__PLUGIN_ID_SNAKE___kernel.wasm` to `src/kernel.wasm`.

use sealpixel_kernel::{params, sealpixel_kernel, Image};

#[derive(serde::Deserialize)]
struct Params {
    #[serde(default)]
    amount: f64,
}

fn darken(img: &mut Image<'_>, json: &str) -> Result<(), u32> {
    let p: Params = params(json)?;
    let k = ((1.0 - p.amount.clamp(0.0, 1.0)) * 256.0) as u32;
    for px in img.pixels_mut() {
        for c in px.iter_mut().take(3) {
            *c = ((*c as u32 * k) >> 8) as u8;
        }
    }
    Ok(())
}

sealpixel_kernel!(darken);
