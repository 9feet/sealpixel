#![no_main]
//! Plan parsing and execution on a tiny image must never panic on arbitrary JSON.
use libfuzzer_sys::fuzz_target;
use sealpixel_core::{pipeline, RenderPlan, RgbaImage};

fuzz_target!(|data: &[u8]| {
    let Ok(json) = core::str::from_utf8(data) else { return };
    let Ok(plan) = RenderPlan::from_json(json) else { return };
    if plan.source.width > 8 || plan.source.height > 8 {
        return;
    }
    let img = RgbaImage::new(plan.source.width, plan.source.height).unwrap();
    let _ = pipeline::execute(&plan, img);
});
