//! The wasm build must reproduce the plan goldens written by the native build.

use wasm_bindgen_test::*;

const GOLDENS: &str = include_str!("../../../fixtures/plan-goldens.json");

fn fixture(name: &str) -> &'static [u8] {
    match name {
        "pixel-1x1.png" => include_bytes!("../../../fixtures/images/pixel-1x1.png"),
        "rgb-gradient-64x48.png" => {
            include_bytes!("../../../fixtures/images/rgb-gradient-64x48.png")
        }
        "rgba-checker-32x32.png" => {
            include_bytes!("../../../fixtures/images/rgba-checker-32x32.png")
        }
        "landscape-120x80.png" => include_bytes!("../../../fixtures/images/landscape-120x80.png"),
        "landscape-120x80.jpg" => include_bytes!("../../../fixtures/images/landscape-120x80.jpg"),
        "landscape-120x80-exif6.jpg" => {
            include_bytes!("../../../fixtures/images/landscape-120x80-exif6.jpg")
        }
        other => panic!("unknown fixture {other}; add it to fixture()"),
    }
}

#[wasm_bindgen_test]
fn plan_goldens_are_bit_equal_to_native() {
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
        let mut decoded = sealpixel_wasm::decode(fixture(case["image"].as_str().unwrap())).unwrap();
        let (w, h) = (decoded.width(), decoded.height());
        let data = decoded.take_data().unwrap();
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
            sealpixel_wasm::encode(ow, oh, out.clone(), &case["output"].to_string(), None).unwrap();
        assert_eq!(
            sealpixel_wasm::sha256_hex(&encoded),
            case["hash"].as_str().unwrap(),
            "{id}: bytes"
        );
    }
}
