//! The region that the C2PA definition records for a redaction holds every
//! pixel that the redaction changed: the centre of each changed pixel lies
//! inside the recorded polygon.

use sealpixel_core::c2pa::{manifest_definition, DefinitionInput};
use sealpixel_core::pipeline::execute;
use sealpixel_core::{RenderPlan, RgbaImage};

const W: u32 = 64;
const H: u32 = 48;

fn splitmix64(mut z: u64) -> u64 {
    z = z.wrapping_add(0x9e37_79b9_7f4a_7c15);
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    z ^ (z >> 31)
}

fn noise() -> RgbaImage {
    let data = (0..(W * H) as u64)
        .flat_map(|i| {
            let [r, g, b, ..] = splitmix64(i).to_le_bytes();
            [r, g, b, 255]
        })
        .collect();
    RgbaImage::from_vec(W, H, data).unwrap()
}

/// True when `(x, y)` lies inside the polygon `p` or within `eps` of an edge.
fn inside(p: &[(f64, f64)], x: f64, y: f64, eps: f64) -> bool {
    let n = p.len();
    let mut winding = 0i32;
    for i in 0..n {
        let (a, b) = (p[i], p[(i + 1) % n]);
        // The distance from the point to the edge.
        let (dx, dy) = (b.0 - a.0, b.1 - a.1);
        let len2 = dx * dx + dy * dy;
        let t = if len2 > 0.0 {
            (((x - a.0) * dx + (y - a.1) * dy) / len2).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let (qx, qy) = (a.0 + t * dx, a.1 + t * dy);
        if (x - qx).hypot(y - qy) <= eps {
            return true;
        }
        let side = dx * (y - a.1) - dy * (x - a.0);
        if a.1 <= y {
            if b.1 > y && side > 0.0 {
                winding += 1;
            }
        } else if b.1 <= y && side < 0.0 {
            winding -= 1;
        }
    }
    winding != 0
}

/// Renders one redaction over noise and checks every changed pixel centre
/// against the polygon that the definition records. Returns how many pixels
/// changed, so a case cannot pass by changing nothing.
fn check(region: &str, extra: &str) -> usize {
    let plan = RenderPlan::from_json(&format!(
        r#"{{"version":1,"source":{{"width":{W},"height":{H}}},"bufferScale":1,"stages":[
            {{"kind":"redact","regions":[{{"region":{region},"mode":"mosaic","amount":4{extra}}}]}}
        ]}}"#
    ))
    .unwrap();
    let input = noise();
    let output = execute(&plan, input.clone()).unwrap();
    let def = manifest_definition(&plan, &DefinitionInput::default()).unwrap();
    let shape = &def["assertions"][0]["data"]["actions"][0]["changes"][0]["region"][0]["shape"];
    let polygon: Vec<(f64, f64)> = shape["vertices"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| {
            (
                v["x"].as_f64().unwrap() / 100.0 * W as f64,
                v["y"].as_f64().unwrap() / 100.0 * H as f64,
            )
        })
        .collect();
    let mut changed = 0;
    for y in 0..H {
        for x in 0..W {
            let i = ((y * W + x) * 4) as usize;
            if input.data()[i..i + 4] == output.data()[i..i + 4] {
                continue;
            }
            changed += 1;
            // The vertices carry 4 decimals of a percent: 1e-6 of a side.
            let (cx, cy) = (x as f64 + 0.5, y as f64 + 0.5);
            assert!(
                inside(&polygon, cx, cy, 1e-3),
                "{region}{extra}: pixel ({x}, {y}) changed outside {polygon:?}"
            );
        }
    }
    changed
}

const CASES: [&str; 4] = [
    // Turned by π/4.
    r#"{"kind":"rect","rect":{"x":0.3,"y":0.25,"width":0.37,"height":0.29},"rotation":0.7853981633974483}"#,
    r#"{"kind":"ellipse","rect":{"x":0.21,"y":0.17,"width":0.53,"height":0.61},"rotation":0.4}"#,
    r#"{"kind":"path","points":[[0.13,0.21],[0.71,0.09],[0.88,0.67],[0.52,0.43],[0.19,0.84]]}"#,
    // Unturned, with edges between whole pixels.
    r#"{"kind":"rect","rect":{"x":0.2031,"y":0.3517,"width":0.4113,"height":0.2771}}"#,
];

#[test]
fn every_changed_pixel_lies_inside_the_recorded_region() {
    for region in CASES {
        for extra in ["", r#","feather":3"#] {
            assert!(check(region, extra) > 100, "{region}{extra}");
        }
    }
}
