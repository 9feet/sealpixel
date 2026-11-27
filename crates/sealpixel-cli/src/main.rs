//! `sealpixel` native CLI. Runs the same `sealpixel-core` code the wasm build ships,
//! so its output hashes are the reference for every other runtime.
//!
//! Edit logs are compiled to plans by the TypeScript side; this binary works
//! on `RenderPlan` JSON. The JS CLI (`@sealpixel/core`, M2) accepts edit logs and
//! delegates to the same wasm.

use std::process::ExitCode;
use std::time::Instant;

use std::collections::BTreeMap;

use sealpixel_core::codec::{self, OutputOptions};
use sealpixel_core::geometry::Size;
use sealpixel_core::hash::{pixel_hash_hex, sha256_hex};
use sealpixel_core::manifest::{
    self, ManifestOutput, ManifestSource, RenderManifest, RendererIdentity, MANIFEST_VERSION,
};
use sealpixel_core::{pipeline, AssetTable, RenderPlan};

const USAGE: &str = "\
sealpixel <command> [args]

Commands:
  render <src> <plan.json> <out> [--output <json>] [--stages <n>] [--asset <id>=<path>]... [--manifest <file>] [--c2pa <file>] [--timings]
      Decode <src>, run the plan, encode to <out>. The format is taken from
      the extension of <out>, with the default options, unless --output
      supplies OutputOptions JSON. The decoded image must be the plan's
      source at its bufferScale.
      --stages <n> runs only the first n stages (time-travel).
      --asset loads a font or image the plan refers to by id.
      --manifest writes the render manifest: the source hash, the plan,
      this renderer's identity and the pixel hash of the result.
      --c2pa writes the C2PA manifest definition: the plan's actions in the
      C2PA vocabulary, for the host's signer (c2patool --manifest).
      --timings prints the decode, render and encode times in milliseconds
      as one JSON object on stderr.
      Prints the sha256 of the written bytes.
  verify <manifest.json> --source <original> [--output <file>] [--asset <id>=<path>]...
      Render the manifest's plan on <original> again and compare: the
      source hash, the pixel hash and, with --output, the pixels of that
      file. Prints one line per check and VERIFIED or NOT VERIFIED; exits
      1 when not verified. A manifest without a plan (a render that ran a
      plugin's JavaScript kernel) needs @sealpixel/render to verify.
  geometry <plan.json> <width> <height>
      Print the stage geometry for a buffer of the given size as JSON.
  plan <plan.json>
      Validate and print the plan in canonical JSON.
  decode <src>
      Print width, height, format and EXIF orientation of an image.
  extract-log <image>
      Print the edit log embedded in a PNG, JPEG or WebP, or exit 1 if none.
  hash <file>
      Print the sha256 of a file.
  version
      Print the core version.";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("error: {message}");
            ExitCode::FAILURE
        }
    }
}

fn run(args: &[String]) -> Result<(), String> {
    let (command, rest) = args.split_first().ok_or(USAGE)?;
    match command.as_str() {
        "render" => render(rest),
        "verify" => verify(rest),
        "geometry" => geometry(rest),
        "plan" => plan(rest),
        "decode" => decode(rest),
        "extract-log" => {
            let path = rest.first().ok_or("extract-log <image>")?;
            match codec::embedded::read(&read(path)?).map_err(|e| e.to_string())? {
                Some(text) => {
                    println!("{text}");
                    Ok(())
                }
                None => Err(format!("{path}: no embedded edit log")),
            }
        }
        "hash" => {
            let path = rest.first().ok_or("hash <file>")?;
            println!("{}", sha256_hex(&read(path)?));
            Ok(())
        }
        "version" => {
            println!("{}", sealpixel_core::VERSION);
            Ok(())
        }
        "--help" | "-h" | "help" => {
            println!("{USAGE}");
            Ok(())
        }
        other => Err(format!("unknown command '{other}'\n\n{USAGE}")),
    }
}

fn render(args: &[String]) -> Result<(), String> {
    let (src, plan_path, out) = match args {
        [a, b, c, ..] => (a, b, c),
        _ => {
            return Err(
                "render <src> <plan.json> <out> [--output <json>] [--stages <n>] [--asset <id>=<path>]... [--manifest <file>] [--c2pa <file>] [--timings]"
                    .into(),
            )
        }
    };
    let mut output_json: Option<String> = None;
    let mut stages: Option<usize> = None;
    let mut assets = AssetTable::new();
    let mut timings = false;
    let mut manifest_path: Option<String> = None;
    let mut c2pa_path: Option<String> = None;
    let mut i = 3;
    while i < args.len() {
        match args[i].as_str() {
            "--asset" => {
                let spec = args.get(i + 1).ok_or("--asset needs <id>=<path>")?;
                let (id, path) = spec.split_once('=').ok_or("--asset needs <id>=<path>")?;
                assets.put(id, read(path)?);
                i += 2;
            }
            "--output" => {
                output_json = Some(args.get(i + 1).ok_or("--output needs a value")?.clone());
                i += 2;
            }
            "--manifest" => {
                manifest_path = Some(args.get(i + 1).ok_or("--manifest needs a path")?.clone());
                i += 2;
            }
            "--c2pa" => {
                c2pa_path = Some(args.get(i + 1).ok_or("--c2pa needs a path")?.clone());
                i += 2;
            }
            "--timings" => {
                timings = true;
                i += 1;
            }
            "--stages" => {
                stages = Some(
                    args.get(i + 1)
                        .ok_or("--stages needs a value")?
                        .parse()
                        .map_err(|_| "--stages must be a number")?,
                );
                i += 2;
            }
            other => return Err(format!("unknown flag '{other}'")),
        }
    }

    let input = read(src)?;
    let started = Instant::now();
    let decoded = codec::decode(&input).map_err(|e| e.to_string())?;
    let decode_ms = ms(started);
    let mut plan = RenderPlan::from_json(&read_text(plan_path)?).map_err(|e| e.to_string())?;
    if let Some(n) = stages {
        plan.stages.truncate(n);
    }
    let options = output_options(out, output_json.as_deref())?;
    // Only a manifest needs them, and the hash reads the whole file.
    let source = manifest_path.as_ref().map(|_| ManifestSource {
        width: decoded.image.width(),
        height: decoded.image.height(),
        hash: sha256_hex(&input),
        mime_type: Some(decoded.format.mime_type().to_string()),
    });
    let started = Instant::now();
    let rendered =
        pipeline::execute_with_assets(&plan, decoded.image, &assets).map_err(|e| e.to_string())?;
    let render_ms = ms(started);
    let started = Instant::now();
    let bytes = codec::encode_with(&rendered, &options, decoded.icc.as_deref())
        .map_err(|e| e.to_string())?;
    let encode_ms = ms(started);
    if timings {
        eprintln!(
            "{{\"decode\":{decode_ms:.1},\"render\":{render_ms:.1},\"encode\":{encode_ms:.1}}}"
        );
    }
    std::fs::write(out, &bytes).map_err(|e| format!("{out}: {e}"))?;
    if let (Some(path), Some(source)) = (manifest_path, source) {
        let pixel_hash = pixel_hash_hex(&rendered);
        let byte_hash = sha256_hex(&bytes);
        let renderer = identity();
        let plan_json = plan.to_json();
        let render_hash = manifest::render_hash(
            &source.hash,
            &sha256_hex(plan_json.as_bytes()),
            &BTreeMap::new(),
            &renderer,
            &pixel_hash,
            &byte_hash,
        );
        let manifest = RenderManifest {
            version: MANIFEST_VERSION,
            source,
            edit_log: None,
            edit_log_hash: None,
            plan: Some(serde_json::to_value(&plan).map_err(|e| e.to_string())?),
            kernels: None,
            plugins: BTreeMap::new(),
            renderer,
            output: ManifestOutput {
                embed_edit_log: options.embed.is_some(),
                options: OutputOptions {
                    embed: None,
                    ..options
                },
                width: rendered.width(),
                height: rendered.height(),
                pixel_hash,
                byte_hash,
            },
            render_hash,
        };
        let mut text = serde_json::to_string_pretty(&manifest).map_err(|e| e.to_string())?;
        text.push('\n');
        std::fs::write(&path, text).map_err(|e| format!("{path}: {e}"))?;
    }
    if let Some(path) = c2pa_path {
        let this = identity();
        let input = sealpixel_core::c2pa::DefinitionInput {
            title: Some(file_name(out)),
            software_agent: Some(sealpixel_core::c2pa::SoftwareAgent {
                name: "sealpixel".into(),
                version: Some(this.version),
            }),
            ..Default::default()
        };
        let definition =
            sealpixel_core::c2pa::manifest_definition(&plan, &input).map_err(|e| e.to_string())?;
        let mut text = serde_json::to_string_pretty(&definition).map_err(|e| e.to_string())?;
        text.push('\n');
        std::fs::write(&path, text).map_err(|e| format!("{path}: {e}"))?;
    }
    println!("{}", sha256_hex(&bytes));
    Ok(())
}

fn file_name(path: &str) -> String {
    std::path::Path::new(path)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.to_string())
}

/// This build, as a manifest names it: the crate version and the sha256 of
/// the executable, so two builds of one version that differ are told apart.
fn identity() -> RendererIdentity {
    let binary_sha256 = std::env::current_exe()
        .ok()
        .and_then(|path| std::fs::read(path).ok())
        .map(|bytes| sha256_hex(&bytes));
    RendererIdentity {
        kind: "native".into(),
        version: sealpixel_core::VERSION.into(),
        binary_sha256,
    }
}

const VERIFY_USAGE: &str =
    "verify <manifest.json> --source <original> [--output <file>] [--asset <id>=<path>]...";

fn verify(args: &[String]) -> Result<(), String> {
    let manifest_path = args.first().ok_or(VERIFY_USAGE)?;
    let mut source_path: Option<String> = None;
    let mut output_path: Option<String> = None;
    let mut assets = AssetTable::new();
    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--source" => {
                source_path = Some(args.get(i + 1).ok_or("--source needs a path")?.clone());
                i += 2;
            }
            "--output" => {
                output_path = Some(args.get(i + 1).ok_or("--output needs a path")?.clone());
                i += 2;
            }
            "--asset" => {
                let spec = args.get(i + 1).ok_or("--asset needs <id>=<path>")?;
                let (id, path) = spec.split_once('=').ok_or("--asset needs <id>=<path>")?;
                assets.put(id, read(path)?);
                i += 2;
            }
            other => return Err(format!("unknown flag '{other}'\n\n{VERIFY_USAGE}")),
        }
    }
    let source_path = source_path.ok_or(VERIFY_USAGE)?;
    let manifest: RenderManifest = serde_json::from_str(&read_text(manifest_path)?)
        .map_err(|e| format!("{manifest_path}: {e}"))?;
    if manifest.version != MANIFEST_VERSION {
        return Err(format!(
            "{manifest_path}: manifest version {} is not supported (this build reads {MANIFEST_VERSION})",
            manifest.version
        ));
    }
    let plan_value = match (&manifest.plan, &manifest.kernels) {
        (Some(plan), _) => plan,
        (None, Some(kernels)) if !kernels.is_empty() => {
            return Err(format!(
                "{manifest_path}: no core plan, the render ran the plugin kernels {} outside the core; verify it with @sealpixel/render",
                kernels.join(", ")
            ))
        }
        (None, _) => return Err(format!("{manifest_path}: no plan")),
    };
    let plan: RenderPlan = serde_json::from_value(plan_value.clone())
        .map_err(|e| format!("{manifest_path}: plan: {e}"))?;
    plan.validate().map_err(|e| e.to_string())?;

    let mut failed = 0usize;
    let mut check = |name: &str, ok: bool, detail: String| {
        println!("{} {name:<9} {detail}", if ok { '✓' } else { '✗' });
        if !ok {
            failed += 1;
        }
    };

    let original = read(&source_path)?;
    let source_hash = sha256_hex(&original);
    let decoded = codec::decode(&original).map_err(|e| e.to_string())?;
    let size_ok = decoded.image.width() == manifest.source.width
        && decoded.image.height() == manifest.source.height;
    check(
        "source",
        source_hash == manifest.source.hash && size_ok,
        if source_hash != manifest.source.hash {
            format!(
                "sha256 differs: manifest {}, file {source_hash}",
                manifest.source.hash
            )
        } else if !size_ok {
            format!(
                "size differs: manifest {} x {}, file {} x {}",
                manifest.source.width,
                manifest.source.height,
                decoded.image.width(),
                decoded.image.height()
            )
        } else {
            format!(
                "sha256 {source_hash}, {} x {}",
                decoded.image.width(),
                decoded.image.height()
            )
        },
    );

    let this = identity();
    // Two builds are the same only when both hashes are known and equal; a
    // missing hash is never a match. A different build that reproduces the
    // pixels is still a verified render, so this line informs and never
    // fails the verdict.
    let same_build = this.binary_sha256.is_some() && this == manifest.renderer;
    println!(
        "{} renderer  {}",
        if same_build { '✓' } else { '≠' },
        if same_build {
            format!("{} {}, same build", this.kind, this.version)
        } else if this.binary_sha256.is_none() || manifest.renderer.binary_sha256.is_none() {
            format!(
                "manifest {} {}, this build {} {}, a binary hash is unknown",
                manifest.renderer.kind, manifest.renderer.version, this.kind, this.version
            )
        } else {
            format!(
                "manifest {} {} {}, this build {} {} {}",
                manifest.renderer.kind,
                manifest.renderer.version,
                manifest.renderer.binary_sha256.as_deref().unwrap_or("-"),
                this.kind,
                this.version,
                this.binary_sha256.as_deref().unwrap_or("-")
            )
        }
    );

    let rendered = if size_ok {
        Some(
            pipeline::execute_with_assets(&plan, decoded.image, &assets)
                .map_err(|e| e.to_string())?,
        )
    } else {
        None
    };
    let pixel_hash = rendered.as_ref().map(pixel_hash_hex);
    check(
        "pixels",
        pixel_hash.as_deref() == Some(manifest.output.pixel_hash.as_str()),
        match &pixel_hash {
            Some(hash) if *hash == manifest.output.pixel_hash => format!("sha256 {hash}"),
            Some(hash) => format!(
                "differ: manifest {}, render {hash}",
                manifest.output.pixel_hash
            ),
            None => "not rendered, the source has another size".into(),
        },
    );

    if let (Some(path), Some(rendered)) = (&output_path, &rendered) {
        let file = read(path)?;
        // Encoded without the embedded log, which the native CLI cannot
        // reproduce byte for byte and which changes no pixel.
        let ours = codec::encode_with(rendered, &manifest.output.options, decoded.icc.as_deref())
            .map_err(|e| e.to_string())?;
        let bytes_identical = sha256_hex(&file) == manifest.output.byte_hash;
        // Compare what a viewer sees: both files decoded. A lossy encoder
        // changes pixels, so the file is held against the same encoding of
        // the same render, never against the raw pixels.
        let file_pixels = codec::decode(&file).map(|d| pixel_hash_hex(&d.image));
        let our_pixels = pixel_hash_hex(&codec::decode(&ours).map_err(|e| e.to_string())?.image);
        let pixels_identical = file_pixels.as_ref().ok() == Some(&our_pixels);
        check(
            "output",
            pixels_identical,
            match (&file_pixels, pixels_identical, bytes_identical) {
                (Err(e), _, _) => format!("does not decode: {e}"),
                (_, true, true) => "pixels identical, bytes identical".into(),
                (_, true, false) => {
                    "pixels identical, bytes differ (metadata or a signature added after the render)"
                        .into()
                }
                (_, false, _) => "pixels differ".into(),
            },
        );
    }

    if failed == 0 {
        println!("VERIFIED");
        Ok(())
    } else {
        println!("NOT VERIFIED");
        Err(format!("{failed} check(s) failed"))
    }
}

fn geometry(args: &[String]) -> Result<(), String> {
    let (plan_path, w, h) = match args {
        [a, b, c] => (a, b, c),
        _ => return Err("geometry <plan.json> <width> <height>".into()),
    };
    let plan = RenderPlan::from_json(&read_text(plan_path)?).map_err(|e| e.to_string())?;
    let size = Size::new(
        w.parse().map_err(|_| "width must be a number")?,
        h.parse().map_err(|_| "height must be a number")?,
    );
    let g = pipeline::resolve_geometry(&plan, size).map_err(|e| e.to_string())?;
    println!("{}", serde_json::to_string(&g).map_err(|e| e.to_string())?);
    Ok(())
}

fn plan(args: &[String]) -> Result<(), String> {
    let path = args.first().ok_or("plan <plan.json>")?;
    let plan = RenderPlan::from_json(&read_text(path)?).map_err(|e| e.to_string())?;
    println!("{}", plan.to_json());
    Ok(())
}

fn decode(args: &[String]) -> Result<(), String> {
    let path = args.first().ok_or("decode <src>")?;
    let d = codec::decode(&read(path)?).map_err(|e| e.to_string())?;
    println!(
        "{{\"width\":{},\"height\":{},\"mimeType\":\"{}\",\"orientation\":{}}}",
        d.image.width(),
        d.image.height(),
        d.format.mime_type(),
        d.orientation as u8
    );
    Ok(())
}

/// `--output` when given, otherwise the format of `out`'s extension with the
/// defaults every other runtime applies to `{"format": ...}`.
fn output_options(out: &str, json: Option<&str>) -> Result<OutputOptions, String> {
    match json {
        Some(json) => OutputOptions::from_json(json).map_err(|e| e.to_string()),
        None => Ok(OutputOptions::for_format(format_from_extension(out)?)),
    }
}

fn format_from_extension(path: &str) -> Result<codec::Format, String> {
    let ext = path.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    match ext.as_str() {
        "png" => Ok(codec::Format::Png),
        "jpg" | "jpeg" => Ok(codec::Format::Jpeg),
        "webp" => Ok(codec::Format::Webp),
        other => Err(format!(
            "cannot infer output format from extension '.{other}'; pass --output"
        )),
    }
}

fn ms(since: Instant) -> f64 {
    since.elapsed().as_secs_f64() * 1000.0
}

fn read(path: &str) -> Result<Vec<u8>, String> {
    std::fs::read(path).map_err(|e| format!("{path}: {e}"))
}

fn read_text(path: &str) -> Result<String, String> {
    std::fs::read_to_string(path).map_err(|e| format!("{path}: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inferred_output_uses_the_serde_defaults() {
        for (out, json) in [
            ("a.jpg", r#"{"format":"jpeg"}"#),
            ("a.JPEG", r#"{"format":"jpeg"}"#),
            ("a.png", r#"{"format":"png"}"#),
            ("a.webp", r#"{"format":"webp"}"#),
        ] {
            assert_eq!(
                output_options(out, None).unwrap(),
                OutputOptions::from_json(json).unwrap(),
                "{out}"
            );
        }
    }
}
