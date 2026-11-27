//! A plan with extreme finite values fails with a typed error before any pixel
//! work. It never panics, never overflows and never runs for a long time.

use sealpixel_core::{pipeline, RenderPlan, RgbaImage};
use serde_json::{json, Value};

/// Parses and renders a plan for a `width` x `height` source on a buffer of
/// `buffer` pixels per side, and returns the error code.
fn render_err(width: u32, height: u32, buffer: (u32, u32), stages: Value) -> &'static str {
    let json = json!({
        "version": 1,
        "source": { "width": width, "height": height },
        "bufferScale": buffer.0 as f64 / width as f64,
        "stages": stages,
    })
    .to_string();
    let plan = match RenderPlan::from_json(&json) {
        Ok(plan) => plan,
        Err(e) => return e.code(),
    };
    let img = RgbaImage::new(buffer.0, buffer.1).unwrap();
    match pipeline::execute(&plan, img) {
        Ok(_) => "OK",
        Err(e) => e.code(),
    }
}

fn redact(region: Value, mode: &str, amount: f64) -> Value {
    json!([{ "kind": "redact", "regions": [{ "region": region, "mode": mode, "amount": amount }] }])
}

fn rect(x: f64, y: f64, width: f64, height: f64) -> Value {
    json!({ "kind": "rect", "rect": { "x": x, "y": y, "width": width, "height": height } })
}

#[test]
fn a_redact_rect_far_outside_the_image_is_an_invalid_plan() {
    let stages = redact(rect(1e300, 0.0, 0.5, 0.5), "pixelate", 8.0);
    assert_eq!(render_err(8, 8, (8, 8), stages), "INVALID_PLAN");
    let stages = redact(rect(0.0, 0.0, 1e300, 0.5), "pixelate", 8.0);
    assert_eq!(render_err(8, 8, (8, 8), stages), "INVALID_PLAN");
    let path = json!({ "kind": "path", "points": [[0, 0], [1e300, 0], [0, 1]] });
    assert_eq!(
        render_err(8, 8, (8, 8), redact(path, "pixelate", 8.0)),
        "INVALID_PLAN"
    );
}

fn ellipse(x: f64, y: f64, width: f64, height: f64, rotation: f64) -> Value {
    json!({ "kind": "ellipse", "rect": { "x": x, "y": y, "width": width, "height": height }, "rotation": rotation })
}

#[test]
fn a_turned_rect_and_an_ellipse_render_at_the_limits_and_fail_beyond_them() {
    let tau = std::f64::consts::TAU;
    let turned = json!({ "kind": "rect", "rect": { "x": 1, "y": 1, "width": 1, "height": 1 }, "rotation": tau });
    for mode in ["pixelate", "blur", "mosaic"] {
        let stages = redact(turned.clone(), mode, 4096.0);
        assert_eq!(render_err(8, 8, (8, 8), stages), "OK", "{mode}");
        let stages = redact(ellipse(1.0, 1.0, 1.0, 1.0, -tau), mode, 4096.0);
        assert_eq!(render_err(8, 8, (8, 8), stages), "OK", "{mode}");
        let stages = redact(ellipse(0.0, 0.0, 1.0, 1.0, 0.5), mode, 8.0);
        assert_eq!(render_err(64, 48, (64, 48), stages), "OK", "{mode}");
    }
    for region in [
        ellipse(-0.01, 0.0, 0.5, 0.5, 0.0),
        ellipse(0.0, 0.0, 1.01, 0.5, 0.0),
        ellipse(0.0, 0.0, 0.0, 0.5, 0.0),
        ellipse(1e300, 0.0, 0.5, 0.5, 0.0),
        // A turn past one full turn: as f32 it is another angle, or infinite.
        ellipse(0.0, 0.0, 0.5, 0.5, 1e300),
        ellipse(0.0, 0.0, 0.5, 0.5, -1e7),
        json!({ "kind": "rect", "rect": { "x": 0, "y": 0, "width": 0.5, "height": 0.5 }, "rotation": 1e39 }),
    ] {
        assert_eq!(
            render_err(8, 8, (8, 8), redact(region.clone(), "mosaic", 8.0)),
            "INVALID_PLAN",
            "{region}"
        );
    }
}

fn feathered(region: Value, mode: &str, feather: f64) -> Value {
    json!([{ "kind": "redact", "regions": [{ "region": region, "mode": mode, "amount": 8, "feather": feather }] }])
}

#[test]
fn a_feather_renders_up_to_512_px_and_fails_beyond() {
    let path = json!({ "kind": "path", "points": [[0, 0], [1, 0], [1, 1]] });
    for mode in ["pixelate", "blur", "mosaic"] {
        for region in [
            rect(0.4, 0.4, 0.2, 0.2),
            ellipse(0.0, 0.0, 1.0, 1.0, 0.3),
            path.clone(),
        ] {
            let stages = feathered(region.clone(), mode, 512.0);
            assert_eq!(
                render_err(64, 48, (64, 48), stages),
                "OK",
                "{mode} {region}"
            );
        }
    }
    for feather in [-0.01, 512.5, 1e300] {
        assert_eq!(
            render_err(
                8,
                8,
                (8, 8),
                feathered(rect(0.0, 0.0, 0.5, 0.5), "mosaic", feather)
            ),
            "INVALID_PLAN",
            "{feather}"
        );
    }
}

#[test]
fn a_huge_blur_amount_is_an_invalid_plan() {
    let stages = redact(rect(0.25, 0.25, 0.5, 0.5), "blur", 2e7);
    assert_eq!(render_err(64, 64, (64, 64), stages), "INVALID_PLAN");
}

#[test]
fn a_huge_mosaic_cell_is_an_invalid_plan() {
    let stages = redact(rect(0.25, 0.25, 0.5, 0.5), "mosaic", 1e300);
    assert_eq!(render_err(8, 8, (8, 8), stages), "INVALID_PLAN");
}

#[test]
fn a_crop_rect_far_outside_the_image_is_an_invalid_plan() {
    let stages =
        json!([{ "kind": "crop", "rect": { "x": 1e300, "y": 0, "width": 0.5, "height": 0.5 } }]);
    assert_eq!(render_err(8, 8, (8, 8), stages), "INVALID_PLAN");
}

#[test]
fn a_resize_target_above_the_side_limit_is_an_invalid_plan() {
    // A working copy: its own output stays small, the logical output does not.
    let stages = json!([{ "kind": "resize", "width": u32::MAX, "upscale": true }]);
    assert_eq!(render_err(1000, 1000, (100, 100), stages), "INVALID_PLAN");
}

#[test]
fn a_huge_logical_source_does_not_overflow_the_work_limit() {
    // Every logical size the plan can name keeps the work limit in range.
    assert_eq!(render_err(u32::MAX, u32::MAX, (4, 4), json!([])), "OK");
}

#[test]
fn values_at_the_limits_render() {
    let region = json!({ "kind": "path", "points": [[0, 0], [1, 0], [1, 1]] });
    for mode in ["pixelate", "blur", "mosaic"] {
        let stages = redact(rect(1.0, 1.0, 1.0, 1.0), mode, 4096.0);
        assert_eq!(render_err(8, 8, (8, 8), stages), "OK", "{mode}");
        let stages = redact(region.clone(), mode, 4096.0);
        assert_eq!(render_err(8, 8, (8, 8), stages), "OK", "{mode}");
    }
    let stages = json!([{ "kind": "crop", "rect": { "x": 1, "y": 1, "width": 1, "height": 1 } }]);
    assert_eq!(render_err(8, 8, (8, 8), stages), "OK");
    let stages = json!([{ "kind": "resize", "width": 65535, "upscale": true }]);
    assert_eq!(render_err(1000, 1000, (100, 100), stages), "OK");
}

#[test]
fn values_just_beyond_the_limits_are_invalid_plans() {
    let bad = [
        redact(rect(0.0, 0.0, 0.5, 0.5), "pixelate", 4096.5),
        redact(rect(-0.01, 0.0, 0.5, 0.5), "pixelate", 8.0),
        redact(rect(0.0, 0.0, 1.01, 0.5), "pixelate", 8.0),
        redact(
            json!({ "kind": "path", "points": [[0, 0], [1, -0.01], [0, 1]] }),
            "blur",
            8.0,
        ),
        json!([{ "kind": "crop", "rect": { "x": 0, "y": 1.01, "width": 0.5, "height": 0.5 } }]),
        json!([{ "kind": "crop", "rect": { "x": 0, "y": 0, "width": 0.5, "height": 1.01 } }]),
        json!([{ "kind": "resize", "height": 65536 }]),
    ];
    for stages in bad {
        assert_eq!(
            render_err(8, 8, (8, 8), stages.clone()),
            "INVALID_PLAN",
            "{stages}"
        );
    }
}
