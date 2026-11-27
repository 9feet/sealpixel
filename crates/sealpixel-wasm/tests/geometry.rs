//! The wasm build must produce the exact JSON the native build wrote into the
//! geometry goldens. Any difference is a determinism bug (libm, rounding, SIMD).

use wasm_bindgen_test::*;

const GOLDENS: &str = include_str!("../../../fixtures/geometry-goldens.json");

#[wasm_bindgen_test]
fn geometry_json_is_bit_equal_to_native() {
    let file: serde_json::Value = serde_json::from_str(GOLDENS).unwrap();
    for case in file["cases"].as_array().unwrap() {
        let plan = case["plan"].to_string();
        let w = case["actual"]["width"].as_u64().unwrap() as u32;
        let h = case["actual"]["height"].as_u64().unwrap() as u32;
        let actual = sealpixel_wasm::resolve_geometry(&plan, w, h).unwrap();
        let expected = case["expected"].as_str().unwrap();
        assert!(!expected.is_empty(), "{}: golden not generated", case["id"]);
        assert_eq!(actual, expected, "{}", case["id"]);
    }
}
