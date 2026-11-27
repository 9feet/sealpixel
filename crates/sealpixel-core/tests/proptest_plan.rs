//! Property tests: any valid plan on any small image executes without
//! panicking, produces the dimensions geometry predicted, and the plan JSON
//! round-trips.

use proptest::prelude::*;
use sealpixel_core::geometry::{resolve, Size};
use sealpixel_core::kernels::resize::working_copy_size;
use sealpixel_core::plan::{ColorStage, CropStage, Fit, Rect, ResizeStage, Stage};
use sealpixel_core::{pipeline, RenderPlan, RgbaImage};

fn unit() -> impl Strategy<Value = f64> {
    (0u32..=1000).prop_map(|v| v as f64 / 1000.0)
}

fn signed() -> impl Strategy<Value = f64> {
    (-1000i32..=1000).prop_map(|v| v as f64 / 1000.0)
}

fn rect() -> impl Strategy<Value = Rect> {
    (unit(), unit(), 1u32..=1000, 1u32..=1000).prop_map(|(x, y, w, h)| {
        let width = (w as f64 / 1000.0).max(0.01);
        let height = (h as f64 / 1000.0).max(0.01);
        Rect {
            x: x.min(1.0 - width),
            y: y.min(1.0 - height),
            width,
            height,
        }
    })
}

fn color_stage() -> impl Strategy<Value = Stage> {
    (
        signed(),
        signed(),
        signed(),
        (-3000i32..=3000).prop_map(|v| v as f64 / 1000.0),
        (100u32..=10000).prop_map(|v| v as f64 / 1000.0),
        signed(),
        signed(),
        proptest::option::of(proptest::array::uniform4(proptest::array::uniform5(
            signed(),
        ))),
        unit(),
    )
        .prop_map(
            |(
                brightness,
                contrast,
                saturation,
                exposure,
                gamma,
                clarity,
                vignette,
                matrix,
                strength,
            )| {
                Stage::Color(ColorStage {
                    brightness,
                    contrast,
                    saturation,
                    exposure,
                    gamma,
                    clarity,
                    vignette,
                    matrix,
                    strength,
                })
            },
        )
}

fn crop_stage() -> impl Strategy<Value = Stage> {
    (
        (-7000i32..=7000).prop_map(|v| v as f64 / 1000.0),
        any::<bool>(),
        any::<bool>(),
        rect(),
        proptest::option::of(proptest::array::uniform4(unit())),
    )
        .prop_map(|(rotation, flip_x, flip_y, rect, fill)| {
            Stage::Crop(CropStage {
                rotation,
                flip_x,
                flip_y,
                rect,
                fill,
                mask: None,
            })
        })
}

fn resize_stage() -> impl Strategy<Value = Stage> {
    (
        proptest::option::of(1u32..=96),
        proptest::option::of(1u32..=96),
        prop_oneof![Just(Fit::Contain), Just(Fit::Cover), Just(Fit::Fill)],
        any::<bool>(),
    )
        .prop_map(|(width, height, fit, upscale)| {
            Stage::Resize(ResizeStage {
                width,
                height,
                fit,
                upscale,
            })
        })
}

fn plan(width: u32, height: u32) -> impl Strategy<Value = RenderPlan> {
    proptest::collection::vec(
        prop_oneof![color_stage(), crop_stage(), resize_stage()],
        0..=4,
    )
    .prop_map(move |stages| RenderPlan {
        version: 1,
        source: sealpixel_core::plan::SourceInfo { width, height },
        buffer_scale: 1.0,
        stages,
    })
}

fn image(width: u32, height: u32) -> impl Strategy<Value = RgbaImage> {
    proptest::collection::vec(any::<u8>(), (width * height * 4) as usize)
        .prop_map(move |data| RgbaImage::from_vec(width, height, data).unwrap())
}

fn plan_and_image(max_side: u32) -> impl Strategy<Value = (RenderPlan, RgbaImage)> {
    (1u32..=max_side, 1u32..=max_side).prop_flat_map(|(w, h)| (plan(w, h), image(w, h)))
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(64))]

    #[test]
    fn execute_never_panics_and_matches_geometry((p, img) in plan_and_image(12)) {
        let size = Size::new(img.width(), img.height());
        let geometry = resolve(&p, size).unwrap();
        let out = pipeline::execute(&p, img).unwrap();
        prop_assert_eq!(Size::new(out.width(), out.height()), geometry.actual_out);
    }

    #[test]
    fn plan_json_round_trips((p, _img) in plan_and_image(4)) {
        let json = p.to_json();
        let back = RenderPlan::from_json(&json).unwrap();
        prop_assert_eq!(back.to_json(), json);
    }
}

proptest! {
    // Geometry only, no pixels: cheap enough for many more cases.
    #![proptest_config(ProptestConfig::with_cases(2048))]

    /// The browser renderer runs one stage per plan and derives each plan's
    /// `bufferScale` from the widths of the previous stage's output. The source
    /// check must accept every buffer that chain produces on a working copy.
    #[test]
    fn per_stage_working_copy_chain_passes_the_source_check(
        (lw, lh) in (1u32..=6000, 1u32..=6000),
        max_side in 16u32..=4096,
        stages in proptest::collection::vec(
            prop_oneof![crop_stage(), crop_stage(), resize_stage()],
            1..=3,
        ),
    ) {
        let mut logical = Size::new(lw, lh);
        let mut actual = working_copy_size(logical, max_side);
        for stage in stages {
            let p = RenderPlan {
                version: 1,
                source: sealpixel_core::plan::SourceInfo {
                    width: logical.width,
                    height: logical.height,
                },
                buffer_scale: (actual.width as f64 / logical.width as f64).min(1.0),
                stages: vec![stage],
            };
            prop_assert!(
                pipeline::check_source(&p, actual).is_ok(),
                "{:?} on {:?}", p.source, actual
            );
            let Ok(g) = resolve(&p, actual) else { break };
            logical = g.logical_out;
            actual = g.actual_out;
        }
    }
}
