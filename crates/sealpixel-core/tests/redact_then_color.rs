//! The colour stage runs after crop, and therefore after redact. Clarity is an
//! unsharp mask, so these tests check that sharpening a redacted region brings
//! no hidden detail back: the output may depend on the hidden pixels only as
//! much as the redaction itself lets through.

use sealpixel_core::pipeline::execute;
use sealpixel_core::plan::{ColorStage, Rect, RedactMode, RedactStage, Redaction, Region};
use sealpixel_core::{RenderPlan, RgbaImage, Stage};

const W: u32 = 48;
const H: u32 = 40;
/// The redacted region in pixels, `[x0, y0, x1, y1)`, on the 4 px cell grid.
const REGION: [u32; 4] = [12, 12, 36, 28];

fn region() -> Region {
    Region::Rect {
        rect: Rect {
            x: REGION[0] as f64 / W as f64,
            y: REGION[1] as f64 / H as f64,
            width: (REGION[2] - REGION[0]) as f64 / W as f64,
            height: (REGION[3] - REGION[1]) as f64 / H as f64,
        },
        rotation: 0.0,
    }
}

fn inside(x: u32, y: u32) -> bool {
    x >= REGION[0] && x < REGION[2] && y >= REGION[1] && y < REGION[3]
}

fn splitmix64(mut z: u64) -> u64 {
    z = z.wrapping_add(0x9e37_79b9_7f4a_7c15);
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    z ^ (z >> 31)
}

fn noise(salt: u64) -> RgbaImage {
    let data = (0..(W * H) as u64)
        .flat_map(|i| {
            let [r, g, b, ..] = splitmix64(i ^ salt).to_le_bytes();
            [r, g, b, 255]
        })
        .collect();
    RgbaImage::from_vec(W, H, data).unwrap()
}

/// `img` with the region's pixels taken from `f(x, y, original)`.
fn replace_inside(img: &RgbaImage, f: impl Fn(u32, u32, &RgbaImage) -> [u8; 4]) -> RgbaImage {
    let mut data = img.data().to_vec();
    for y in 0..H {
        for x in 0..W {
            if inside(x, y) {
                let i = ((y * W + x) * 4) as usize;
                data[i..i + 4].copy_from_slice(&f(x, y, img));
            }
        }
    }
    RgbaImage::from_vec(W, H, data).unwrap()
}

fn px(img: &RgbaImage, x: u32, y: u32) -> [u8; 4] {
    let i = ((y * W + x) * 4) as usize;
    img.data()[i..i + 4].try_into().unwrap()
}

/// Redact, then the strongest clarity with a vignette: the canonical order.
fn render(mode: RedactMode, amount: f64, img: RgbaImage) -> RgbaImage {
    let mut plan = RenderPlan::identity(W, H);
    plan.stages.push(Stage::Redact(RedactStage {
        regions: vec![Redaction {
            region: region(),
            mode,
            amount,
            feather: 0.0,
        }],
    }));
    plan.stages.push(Stage::Color(ColorStage {
        clarity: 1.0,
        vignette: 0.5,
        ..ColorStage::default()
    }));
    execute(&plan, img).unwrap()
}

#[test]
fn clarity_after_mosaic_does_not_depend_on_the_hidden_pixels() {
    let img = noise(0);
    let a = render(RedactMode::Mosaic, 4.0, img.clone());
    for salt in [1u64, 2, 3] {
        let other = noise(salt);
        let b = render(
            RedactMode::Mosaic,
            4.0,
            replace_inside(&img, |x, y, _| px(&other, x, y)),
        );
        assert_eq!(a, b, "salt {salt}");
    }
}

#[test]
fn clarity_after_pixelate_sees_only_the_cell_means() {
    // Mirroring each 4 x 4 cell keeps its mean, so it keeps the pixelated
    // image, so it must keep the sharpened output too: no detail finer than a
    // cell comes back.
    let img = noise(0);
    let mirrored = replace_inside(&img, |x, y, src| {
        let (cx, cy) = (x - x % 4, y - y % 4);
        px(src, cx + 3 - x % 4, cy + 3 - y % 4)
    });
    assert_ne!(img, mirrored);
    let a = render(RedactMode::Pixelate, 4.0, img.clone());
    let b = render(RedactMode::Pixelate, 4.0, mirrored);
    assert_eq!(a, b);
    // And no pixel inside shows its original value.
    for y in REGION[1]..REGION[3] {
        for x in REGION[0]..REGION[2] {
            assert_ne!(px(&a, x, y), px(&img, x, y), "original pixel at {x},{y}");
        }
    }
}

#[test]
fn clarity_after_blur_does_not_bring_fine_detail_back() {
    // Two sources that differ only in the phase of a 1 px checkerboard inside
    // the region: every hidden pixel differs by 255. Blur flattens both to
    // almost the same grey; sharpening must not pull the pattern back out.
    let img = noise(0);
    let checker = |phase: u32| {
        replace_inside(&img, move |x, y, _| {
            let v = if (x + y + phase).is_multiple_of(2) {
                255
            } else {
                0
            };
            [v, v, v, 255]
        })
    };
    let a = render(RedactMode::Blur, 8.0, checker(0));
    let b = render(RedactMode::Blur, 8.0, checker(1));
    let mut largest = 0;
    for y in REGION[1]..REGION[3] {
        for x in REGION[0]..REGION[2] {
            let (p, q) = (px(&a, x, y), px(&b, x, y));
            for c in 0..3 {
                largest = largest.max((p[c] as i32 - q[c] as i32).abs());
            }
        }
    }
    assert!(largest <= 3, "the checkerboard shows through: {largest}");
}
