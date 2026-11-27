//! The wasm build must reproduce the large plan goldens written by the native
//! build, on the same synthetic sources.

use wasm_bindgen_test::*;

#[path = "../../sealpixel-core/tests/support/synthetic.rs"]
mod synthetic;

const GOLDENS: &str = include_str!("../../../fixtures/large-plan-goldens.json");

#[wasm_bindgen_test]
fn large_plan_goldens_are_bit_equal_to_native() {
    sealpixel_wasm::asset_put(
        "font.roboto",
        include_bytes!("../../../fixtures/assets/Roboto-Regular.ttf"),
    );
    sealpixel_wasm::asset_put(
        "sticker.checker",
        include_bytes!("../../../fixtures/images/rgba-checker-32x32.png"),
    );
    let file: serde_json::Value = serde_json::from_str(GOLDENS).unwrap();
    for case in file["cases"].as_array().unwrap() {
        let id = case["id"].as_str().unwrap();
        let s = &case["synthetic"];
        let (w, h) = (
            s["width"].as_u64().unwrap() as u32,
            s["height"].as_u64().unwrap() as u32,
        );
        let data = synthetic::pixels(w, h, s["pattern"].as_str().unwrap());
        assert_eq!(
            sealpixel_wasm::sha256_hex(&data),
            case["sourceHash"].as_str().unwrap(),
            "{id}: source"
        );
        let mut rendered =
            sealpixel_wasm::render_rgba(w, h, data, &case["plan"].to_string(), None).unwrap();
        let (ow, oh) = (rendered.width(), rendered.height());
        let out = rendered.take_data().unwrap();
        assert_eq!(
            sealpixel_wasm::sha256_hex(&out),
            case["rgbaHash"].as_str().unwrap(),
            "{id}: rgba"
        );
        let encoded =
            sealpixel_wasm::encode(ow, oh, out, &case["output"].to_string(), None).unwrap();
        assert_eq!(
            sealpixel_wasm::sha256_hex(&encoded),
            case["hash"].as_str().unwrap(),
            "{id}: bytes"
        );
    }
}
