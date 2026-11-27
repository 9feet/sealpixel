//! Plan-level goldens: a `RenderPlan` executed on a fixture image must produce
//! exactly the recorded RGBA hash and encoded-bytes hash. Shared with the wasm
//! test in `crates/sealpixel-wasm/tests/plan_goldens.rs`.
//! Regenerate with `SEALPIXEL_UPDATE_GOLDENS=1 cargo test -p sealpixel-core --test plan_goldens`.

use sealpixel_core::codec::{self, OutputOptions};
use sealpixel_core::geometry::Size;
use sealpixel_core::hash::sha256_hex;
use sealpixel_core::{pipeline, AssetTable, RenderPlan};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
struct Case {
    id: String,
    image: String,
    actual: Size,
    plan: serde_json::Value,
    output: serde_json::Value,
    #[serde(rename = "rgbaHash")]
    rgba_hash: String,
    hash: String,
}

#[derive(Serialize, Deserialize)]
struct File {
    version: u32,
    cases: Vec<Case>,
}

const DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../fixtures");

#[test]
fn plans_match_goldens() {
    let path = format!("{DIR}/plan-goldens.json");
    let text = std::fs::read_to_string(&path).unwrap();
    let mut file: File = serde_json::from_str(&text).unwrap();
    let update = std::env::var("SEALPIXEL_UPDATE_GOLDENS").is_ok();
    let mut assets = AssetTable::new();
    assets.put(
        "font.roboto",
        std::fs::read(format!("{DIR}/assets/Roboto-Regular.ttf")).unwrap(),
    );
    assets.put(
        "sticker.checker",
        std::fs::read(format!("{DIR}/images/rgba-checker-32x32.png")).unwrap(),
    );
    let mut failures = Vec::new();
    for case in &mut file.cases {
        let bytes = std::fs::read(format!("{DIR}/images/{}", case.image)).unwrap();
        let decoded = codec::decode(&bytes).unwrap();
        assert_eq!(
            Size::new(decoded.image.width(), decoded.image.height()),
            case.actual,
            "{}: fixture size",
            case.id
        );
        let plan = RenderPlan::from_json(&case.plan.to_string()).unwrap();
        let out = pipeline::execute_with_assets(&plan, decoded.image, &assets).unwrap();
        let rgba_hash = sha256_hex(out.data());
        let options = OutputOptions::from_json(&case.output.to_string()).unwrap();
        let encoded = codec::encode(&out, &options).unwrap();
        let hash = sha256_hex(&encoded);
        if rgba_hash != case.rgba_hash || hash != case.hash {
            if update {
                case.rgba_hash = rgba_hash;
                case.hash = hash;
            } else {
                failures.push(format!(
                    "{}: expected {}/{} got {}/{}",
                    case.id, case.rgba_hash, case.hash, rgba_hash, hash
                ));
            }
        }
    }
    if update {
        let next = format!("{}\n", serde_json::to_string_pretty(&file).unwrap());
        if next != text {
            std::fs::write(&path, next).unwrap();
            println!("plan goldens: updated");
        } else {
            println!("plan goldens: up to date");
        }
    }
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}
