//! Geometry goldens shared with the wasm test (`crates/sealpixel-wasm/tests/geometry.rs`).
//! Run with `SEALPIXEL_UPDATE_GOLDENS=1 cargo test -p sealpixel-core --test geometry_goldens`
//! to regenerate. The file is rewritten only when a value changed.

use sealpixel_core::geometry::{resolve, Size};
use sealpixel_core::RenderPlan;
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
struct Case {
    id: String,
    actual: Size,
    plan: serde_json::Value,
    expected: String,
}

#[derive(Serialize, Deserialize)]
struct File {
    version: u32,
    cases: Vec<Case>,
}

const PATH: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../fixtures/geometry-goldens.json"
);

#[test]
fn geometry_matches_goldens() {
    let text = std::fs::read_to_string(PATH).unwrap();
    let mut file: File = serde_json::from_str(&text).unwrap();
    let update = std::env::var("SEALPIXEL_UPDATE_GOLDENS").is_ok();
    let mut failures = Vec::new();
    for case in &mut file.cases {
        let plan = RenderPlan::from_json(&case.plan.to_string()).unwrap();
        let actual = serde_json::to_string(&resolve(&plan, case.actual).unwrap()).unwrap();
        if actual != case.expected {
            if update {
                case.expected = actual;
            } else {
                failures.push(format!(
                    "{}: expected {} got {}",
                    case.id, case.expected, actual
                ));
            }
        }
    }
    if update {
        let next = format!("{}\n", serde_json::to_string_pretty(&file).unwrap());
        if next != text {
            std::fs::write(PATH, next).unwrap();
            println!("geometry goldens: updated");
        } else {
            println!("geometry goldens: up to date");
        }
    }
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}
