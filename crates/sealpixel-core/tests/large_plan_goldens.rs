//! Plan goldens at sizes the fixture images do not reach: about 3000 × 2000 px,
//! and one source wider than 8191 px, where the region fill is tiled. They
//! cover code paths that only large images take: the rotated crop, rotated
//! text, the column strips of the resize, clarity, blur, a sticker and the
//! demo pipeline. The sources are generated, so no large image is committed.
//! `crates/sealpixel-wasm/tests/large_plan_goldens.rs` and `pnpm test:cli`
//! check the wasm build, the Node WASM and the native CLI against these hashes.
//! Regenerate with `SEALPIXEL_UPDATE_GOLDENS=1 cargo test -p sealpixel-core --release --test large_plan_goldens`,
//! then format the file with `pnpm lint:fix`.

mod support;

use sealpixel_core::codec::{self, OutputOptions};
use sealpixel_core::hash::sha256_hex;
use sealpixel_core::{pipeline, AssetTable, RenderPlan, RgbaImage};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
struct Synthetic {
    width: u32,
    height: u32,
    pattern: String,
}

#[derive(Serialize, Deserialize)]
struct Case {
    id: String,
    synthetic: Synthetic,
    #[serde(rename = "sourceHash")]
    source_hash: String,
    plan: serde_json::Value,
    output: serde_json::Value,
    #[serde(rename = "rgbaHash")]
    rgba_hash: String,
    hash: String,
}

#[derive(Serialize, Deserialize)]
struct File {
    #[serde(rename = "$comment")]
    comment: String,
    version: u32,
    cases: Vec<Case>,
}

const DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../fixtures");

// An unoptimised build needs more than two minutes for these sizes. CI checks
// the native side with the release CLI in `pnpm test:cli`, against the hashes
// this test records.
#[test]
#[cfg_attr(
    debug_assertions,
    ignore = "needs an optimised build: cargo test -p sealpixel-core --release --test large_plan_goldens"
)]
fn large_plans_match_goldens() {
    let path = format!("{DIR}/large-plan-goldens.json");
    let mut file: File = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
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
    let mut changed = false;
    for case in &mut file.cases {
        let s = &case.synthetic;
        let data = support::synthetic::pixels(s.width, s.height, &s.pattern);
        let source_hash = sha256_hex(&data);
        let source = RgbaImage::from_vec(s.width, s.height, data).unwrap();
        let plan = RenderPlan::from_json(&case.plan.to_string()).unwrap();
        let out = pipeline::execute_with_assets(&plan, source, &assets).unwrap();
        let rgba_hash = sha256_hex(out.data());
        let options = OutputOptions::from_json(&case.output.to_string()).unwrap();
        let hash = sha256_hex(&codec::encode(&out, &options).unwrap());
        let actual = [&source_hash, &rgba_hash, &hash];
        let expected = [&case.source_hash, &case.rgba_hash, &case.hash];
        if actual != expected {
            if update {
                changed = true;
                case.source_hash = source_hash;
                case.rgba_hash = rgba_hash;
                case.hash = hash;
            } else {
                failures.push(format!(
                    "{}: expected source/rgba/bytes {}/{}/{} got {}/{}/{}",
                    case.id, expected[0], expected[1], expected[2], actual[0], actual[1], actual[2]
                ));
            }
        }
    }
    // Written only when a hash changed, so an up-to-date file keeps the
    // formatting that `pnpm lint:fix` gave it.
    if changed {
        let next = format!("{}\n", serde_json::to_string_pretty(&file).unwrap());
        std::fs::write(&path, next).unwrap();
        println!("large plan goldens: updated");
    }
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}
