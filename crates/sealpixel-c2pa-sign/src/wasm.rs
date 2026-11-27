//! The module's exports. Compiled for wasm32 only: c2pa-rs wants a `Send`
//! signer on every other target, and the JavaScript signer is not one.

use std::io::Cursor;

use async_trait::async_trait;
use c2pa::{AsyncSigner, Builder, BuilderIntent, Context, ManifestDefinition, Reader, SigningAlg};
use serde::Deserialize;
use wasm_bindgen::prelude::*;

/// The host's signer: `sign(bytes: Uint8Array) => Promise<Uint8Array>`
/// returns the raw signature over the bytes it is given, in the form COSE
/// wants for the algorithm (for ES256 the fixed-width `r || s`).
struct JsSigner {
    sign: js_sys::Function,
    certs: Vec<Vec<u8>>,
    alg: SigningAlg,
    reserve_size: usize,
    tsa_url: Option<String>,
}

#[async_trait(?Send)]
impl AsyncSigner for JsSigner {
    async fn sign(&self, data: Vec<u8>) -> c2pa::Result<Vec<u8>> {
        let arg = js_sys::Uint8Array::from(data.as_slice());
        let promise = self.sign.call1(&JsValue::NULL, &arg).map_err(|e| {
            c2pa::Error::OtherError(format!("the signer threw: {}", describe(&e)).into())
        })?;
        let value = wasm_bindgen_futures::JsFuture::from(js_sys::Promise::resolve(&promise))
            .await
            .map_err(|e| {
                c2pa::Error::OtherError(format!("the signer rejected: {}", describe(&e)).into())
            })?;
        if !value.is_instance_of::<js_sys::Uint8Array>() {
            return Err(c2pa::Error::OtherError(
                "the signer must resolve to a Uint8Array".into(),
            ));
        }
        Ok(js_sys::Uint8Array::new(&value).to_vec())
    }

    fn alg(&self) -> SigningAlg {
        self.alg
    }

    fn certs(&self) -> c2pa::Result<Vec<Vec<u8>>> {
        Ok(self.certs.clone())
    }

    fn reserve_size(&self) -> usize {
        self.reserve_size
    }

    fn time_authority_url(&self) -> Option<String> {
        self.tsa_url.clone()
    }
}

fn describe(e: &JsValue) -> String {
    e.as_string()
        .or_else(|| {
            js_sys::Reflect::get(e, &"message".into())
                .ok()
                .and_then(|m| m.as_string())
        })
        .unwrap_or_else(|| format!("{e:?}"))
}

/// What `sign` takes beside the bytes, as JSON from the TypeScript side.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SignOptions {
    /// `es256`, `es384`, `es512`, `ps256`, `ps384`, `ps512` or `ed25519`.
    alg: String,
    /// Bytes to reserve for the signature; the default fits every algorithm
    /// with a timestamp.
    #[serde(default)]
    reserve_size: Option<usize>,
    #[serde(default)]
    timestamp_authority: Option<String>,
    /// Validate the manifest after signing, as c2pa-rs does by default. Off
    /// where the host validates anyway: it costs a pass over the file.
    #[serde(default = "yes")]
    verify_after_sign: bool,
    /// The parent's format, when a parent is given.
    #[serde(default)]
    parent_format: Option<String>,
    #[serde(default)]
    parent_title: Option<String>,
}

fn yes() -> bool {
    true
}

fn js_error(code: &str, message: &str) -> JsValue {
    let err = js_sys::Error::new(message);
    err.set_name(code);
    err.into()
}

fn c2pa_error(e: c2pa::Error) -> JsValue {
    js_error("C2PA", &e.to_string())
}

/// Signs `definition_json` into `image` and returns the new file.
///
/// `certs_der` is an Array of DER Uint8Arrays, end-entity first; `signer`
/// the host's function; `parent` the original's bytes, attached as the
/// `parentOf` ingredient the definition's actions refer to. The parent is
/// required: with the Edit intent and no parent, c2pa-rs would take the
/// rendered file for its own original.
#[wasm_bindgen]
pub async fn sign(
    image: Vec<u8>,
    format: String,
    definition_json: String,
    parent: Vec<u8>,
    certs_der: js_sys::Array,
    signer: js_sys::Function,
    options_json: String,
) -> Result<Vec<u8>, JsValue> {
    let options: SignOptions = serde_json::from_str(&options_json)
        .map_err(|e| js_error("INVALID_REQUEST", &format!("sign options: {e}")))?;
    let alg: SigningAlg = options.alg.parse().map_err(|_| {
        js_error(
            "INVALID_REQUEST",
            &format!("unknown signing algorithm {}", options.alg),
        )
    })?;
    let definition: ManifestDefinition = serde_json::from_str(&definition_json)
        .map_err(|e| js_error("INVALID_REQUEST", &format!("manifest definition: {e}")))?;
    let certs: Vec<Vec<u8>> = certs_der
        .iter()
        .map(|c| js_sys::Uint8Array::new(&c).to_vec())
        .collect();
    if certs.is_empty() {
        return Err(js_error("INVALID_REQUEST", "the signer has no certificate"));
    }
    if parent.is_empty() {
        return Err(js_error(
            "INVALID_REQUEST",
            "the parent, the original the log was rendered from, is required",
        ));
    }
    let parent_format = options
        .parent_format
        .clone()
        .ok_or_else(|| js_error("INVALID_REQUEST", "the parent's format is required"))?;
    let js_signer = JsSigner {
        sign: signer,
        certs,
        alg,
        reserve_size: options.reserve_size.unwrap_or(
            20_000
                + if options.timestamp_authority.is_some() {
                    10_000
                } else {
                    0
                },
        ),
        tsa_url: options.timestamp_authority,
    };
    let context = Context::new()
        .with_settings(serde_json::json!({
            "verify": { "verify_after_sign": options.verify_after_sign }
        }))
        .map_err(c2pa_error)?;
    let mut builder = Builder::from_context(context)
        .with_definition(definition)
        .map_err(c2pa_error)?;
    // An edit of an existing asset: with the parent attached, the Builder adds
    // `c2pa.opened` for it, which the actions list from the definition does
    // not carry and the validator demands first.
    builder.set_intent(BuilderIntent::Edit);
    let mut ingredient = serde_json::json!({ "relationship": "parentOf" });
    if let Some(title) = &options.parent_title {
        ingredient["title"] = serde_json::json!(title);
    }
    builder
        .add_ingredient_from_stream(
            ingredient.to_string(),
            &parent_format,
            &mut Cursor::new(parent),
        )
        .map_err(c2pa_error)?;
    let mut source = Cursor::new(image);
    let mut dest = Cursor::new(Vec::new());
    builder
        .sign_async(&js_signer, &format, &mut source, &mut dest)
        .await
        .map_err(c2pa_error)?;
    Ok(dest.into_inner())
}

/// Reads the manifest store of `image` and returns the report as JSON: the
/// manifests, the active one, the validation state and results. An empty
/// string when the file carries no manifest store at all. A file that only
/// points at a remote manifest is a `REMOTE_MANIFEST` error naming the URL:
/// this module is built without `fetch_remote_manifests` and reads nothing
/// over the network.
#[wasm_bindgen]
pub fn read(image: Vec<u8>, format: String) -> Result<String, JsValue> {
    match Reader::from_context(Context::new()).with_stream(&format, Cursor::new(image)) {
        Ok(reader) => Ok(reader.json()),
        Err(c2pa::Error::JumbfNotFound) => Ok(String::new()),
        Err(c2pa::Error::RemoteManifestUrl(url)) => Err(js_error(
            "REMOTE_MANIFEST",
            &format!("the file carries no manifest store, only a reference to {url}; this module reads embedded manifests only"),
        )),
        Err(e) => Err(c2pa_error(e)),
    }
}

/// The c2pa-rs version compiled in.
#[wasm_bindgen(js_name = c2paVersion)]
pub fn c2pa_version() -> String {
    c2pa::VERSION.to_string()
}
