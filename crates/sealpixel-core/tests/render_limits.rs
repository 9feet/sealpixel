//! Every render has a bounded cost: its buffers stay inside the pixel limit and
//! its work stays inside the work limit. Both are properties of the plan, so
//! they fail with `TOO_LARGE` the same way on every runtime.

use sealpixel_core::geometry::Size;
use sealpixel_core::{pipeline, AssetTable, RenderPlan, RgbaImage};
use serde_json::{json, Value};

const FONT: &[u8] = include_bytes!("../../../fixtures/assets/Roboto-Regular.ttf");
const STICKER: &[u8] = include_bytes!("../../../fixtures/images/rgba-checker-32x32.png");

fn plan(width: u32, height: u32, stages: Value) -> RenderPlan {
    RenderPlan::from_json(
        &json!({
            "version": 1,
            "source": { "width": width, "height": height },
            "bufferScale": 1,
            "stages": stages,
        })
        .to_string(),
    )
    .unwrap()
}

fn grey(width: u32, height: u32) -> RgbaImage {
    RgbaImage::from_vec(width, height, vec![128; (width * height * 4) as usize]).unwrap()
}

fn assets() -> AssetTable {
    let mut assets = AssetTable::new();
    assets.put("font", FONT.to_vec());
    assets.put("sticker", STICKER.to_vec());
    assets
}

fn render(plan: &RenderPlan, img: RgbaImage) -> Result<RgbaImage, &'static str> {
    pipeline::execute_with_assets(plan, img, &assets()).map_err(|e| e.code())
}

#[test]
fn a_rotated_crop_whose_output_exceeds_the_pixel_limit_is_too_large() {
    // 80 megapixels in, and the bounding box of a 45 degree turn is 288.
    let p = plan(
        20_000,
        4_000,
        json!([{ "kind": "crop", "rotation": core::f64::consts::FRAC_PI_4 }]),
    );
    let err = pipeline::resolve_geometry(&p, Size::new(20_000, 4_000)).unwrap_err();
    assert_eq!(err.code(), "TOO_LARGE");
}

#[test]
fn a_crop_rect_far_outside_the_image_is_an_invalid_plan() {
    // A crop rect lies in 0..1 of the turned bounding box.
    let json = json!({
        "version": 1,
        "source": { "width": 4, "height": 4 },
        "bufferScale": 1,
        "stages": [{ "kind": "crop", "rect": { "x": 0, "y": 0, "width": 20_000, "height": 1 } }],
    });
    let err = RenderPlan::from_json(&json.to_string()).unwrap_err();
    assert_eq!(err.code(), "INVALID_PLAN");
}

fn region(x: f64, y: f64, width: f64, height: f64) -> Value {
    json!({
        "region": { "kind": "rect", "rect": { "x": x, "y": y, "width": width, "height": height } },
        "mode": "pixelate",
        "amount": 8,
    })
}

#[test]
fn redact_regions_beyond_the_work_limit_are_too_large() {
    // 40 regions that each cover a 4-megapixel image.
    let regions: Vec<Value> = (0..40).map(|_| region(0.0, 0.0, 1.0, 1.0)).collect();
    let p = plan(
        2048,
        2048,
        json!([{ "kind": "redact", "regions": regions }]),
    );
    assert_eq!(render(&p, grey(2048, 2048)).unwrap_err(), "TOO_LARGE");
}

#[test]
fn many_small_redact_regions_stay_inside_the_work_limit() {
    // Small regions cost their own area, not the image's.
    let regions: Vec<Value> = (0..2_000)
        .map(|i| region((i % 50) as f64 / 50.0, (i / 50) as f64 / 40.0, 0.01, 0.01))
        .collect();
    let p = plan(
        2048,
        2048,
        json!([{ "kind": "redact", "regions": regions }]),
    );
    assert!(render(&p, grey(2048, 2048)).is_ok());
}

#[test]
fn sticker_items_beyond_the_work_limit_are_too_large() {
    let items: Vec<Value> = (0..40)
        .map(|_| json!({ "asset": "sticker", "rect": { "x": 0, "y": 0, "width": 1, "height": 1 } }))
        .collect();
    let p = plan(2048, 2048, json!([{ "kind": "sticker", "items": items }]));
    assert_eq!(render(&p, grey(2048, 2048)).unwrap_err(), "TOO_LARGE");
}

#[test]
fn tiny_sticker_items_are_bounded_by_their_count() {
    let items: Vec<Value> = (0..200_000)
        .map(|_| json!({ "asset": "sticker", "rect": { "x": 0, "y": 0, "width": 0.001, "height": 0.001 } }))
        .collect();
    let p = plan(16, 16, json!([{ "kind": "sticker", "items": items }]));
    assert_eq!(render(&p, grey(16, 16)).unwrap_err(), "TOO_LARGE");
}

fn text(text: &str, size: f64, line_height: f64) -> Value {
    json!({
        "kind": "text",
        "rect": { "x": 0, "y": 0, "width": 0, "height": 1 },
        "text": text,
        "font": "font",
        "size": size,
        "color": [0, 0, 0, 1],
        "lineHeight": line_height,
    })
}

#[test]
fn text_whose_visible_glyphs_exceed_the_work_limit_is_too_large() {
    // 400 lines drawn on top of each other: every glyph is inside the image.
    let p = plan(
        1024,
        1024,
        json!([{ "kind": "annotate", "shapes": [text(&"W\n".repeat(400), 1000.0, 0.0001)] }]),
    );
    assert_eq!(render(&p, grey(1024, 1024)).unwrap_err(), "TOO_LARGE");
}

#[test]
fn glyphs_outside_the_image_are_not_drawn_or_charged() {
    // One line of the same 400 glyphs: only the first two reach the image.
    let p = plan(
        1024,
        1024,
        json!([{ "kind": "annotate", "shapes": [text(&"W".repeat(400), 1000.0, 1.2)] }]),
    );
    let out = render(&p, grey(1024, 1024)).unwrap();
    assert!(
        out.data().chunks(4).any(|px| px[0] < 128),
        "the first glyph is drawn"
    );
}

#[test]
fn text_longer_than_the_limit_is_an_invalid_plan() {
    let json = json!({
        "version": 1,
        "source": { "width": 8, "height": 8 },
        "bufferScale": 1,
        "stages": [{ "kind": "annotate", "shapes": [text(&"a".repeat(10_001), 10.0, 1.2)] }],
    });
    let err = RenderPlan::from_json(&json.to_string()).unwrap_err();
    assert_eq!(err.code(), "INVALID_PLAN");
}

fn turned_text(text: &str, x: f64, y: f64, size: f64) -> Value {
    json!({
        "kind": "text",
        "rect": { "x": x, "y": y, "width": 0, "height": 0.1 },
        "text": text,
        "font": "font",
        "size": size,
        "color": [0, 0, 0, 1],
        "lineHeight": 1.2,
        "rotation": 0.5,
    })
}

#[test]
fn many_short_turned_texts_stay_inside_the_work_limit() {
    // A turned text costs the layer around its glyphs, not the image.
    let shapes: Vec<Value> = (0..200)
        .map(|i| turned_text("Hi", (i % 20) as f64 / 20.0, (i / 20) as f64 / 10.0, 48.0))
        .collect();
    let p = plan(
        2048,
        2048,
        json!([{ "kind": "annotate", "shapes": shapes }]),
    );
    assert!(render(&p, grey(2048, 2048)).is_ok());
}
