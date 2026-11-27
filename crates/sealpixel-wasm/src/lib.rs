//! wasm-bindgen surface of the Sealpixel core.
//!
//! Every function takes and returns plain byte slices or JSON strings so the
//! same glue works in browsers, Node, Deno and Bun. Errors are thrown as JS
//! `Error` objects whose `name` is the stable core error code (for example
//! `INVALID_PLAN`) and whose `message` is the human-readable description.

use std::cell::RefCell;
use std::rc::Rc;

use sealpixel_core::codec::{self, OutputOptions};
use sealpixel_core::{hash, pipeline, AssetTable, RenderPlan, RgbaImage};
use wasm_bindgen::prelude::*;

thread_local! {
    // A trap unwinds nothing, so a `RefCell` guard alive at that moment keeps
    // the cell borrowed for the rest of the instance's life. `render_rgba`
    // therefore holds only an `Rc` clone during the pipeline, never a borrow.
    // A clone leaked by a trap makes the next `put` copy the table once.
    static ASSETS: RefCell<Rc<AssetTable>> = RefCell::new(Rc::new(AssetTable::new()));
}

/// Stores a binary asset (font, sticker image) under `id` for later renders.
/// The caller verifies the hash before handing bytes over.
#[wasm_bindgen(js_name = assetPut)]
pub fn asset_put(id: &str, bytes: &[u8]) {
    ASSETS.with(|a| Rc::make_mut(&mut a.borrow_mut()).put(id, bytes.to_vec()));
}

#[wasm_bindgen(js_name = assetHas)]
pub fn asset_has(id: &str) -> bool {
    ASSETS.with(|a| a.borrow().contains(id))
}

#[wasm_bindgen(js_name = assetClear)]
pub fn asset_clear() {
    ASSETS.with(|a| *a.borrow_mut() = Rc::new(AssetTable::new()));
}

/// Semantic version of the core crate compiled into this binary.
#[wasm_bindgen]
pub fn version() -> String {
    sealpixel_core::VERSION.to_string()
}

/// Installs a panic hook that forwards Rust panics to `console.error`.
/// No-op unless the crate is built with the `debug` feature.
#[wasm_bindgen]
pub fn init_debug() {
    #[cfg(feature = "debug")]
    console_error_panic_hook::set_once();
}

/// SHA-256 of `bytes` as lowercase hex.
#[wasm_bindgen]
pub fn sha256_hex(bytes: &[u8]) -> String {
    hash::sha256_hex(bytes)
}

/// The pixel hash of an RGBA8 buffer: sha256 over the size and the pixels,
/// as a render manifest records it. See `hash::pixel_hash_hex`.
#[wasm_bindgen(js_name = pixelHashHex)]
pub fn pixel_hash_hex(width: u32, height: u32, data: Vec<u8>) -> Result<String, JsValue> {
    let img = RgbaImage::from_vec(width, height, data).map_err(core_error)?;
    Ok(hash::pixel_hash_hex(&img))
}

/// Decoded RGBA8 image. `take_data` moves the pixel buffer out to JS exactly once.
#[wasm_bindgen]
#[derive(Debug)]
pub struct DecodedImage {
    width: u32,
    height: u32,
    mime_type: String,
    data: Option<Vec<u8>>,
    icc: Option<Vec<u8>>,
}

#[wasm_bindgen]
impl DecodedImage {
    #[wasm_bindgen(getter)]
    pub fn width(&self) -> u32 {
        self.width
    }

    #[wasm_bindgen(getter)]
    pub fn height(&self) -> u32 {
        self.height
    }

    #[wasm_bindgen(getter, js_name = mimeType)]
    pub fn mime_type(&self) -> String {
        self.mime_type.clone()
    }

    /// The ICC profile the container carried, or `undefined`. Pass it to
    /// `encode` so the output keeps it.
    #[wasm_bindgen(getter)]
    pub fn icc(&self) -> Option<Vec<u8>> {
        self.icc.clone()
    }

    /// Returns the RGBA8 buffer and releases it from WASM memory.
    #[wasm_bindgen(js_name = takeData)]
    pub fn take_data(&mut self) -> Result<Vec<u8>, JsValue> {
        self.data
            .take()
            .ok_or_else(|| js_error("ALREADY_TAKEN", "pixel data was already taken"))
    }
}

/// Decodes PNG (and, in later milestones, JPEG and WebP) into RGBA8.
#[wasm_bindgen]
pub fn decode(bytes: &[u8]) -> Result<DecodedImage, JsValue> {
    let decoded = codec::decode(bytes).map_err(core_error)?;
    Ok(DecodedImage {
        width: decoded.image.width(),
        height: decoded.image.height(),
        mime_type: decoded.format.mime_type().to_string(),
        data: Some(decoded.image.into_vec()),
        icc: decoded.icc,
    })
}

/// Encodes RGBA8 with the options JSON (`{"format":"png"}`). `icc` is the
/// profile of the source, written into the output unchanged when given.
#[wasm_bindgen]
pub fn encode(
    width: u32,
    height: u32,
    data: Vec<u8>,
    options_json: &str,
    icc: Option<Vec<u8>>,
) -> Result<Vec<u8>, JsValue> {
    let options = OutputOptions::from_json(options_json).map_err(core_error)?;
    let img = RgbaImage::from_vec(width, height, data).map_err(core_error)?;
    codec::encode_with(&img, &options, icc.as_deref()).map_err(core_error)
}

/// Runs a `RenderPlan` (JSON) on an RGBA8 buffer and returns the result.
#[wasm_bindgen]
#[derive(Debug)]
pub struct RenderedImage {
    width: u32,
    height: u32,
    data: Option<Vec<u8>>,
    pixel_hash: Option<String>,
}

#[wasm_bindgen]
impl RenderedImage {
    #[wasm_bindgen(getter)]
    pub fn width(&self) -> u32 {
        self.width
    }

    #[wasm_bindgen(getter)]
    pub fn height(&self) -> u32 {
        self.height
    }

    /// The pixel hash, when `renderRgba` was asked for it: computed while
    /// the pixels were still in wasm memory, so no buffer travels back.
    #[wasm_bindgen(getter, js_name = pixelHash)]
    pub fn pixel_hash(&self) -> Option<String> {
        self.pixel_hash.clone()
    }

    #[wasm_bindgen(js_name = takeData)]
    pub fn take_data(&mut self) -> Result<Vec<u8>, JsValue> {
        self.data
            .take()
            .ok_or_else(|| js_error("ALREADY_TAKEN", "pixel data was already taken"))
    }
}

/// Pixel buffers arrive by value: wasm-bindgen copies the JS array into wasm
/// memory once, and the core works on that copy instead of making another.
/// `with_pixel_hash` adds the pixel hash of the result, computed here where
/// the pixels already are.
#[wasm_bindgen(js_name = renderRgba)]
pub fn render_rgba(
    width: u32,
    height: u32,
    data: Vec<u8>,
    plan_json: &str,
    with_pixel_hash: Option<bool>,
) -> Result<RenderedImage, JsValue> {
    let plan = RenderPlan::from_json(plan_json).map_err(core_error)?;
    let img = RgbaImage::from_vec(width, height, data).map_err(core_error)?;
    let assets = ASSETS.with(|a| Rc::clone(&a.borrow()));
    let out = pipeline::execute_with_assets(&plan, img, &assets).map_err(core_error)?;
    let pixel_hash = with_pixel_hash
        .unwrap_or(false)
        .then(|| hash::pixel_hash_hex(&out));
    Ok(RenderedImage {
        width: out.width(),
        height: out.height(),
        data: Some(out.into_vec()),
        pixel_hash,
    })
}

fn core_error(e: sealpixel_core::Error) -> JsValue {
    let err = js_error(e.code(), &e.to_string());
    if let sealpixel_core::Error::MissingAsset(id) = &e {
        let details = js_sys::Object::new();
        let _ = js_sys::Reflect::set(&details, &"assetId".into(), &JsValue::from_str(id));
        let _ = js_sys::Reflect::set(&err, &"details".into(), &details);
    }
    err
}

fn js_error(code: &str, message: &str) -> JsValue {
    let err = js_sys::Error::new(message);
    err.set_name(code);
    err.into()
}

/// The C2PA manifest definition of `plan_json`: the actions it performs, for
/// the host's signer. `input_json` is `sealpixel_core::c2pa::DefinitionInput`.
#[wasm_bindgen(js_name = manifestDefinition)]
pub fn manifest_definition(plan_json: &str, input_json: &str) -> Result<String, JsValue> {
    let plan = RenderPlan::from_json(plan_json).map_err(core_error)?;
    let input: sealpixel_core::c2pa::DefinitionInput = serde_json::from_str(input_json)
        .map_err(|e| js_error("INVALID_REQUEST", &format!("definition input: {e}")))?;
    let definition =
        sealpixel_core::c2pa::manifest_definition(&plan, &input).map_err(core_error)?;
    Ok(definition.to_string())
}

/// Resolves stage geometry for `plan_json` on a buffer of `width` x `height`
/// and returns it as JSON. The UI uses this instead of doing any geometry math.
#[wasm_bindgen(js_name = resolveGeometry)]
pub fn resolve_geometry(plan_json: &str, width: u32, height: u32) -> Result<String, JsValue> {
    let plan = RenderPlan::from_json(plan_json).map_err(core_error)?;
    let geometry =
        pipeline::resolve_geometry(&plan, sealpixel_core::geometry::Size::new(width, height))
            .map_err(core_error)?;
    serde_json::to_string(&geometry).map_err(|e| js_error("INVALID_PLAN", &e.to_string()))
}

/// Deterministic working copy: downscales so the longer side is at most `max_side`.
/// Returns the input unchanged (copied) when it is already small enough.
#[wasm_bindgen(js_name = resizeWorkingCopy)]
pub fn resize_working_copy(
    width: u32,
    height: u32,
    data: Vec<u8>,
    max_side: u32,
) -> Result<RenderedImage, JsValue> {
    use sealpixel_core::geometry::Size;
    let img = RgbaImage::from_vec(width, height, data).map_err(core_error)?;
    let target =
        sealpixel_core::kernels::resize::working_copy_size(Size::new(width, height), max_side);
    let out = sealpixel_core::kernels::resize::resize(&img, target, None);
    Ok(RenderedImage {
        width: out.width(),
        height: out.height(),
        data: Some(out.into_vec()),
        pixel_hash: None,
    })
}
