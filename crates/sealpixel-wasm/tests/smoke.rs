//! Runs under `wasm-pack test --node`. Verifies the FFI surface end to end.

use sealpixel_core::codec::{encode as core_encode, OutputOptions};
use sealpixel_core::RgbaImage;
use wasm_bindgen_test::*;

fn red_png() -> Vec<u8> {
    let img = RgbaImage::from_vec(1, 1, vec![255, 0, 0, 255]).unwrap();
    core_encode(&img, &OutputOptions::png()).unwrap()
}

#[wasm_bindgen_test]
fn decode_render_encode_round_trip() {
    let png = red_png();
    let mut decoded = sealpixel_wasm::decode(&png).unwrap();
    assert_eq!((decoded.width(), decoded.height()), (1, 1));
    assert_eq!(decoded.mime_type(), "image/png");
    let data = decoded.take_data().unwrap();
    assert_eq!(data, vec![255, 0, 0, 255]);
    assert!(decoded.take_data().is_err(), "second take must fail");

    let plan = r#"{"version":1,"source":{"width":1,"height":1},"bufferScale":1,"stages":[]}"#;
    let mut rendered = sealpixel_wasm::render_rgba(1, 1, data.clone(), plan, Some(true)).unwrap();
    let out = rendered.take_data().unwrap();
    assert_eq!(out, data);

    let bytes = sealpixel_wasm::encode(1, 1, out, r#"{"format":"png"}"#, None).unwrap();
    assert_eq!(
        bytes, png,
        "wasm encoder must match the native encoder byte for byte"
    );
    let again = sealpixel_wasm::decode(&bytes).unwrap();
    assert_eq!((again.width(), again.height()), (1, 1));
    assert_eq!(
        sealpixel_wasm::sha256_hex(&bytes),
        sealpixel_wasm::sha256_hex(&png)
    );
}

#[wasm_bindgen_test]
fn invalid_plan_reports_code() {
    let err = sealpixel_wasm::render_rgba(1, 1, vec![0, 0, 0, 0], "{}", None).unwrap_err();
    let err: js_sys::Error = err.into();
    assert_eq!(String::from(err.name()), "INVALID_PLAN");
}

#[wasm_bindgen_test]
fn unknown_container_reports_code() {
    let err = sealpixel_wasm::decode(b"not an image").unwrap_err();
    let err: js_sys::Error = err.into();
    assert_eq!(String::from(err.name()), "UNSUPPORTED_FORMAT");
}
