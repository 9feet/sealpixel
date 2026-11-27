//! The render manifest: what a render was made from and the hash of what it
//! produced, so that anyone with the original can check the result later.
//!
//! Version 1. The native CLI writes it with `render --manifest` and reads it
//! with `verify`; `@sealpixel/render` writes and reads the same format. The
//! fields are public API: a field is added with a default, never renamed or
//! removed, and an incompatible change bumps `version`.
//!
//! A manifest written by TypeScript carries the edit log and, when every stage
//! runs in the core, the compiled plan. A manifest written by the native CLI
//! carries the plan only. `verify` here needs the plan; `verify` in
//! `@sealpixel/render` needs the edit log.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::codec::OutputOptions;
use crate::hash::sha256_hex;

pub const MANIFEST_VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RenderManifest {
    pub version: u32,
    pub source: ManifestSource,
    /// `{ log, index }` as the editor keeps it. Absent in a manifest the
    /// native CLI wrote.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edit_log: Option<serde_json::Value>,
    /// sha256 of `editLog` in canonical JSON, the same text `embedEditLog`
    /// stores in a file.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edit_log_hash: Option<String>,
    /// The core plan, when every stage of the render ran in the core.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plan: Option<serde_json::Value>,
    /// Names of the plugin kernels that ran outside the core, when any did.
    /// Then there is no `plan`, and only a JavaScript runtime can verify.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kernels: Option<Vec<String>>,
    /// The plugin versions the log was compiled with. Empty for a plan.
    #[serde(default)]
    pub plugins: BTreeMap<String, u32>,
    pub renderer: RendererIdentity,
    pub output: ManifestOutput,
    /// One id for this render: see [`render_hash`].
    pub render_hash: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestSource {
    /// The size after EXIF orientation, as the edit log states it.
    pub width: u32,
    pub height: u32,
    /// sha256 of the original's bytes.
    pub hash: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mime_type: Option<String>,
}

/// Which renderer produced the pixels. `binary_sha256` is the sha256 of the
/// WebAssembly binary or of the native executable, so a build that changes
/// pixels without a version change is still told apart.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RendererIdentity {
    /// `wasm` or `native`.
    pub kind: String,
    pub version: String,
    #[serde(default)]
    pub binary_sha256: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestOutput {
    /// The encoder options, in the core's form (`"format": "png"`), never
    /// with `embed`: the log is in `edit_log`.
    pub options: OutputOptions,
    /// The file holds the edit log, as `embedEditLog: true` stores it.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub embed_edit_log: bool,
    pub width: u32,
    pub height: u32,
    /// [`crate::hash::pixel_hash_hex`] of the rendered pixels, before encoding.
    pub pixel_hash: String,
    /// sha256 of the encoded bytes as the renderer wrote them.
    pub byte_hash: String,
}

/// The id of a render: a sha256 over the facts the manifest states, in a
/// fixed text form that every runtime can build with string operations
/// alone, so no canonical-JSON rules are needed to agree on it.
///
/// ```text
/// sealpixel-render/1
/// <source hash>
/// <edit log hash, or the plan hash for a manifest without a log>
/// <plugins as id@version, sorted by id, joined by ','>
/// <renderer kind> <renderer version> <binary sha256 or '-'>
/// <pixel hash>
/// <byte hash>
/// ```
///
/// `verify` does not recompute it. It checks the facts.
pub fn render_hash(
    source_hash: &str,
    edits_hash: &str,
    plugins: &BTreeMap<String, u32>,
    renderer: &RendererIdentity,
    pixel_hash: &str,
    byte_hash: &str,
) -> String {
    let plugins = plugins
        .iter()
        .map(|(id, version)| format!("{id}@{version}"))
        .collect::<Vec<_>>()
        .join(",");
    let text = format!(
        "sealpixel-render/{MANIFEST_VERSION}\n{source_hash}\n{edits_hash}\n{plugins}\n{} {} {}\n{pixel_hash}\n{byte_hash}",
        renderer.kind,
        renderer.version,
        renderer.binary_sha256.as_deref().unwrap_or("-")
    );
    sha256_hex(text.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn render_hash_is_a_fixed_text_form() {
        let renderer = RendererIdentity {
            kind: "wasm".into(),
            version: "1.0.0-rc.15".into(),
            binary_sha256: None,
        };
        let mut plugins = BTreeMap::new();
        plugins.insert("redact".to_string(), 2);
        plugins.insert("crop".to_string(), 1);
        let hash = render_hash("s", "e", &plugins, &renderer, "p", "b");
        assert_eq!(
            hash,
            sha256_hex(b"sealpixel-render/1\ns\ne\ncrop@1,redact@2\nwasm 1.0.0-rc.15 -\np\nb")
        );
    }

    #[test]
    fn a_manifest_round_trips_and_keeps_unknown_optionals_absent() {
        let manifest = RenderManifest {
            version: MANIFEST_VERSION,
            source: ManifestSource {
                width: 2,
                height: 1,
                hash: "s".into(),
                mime_type: Some("image/png".into()),
            },
            edit_log: None,
            edit_log_hash: None,
            plan: Some(serde_json::json!({"version": 1})),
            kernels: None,
            plugins: BTreeMap::new(),
            renderer: RendererIdentity {
                kind: "native".into(),
                version: "1.0.0-rc.15".into(),
                binary_sha256: Some("b".into()),
            },
            output: ManifestOutput {
                options: OutputOptions::png(),
                embed_edit_log: false,
                width: 2,
                height: 1,
                pixel_hash: "p".into(),
                byte_hash: "y".into(),
            },
            render_hash: "r".into(),
        };
        let json = serde_json::to_string(&manifest).unwrap();
        assert!(!json.contains("editLog"), "{json}");
        assert!(json.contains("\"binarySha256\":\"b\""), "{json}");
        let back: RenderManifest = serde_json::from_str(&json).unwrap();
        assert_eq!(back, manifest);
    }
}
