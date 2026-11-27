//! `render --manifest` and `verify`, end to end through the binary.

use std::path::{Path, PathBuf};
use std::process::Command;

fn fixtures() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures")
}

fn cli() -> Command {
    Command::new(env!("CARGO_BIN_EXE_sealpixel"))
}

/// One directory per test: the tests run in parallel and must not share files.
fn tmp(test: &str, name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("sealpixel-verify-{}-{test}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    dir.join(name)
}

const PLAN: &str = r#"{"version":1,"source":{"width":120,"height":80},"bufferScale":1,"stages":[{"kind":"color","brightness":0.1},{"kind":"crop","rect":{"x":0.1,"y":0.1,"width":0.8,"height":0.8}}]}"#;

fn render_with_manifest(test: &str, out: &str) -> (PathBuf, PathBuf, PathBuf) {
    let source = fixtures().join("images/landscape-120x80.png");
    let plan = tmp(test, "plan.json");
    std::fs::write(&plan, PLAN).unwrap();
    let out = tmp(test, out);
    let manifest = tmp(test, "render.json");
    let status = cli()
        .args(["render"])
        .arg(&source)
        .arg(&plan)
        .arg(&out)
        .arg("--manifest")
        .arg(&manifest)
        .status()
        .unwrap();
    assert!(status.success());
    (source, out, manifest)
}

fn verify(manifest: &Path, source: &Path, output: Option<&Path>) -> (bool, String) {
    let mut cmd = cli();
    cmd.arg("verify").arg(manifest).arg("--source").arg(source);
    if let Some(output) = output {
        cmd.arg("--output").arg(output);
    }
    let out = cmd.output().unwrap();
    let text = String::from_utf8(out.stdout).unwrap();
    (out.status.success(), text)
}

#[test]
fn a_render_verifies_against_its_manifest_and_its_output() {
    let (source, out, manifest) = render_with_manifest("round-trip", "out.png");
    let json: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(&manifest).unwrap()).unwrap();
    assert_eq!(json["version"], 1);
    assert_eq!(json["source"]["width"], 120);
    assert_eq!(json["renderer"]["kind"], "native");
    assert_eq!(json["renderer"]["version"], sealpixel_core::VERSION);
    assert_eq!(json["renderer"]["binarySha256"].as_str().unwrap().len(), 64);
    assert_eq!(json["output"]["width"], 96);
    assert!(json["plan"].is_object());
    assert!(json.get("editLog").is_none());

    let (ok, text) = verify(&manifest, &source, Some(&out));
    assert!(ok, "{text}");
    assert!(text.contains("✓ source"), "{text}");
    assert!(text.contains("✓ renderer"), "{text}");
    assert!(text.contains("✓ pixels"), "{text}");
    assert!(
        text.contains("✓ output    pixels identical, bytes identical"),
        "{text}"
    );
    assert!(text.ends_with("VERIFIED\n"), "{text}");
}

#[test]
fn metadata_added_after_the_render_keeps_the_pixels_verified() {
    let (source, out, manifest) = render_with_manifest("metadata", "out.jpg");
    // A COM segment right after SOI, as a signer or a tagger would insert
    // its own data: the bytes change, the pixels do not.
    let mut bytes = std::fs::read(&out).unwrap();
    let mut tagged = bytes[..2].to_vec();
    tagged.extend_from_slice(&[
        0xff, 0xfe, 0x00, 0x0b, b's', b'i', b'g', b'n', b'e', b'd', b'!', b'!', b'!',
    ]);
    tagged.extend_from_slice(&bytes[2..]);
    bytes = tagged;
    let signed = tmp("metadata", "signed.jpg");
    std::fs::write(&signed, &bytes).unwrap();
    let (ok, text) = verify(&manifest, &source, Some(&signed));
    assert!(ok, "{text}");
    assert!(
        text.contains("✓ output    pixels identical, bytes differ"),
        "{text}"
    );
}

#[test]
fn a_changed_source_or_output_is_not_verified() {
    let (source, out, manifest) = render_with_manifest("changed", "out.png");
    let other = fixtures().join("images/landscape-120x80.jpg");
    let (ok, text) = verify(&manifest, &other, None);
    assert!(!ok, "{text}");
    assert!(text.contains("✗ source"), "{text}");
    assert!(text.ends_with("NOT VERIFIED\n"), "{text}");

    let (ok, text) = verify(&manifest, &source, Some(&other));
    assert!(!ok, "{text}");
    assert!(text.contains("✗ output    pixels differ"), "{text}");
    let _ = out;
}

#[test]
fn a_manifest_that_ran_a_kernel_outside_the_core_is_refused_with_a_reason() {
    let (source, _out, manifest) = render_with_manifest("kernel", "out.png");
    let mut json: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(&manifest).unwrap()).unwrap();
    json.as_object_mut().unwrap().remove("plan");
    json["kernels"] = serde_json::json!(["acme.invert"]);
    let kernel_manifest = tmp("kernel", "kernel.json");
    std::fs::write(&kernel_manifest, json.to_string()).unwrap();
    let out = cli()
        .arg("verify")
        .arg(&kernel_manifest)
        .arg("--source")
        .arg(&source)
        .output()
        .unwrap();
    assert!(!out.status.success());
    let err = String::from_utf8(out.stderr).unwrap();
    assert!(
        err.contains("acme.invert") && err.contains("@sealpixel/render"),
        "{err}"
    );
}
