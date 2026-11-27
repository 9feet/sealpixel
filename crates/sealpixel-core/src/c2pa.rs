//! The C2PA manifest definition of a render: the actions a plan performs, in
//! the vocabulary of the C2PA 2.2 specification, as JSON that `c2patool
//! --manifest` and the c2pa-rs `Builder` accept as it is.
//!
//! Sealpixel does not sign. The host's product is the claim generator and
//! attaches the original as the `parentOf` ingredient; this module names what
//! happened to its pixels, and which software did it. The definition carries
//! no `claim_generator_info`, no ingredient data and no signature.
//!
//! Rules:
//! - It reads the plan, which is the folded document: an operation that was
//!   undone or removed is not here.
//! - A redact region is in the source's `image` space. A C2PA region refers to
//!   the signed asset, the output, so it passes through the crop stage's
//!   transform and is clipped to the frame. Percent coordinates make the
//!   resize stage a no-op.
//! - Every action carries a `digitalSourceType`, `humanEdits` unless the host
//!   says otherwise per stage kind.
//! - A stage from a plugin kernel outside the core is `c2pa.edited` with the
//!   plugin's name, so `allActionsIncluded` stays true. The geometry assumes
//!   the kernel keeps the buffer's size; a kernel that changes it moves the
//!   regions of the stages after it.
//! - Never `c2pa.redacted` (assertions removed from a manifest) and never
//!   `c2pa.watermarked` (an invisible soft-binding watermark).
//! - The list does not open itself. The host attaches the original as the
//!   `parentOf` ingredient, and the Builder adds `c2pa.opened` for it, tied to
//!   that ingredient, which the validator demands (`auto_opened_action`).
//! - A placed sticker or image watermark is `c2pa.edited` with the asset's
//!   name: `c2pa.placed` must point at a `componentOf` ingredient with the
//!   asset's bytes, which only the signer holds. The host may attach them and
//!   turn these into `c2pa.placed`; the definition signs as it is without.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::geometry::{self, Affine, Size, StageGeometry};
use crate::plan::{CropStage, RedactMode, Region, RenderPlan, Shape, Stage, WatermarkSource};

/// IPTC's term for an edit a person made. `minorHumanEdits` was retired on
/// 2024-09-17.
pub const HUMAN_EDITS: &str = "http://cv.iptc.org/newscodes/digitalsourcetype/humanEdits";

/// What the host knows and the plan does not.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DefinitionInput {
    /// The title of the signed asset. Absent: the Builder's default.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    /// The renderer, recorded as the `softwareAgent` of every action.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub software_agent: Option<SoftwareAgent>,
    /// The default `digitalSourceType`. Absent: [`HUMAN_EDITS`].
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub digital_source_type: Option<String>,
    /// Overrides by plugin name (`redact`, `annotate`, `crop`, `fill`,
    /// `finetune`, `filter`, `sticker`, `frame`, `watermark`, `resize`, or a
    /// kernel's name) or by stage kind (`color` covers finetune and filter),
    /// for stages the host configured rather than a person chose, such as a
    /// resize from `initialOps`: the conformance rubric calls those
    /// `algorithmicallyEnhanced`.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub digital_source_type_by_stage: BTreeMap<String, String>,
    /// Stages that ran outside the core, with their order among the stages.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub kernels: Vec<KernelStage>,
    /// Titles of the assets the plan places, by asset id, for the descriptions.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub assets: BTreeMap<String, AssetRef>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SoftwareAgent {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct KernelStage {
    pub name: String,
    pub order: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AssetRef {
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub format: Option<String>,
}

/// The order the plugins give their stages. The kernels of other plugins
/// carry their own order and sort among these.
/// Finetune is 450 and filter 460 on one `color` stage, crop 400 and fill 410
/// on one `crop` stage; the two merged plugins keep their own order.
fn stage_order(stage: &Stage) -> u32 {
    match stage {
        Stage::Redact(_) => 200,
        Stage::Annotate(_) => 300,
        Stage::Crop(_) => 400,
        Stage::Color(_) => 450,
        Stage::Sticker(_) => 500,
        Stage::Frame(_) => 600,
        Stage::Watermark(_) => 700,
        Stage::Resize(_) => 800,
    }
}

/// Builds the manifest definition for `plan`. The plan is validated first;
/// the geometry it implies is what maps regions into the output.
pub fn manifest_definition(plan: &RenderPlan, input: &DefinitionInput) -> crate::Result<Value> {
    plan.validate()?;
    let logical = Size::new(plan.source.width, plan.source.height);
    let geometry = geometry::resolve(plan, logical)?;
    let crop = plan
        .stages
        .iter()
        .zip(geometry.stages.iter())
        .find_map(|(stage, g)| match stage {
            Stage::Crop(_) => Some(g),
            _ => None,
        });
    // A resize with `cover` cuts the frame too: the source rectangle it scales
    // into the output.
    let cover = geometry
        .stages
        .iter()
        .find_map(|g| g.crop_rect.filter(|_| g.name == "resize"));
    // The override for a plugin's name first, then for the stage kind it
    // shares with another plugin (`finetune` and `filter` on `color`, `fill`
    // on `crop`), then the default.
    let dst = |plugin: &str, stage: &str| -> String {
        input
            .digital_source_type_by_stage
            .get(plugin)
            .or_else(|| input.digital_source_type_by_stage.get(stage))
            .or(input.digital_source_type.as_ref())
            .cloned()
            .unwrap_or_else(|| HUMAN_EDITS.to_string())
    };
    let agent = input.software_agent.as_ref().map(|a| {
        let mut v = json!({ "name": a.name });
        if let Some(version) = &a.version {
            v["version"] = json!(version);
        }
        v
    });

    // (order, action), sorted stably by order at the end.
    let mut actions: Vec<(u32, Value)> = Vec::new();
    let mut push = |order: u32, mut action: Value| {
        if agent.is_some() {
            action["softwareAgentIndex"] = json!(0);
        }
        actions.push((order, action));
    };

    for (stage, g) in plan.stages.iter().zip(geometry.stages.iter()) {
        let order = stage_order(stage);
        let kind = stage.name();
        match stage {
            Stage::Redact(r) => {
                for redaction in &r.regions {
                    let mode = match redaction.mode {
                        RedactMode::Pixelate => "pixelate",
                        RedactMode::Blur => "blur",
                        RedactMode::Mosaic => "mosaic",
                    };
                    let mut description =
                        format!("Region obscured: {mode}, {} px", trim(redaction.amount));
                    let mut parameters = json!({ "mode": mode, "amount": redaction.amount });
                    // A hard edge writes what it wrote before the soft edge existed.
                    if redaction.feather > 0.0 {
                        description += &format!(", soft edge {} px", trim(redaction.feather));
                        parameters["feather"] = json!(redaction.feather);
                    }
                    let mut action = json!({
                        "action": "c2pa.edited",
                        "digitalSourceType": dst(kind, kind),
                        "description": description,
                        "parameters": { "dev.sealpixel.redact": parameters }
                    });
                    if let Some(shape) = region_shape(
                        &redaction.region,
                        redaction.feather,
                        crop,
                        cover,
                        g.logical_in,
                    ) {
                        action["changes"] = json!([{
                            "region": [{ "type": "spatial", "shape": shape }],
                            "description": format!("obscured ({mode})")
                        }]);
                    }
                    push(order, action);
                }
            }
            Stage::Annotate(a) => {
                for shape in &a.shapes {
                    let (label, what) = match shape {
                        Shape::Text { .. } => ("c2pa.addedText", "text"),
                        Shape::Rect { .. } => ("c2pa.drawing", "rectangle"),
                        Shape::Ellipse { .. } => ("c2pa.drawing", "ellipse"),
                        Shape::Line { .. } => ("c2pa.drawing", "line"),
                        Shape::Arrow { .. } => ("c2pa.drawing", "arrow"),
                        Shape::Path { .. } => ("c2pa.drawing", "path"),
                    };
                    push(
                        order,
                        json!({
                            "action": label,
                            "digitalSourceType": dst(kind, kind),
                            "description": format!("Annotation: {what}")
                        }),
                    );
                }
            }
            Stage::Crop(c) => {
                let turned = c.rotation != 0.0 || c.flip_x || c.flip_y;
                let cut = c.rect != crate::plan::Rect::FULL;
                if cut || turned {
                    push(
                        order,
                        json!({
                            "action": "c2pa.cropped",
                            "digitalSourceType": dst(kind, kind),
                            "description": format!(
                                "Cropped to {} x {} of {} x {}",
                                g.logical_out.width, g.logical_out.height, g.logical_in.width, g.logical_in.height
                            )
                        }),
                    );
                }
                if turned {
                    push(
                        order,
                        json!({
                            "action": "c2pa.orientation",
                            "digitalSourceType": dst(kind, kind),
                            "description": orientation_description(c)
                        }),
                    );
                }
                // Only a crop that turns or cuts leaves room outside the source.
                if c.fill.is_some() && turned {
                    // The fill plugin's stage, which runs after crop's.
                    push(
                        410,
                        json!({
                            "action": "c2pa.edited",
                            "digitalSourceType": dst("fill", "crop"),
                            "description": "Background filled outside the source"
                        }),
                    );
                }
                if c.mask.is_some() {
                    push(
                        order,
                        json!({
                            "action": "c2pa.edited",
                            "digitalSourceType": dst(kind, kind),
                            "description": "Alpha mask applied"
                        }),
                    );
                }
            }
            Stage::Color(c) => {
                let adjusted = c.brightness != 0.0
                    || c.contrast != 0.0
                    || c.saturation != 0.0
                    || c.exposure != 0.0
                    || c.gamma != 1.0
                    || c.clarity != 0.0
                    || c.vignette != 0.0;
                if adjusted {
                    push(
                        order,
                        json!({
                            "action": "c2pa.adjustedColor",
                            "digitalSourceType": dst("finetune", "color"),
                            "description": "Tone and colour adjusted"
                        }),
                    );
                }
                // The filter plugin's stage, which runs after finetune's.
                if c.matrix.is_some() && c.strength != 0.0 {
                    push(
                        460,
                        json!({
                            "action": "c2pa.filtered",
                            "digitalSourceType": dst("filter", "color"),
                            "description": "Colour filter applied"
                        }),
                    );
                }
            }
            Stage::Sticker(s) => {
                for item in &s.items {
                    push(
                        order,
                        json!({
                            "action": "c2pa.edited",
                            "digitalSourceType": dst(kind, kind),
                            "description": format!("Sticker placed: {}", asset_title(input, &item.asset)),
                            "parameters": { "dev.sealpixel.asset": item.asset }
                        }),
                    );
                }
            }
            Stage::Frame(_) => push(
                order,
                json!({
                    "action": "c2pa.edited",
                    "digitalSourceType": dst(kind, kind),
                    "description": "Frame drawn"
                }),
            ),
            Stage::Watermark(w) => match &w.source {
                WatermarkSource::Text { .. } => push(
                    order,
                    json!({
                        "action": "c2pa.addedText",
                        "digitalSourceType": dst(kind, kind),
                        "description": "Text watermark"
                    }),
                ),
                WatermarkSource::Asset { asset } => push(
                    order,
                    json!({
                        "action": "c2pa.edited",
                        "digitalSourceType": dst(kind, kind),
                        "description": format!("Image watermark placed: {}", asset_title(input, asset)),
                        "parameters": { "dev.sealpixel.asset": asset }
                    }),
                ),
            },
            Stage::Resize(_) => push(
                order,
                json!({
                    "action": "c2pa.resized",
                    "digitalSourceType": dst(kind, kind),
                    "description": format!(
                        "Resized to {} x {} from {} x {}",
                        g.logical_out.width, g.logical_out.height, g.logical_in.width, g.logical_in.height
                    )
                }),
            ),
        }
    }
    for kernel in &input.kernels {
        push(
            kernel.order,
            json!({
                "action": "c2pa.edited",
                "digitalSourceType": dst(&kernel.name, &kernel.name),
                "description": format!("Plugin kernel: {}", kernel.name)
            }),
        );
    }
    actions.sort_by_key(|(order, _)| *order);

    let list: Vec<Value> = actions.into_iter().map(|(_, a)| a).collect();

    let mut data = json!({ "actions": list, "allActionsIncluded": true });
    if let Some(agent) = agent {
        data["softwareAgents"] = json!([agent]);
    }
    let mut definition = json!({
        "assertions": [{ "label": "c2pa.actions", "data": data }]
    });
    if let Some(title) = &input.title {
        definition["title"] = json!(title);
    }
    Ok(definition)
}

fn asset_title(input: &DefinitionInput, asset: &str) -> String {
    input
        .assets
        .get(asset)
        .map(|a| a.title.clone())
        .unwrap_or_else(|| asset.to_string())
}

fn orientation_description(c: &CropStage) -> String {
    let mut parts = Vec::new();
    if c.rotation != 0.0 {
        parts.push(format!("rotated {} degrees", trim(c.rotation.to_degrees())));
    }
    if c.flip_x {
        parts.push("flipped horizontally".to_string());
    }
    if c.flip_y {
        parts.push("flipped vertically".to_string());
    }
    let mut s = parts.join(", ");
    if let Some(first) = s.get_mut(0..1) {
        first.make_ascii_uppercase();
    }
    s
}

/// A number for a description: up to two decimals, no trailing zeros.
fn trim(v: f64) -> String {
    let s = format!("{:.2}", v);
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

/// A redact region as a C2PA shape in percent of the output: through the crop
/// stage's transform when there is one, through the rectangle a `cover`
/// resize keeps, then clipped to the frame. A `contain` or `fill` resize
/// changes no percentage. `None` when nothing of it is in the output.
///
/// Always a polygon, also for an axis-aligned rectangle, which is then four
/// vertices. A turned rectangle gives its four turned corners, an ellipse the
/// polygon that encloses it (see [`crate::area::Area::polygon`]). The region
/// holds the centre of every pixel the redaction changed: an unturned rect is
/// rounded out to whole pixels, and any other area grows by one pixel. A soft
/// edge grows the region by `feather` logical pixels on top (see
/// [`crate::area::Area::changed_polygon`]). A rectangle shape would carry `width` and `height`, and the
/// public Content Credentials Verify site refuses the whole actions assertion
/// over those two fields: its reader fails on an optional float with "Invalid
/// simple type in option". Vertices are plain coordinates, which every reader
/// takes; whether a rectangle goes back to `rectangle` is issue #242.
///
/// The ring is part of the contract: it runs clockwise on the image (y down),
/// and the first vertex, which is also `origin`, is the top-left corner, the
/// smallest y and then the smallest x. A flipped crop or the clipping order
/// never changes that.
fn region_shape(
    region: &Region,
    feather: f64,
    crop: Option<&StageGeometry>,
    cover: Option<[f64; 4]>,
    logical_in: Size,
) -> Option<Value> {
    let (w, h) = (logical_in.width as f64, logical_in.height as f64);
    let points = region.area().changed_polygon(w, h, feather);
    let (points, out_w, out_h) = match crop {
        Some(g) => {
            let forward = invert(g.transform.as_ref()?);
            (
                points.iter().map(|&(x, y)| apply(&forward, x, y)).collect(),
                g.logical_out.width as f64,
                g.logical_out.height as f64,
            )
        }
        None => (points, w, h),
    };
    let (points, out_w, out_h): (Vec<(f64, f64)>, f64, f64) = match cover {
        Some([cx, cy, cw, ch]) => (
            points.iter().map(|&(x, y)| (x - cx, y - cy)).collect(),
            cw,
            ch,
        ),
        None => (points, out_w, out_h),
    };
    let percent: Vec<(f64, f64)> = points
        .iter()
        .map(|&(x, y)| (x / out_w * 100.0, y / out_h * 100.0))
        .collect();
    let clipped = clip_to_frame(&percent);
    if clipped.len() < 3 || area(&clipped).abs() < 1e-9 {
        return None;
    }
    let clipped = normalize_ring(clipped);
    Some(json!({
        "type": "polygon",
        "unit": "percent",
        "origin": { "x": round4(clipped[0].0), "y": round4(clipped[0].1) },
        "vertices": clipped.iter().map(|p| json!({ "x": round4(p.0), "y": round4(p.1) })).collect::<Vec<_>>()
    }))
}

/// Clockwise on the image, starting at the top-left corner: the smallest y,
/// then the smallest x. With y down, clockwise is a positive signed area.
fn normalize_ring(mut ring: Vec<(f64, f64)>) -> Vec<(f64, f64)> {
    if area(&ring) < 0.0 {
        ring.reverse();
    }
    let first = (0..ring.len())
        .min_by(|&a, &b| {
            (ring[a].1, ring[a].0)
                .partial_cmp(&(ring[b].1, ring[b].0))
                .unwrap_or(std::cmp::Ordering::Equal)
        })
        .unwrap_or(0);
    ring.rotate_left(first);
    ring
}

fn round4(v: f64) -> f64 {
    (v * 10_000.0).round() / 10_000.0
}

fn apply(t: &Affine, x: f64, y: f64) -> (f64, f64) {
    (t[0] * x + t[2] * y + t[4], t[1] * x + t[3] * y + t[5])
}

/// The inverse of an affine `[a, b, c, d, e, f]`.
fn invert(t: &Affine) -> Affine {
    let det = t[0] * t[3] - t[1] * t[2];
    let (a, b, c, d) = (t[3] / det, -t[1] / det, -t[2] / det, t[0] / det);
    [a, b, c, d, -(a * t[4] + c * t[5]), -(b * t[4] + d * t[5])]
}

fn area(p: &[(f64, f64)]) -> f64 {
    let n = p.len();
    (0..n)
        .map(|i| {
            let (x1, y1) = p[i];
            let (x2, y2) = p[(i + 1) % n];
            x1 * y2 - x2 * y1
        })
        .sum::<f64>()
        / 2.0
}

type Inside = fn(&(f64, f64)) -> bool;
type Cross = fn(&(f64, f64), &(f64, f64)) -> (f64, f64);

/// Sutherland–Hodgman against the square 0..100 on both axes.
fn clip_to_frame(polygon: &[(f64, f64)]) -> Vec<(f64, f64)> {
    let edges: [(Inside, Cross); 4] = [
        (|p| p.0 >= 0.0, |a, b| cross_x(a, b, 0.0)),
        (|p| p.0 <= 100.0, |a, b| cross_x(a, b, 100.0)),
        (|p| p.1 >= 0.0, |a, b| cross_y(a, b, 0.0)),
        (|p| p.1 <= 100.0, |a, b| cross_y(a, b, 100.0)),
    ];
    let mut out: Vec<(f64, f64)> = polygon.to_vec();
    for (inside, cross) in edges {
        let input = out;
        out = Vec::with_capacity(input.len() + 4);
        if input.is_empty() {
            break;
        }
        let mut prev = input[input.len() - 1];
        for &cur in &input {
            if inside(&cur) {
                if !inside(&prev) {
                    out.push(cross(&prev, &cur));
                }
                out.push(cur);
            } else if inside(&prev) {
                out.push(cross(&prev, &cur));
            }
            prev = cur;
        }
    }
    out
}

fn cross_x(a: &(f64, f64), b: &(f64, f64), x: f64) -> (f64, f64) {
    let t = (x - a.0) / (b.0 - a.0);
    (x, a.1 + t * (b.1 - a.1))
}

fn cross_y(a: &(f64, f64), b: &(f64, f64), y: f64) -> (f64, f64) {
    let t = (y - a.1) / (b.1 - a.1);
    (a.0 + t * (b.0 - a.0), y)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn plan(stages: &str) -> RenderPlan {
        RenderPlan::from_json(&format!(
            r#"{{"version":1,"source":{{"width":1000,"height":500}},"bufferScale":1,"stages":{stages}}}"#
        ))
        .unwrap()
    }

    fn actions(def: &Value) -> Vec<String> {
        def["assertions"][0]["data"]["actions"]
            .as_array()
            .unwrap()
            .iter()
            .map(|a| a["action"].as_str().unwrap().to_string())
            .collect()
    }

    #[test]
    fn an_empty_plan_has_no_action_and_the_frame_of_a_definition() {
        let def = manifest_definition(&plan("[]"), &DefinitionInput::default()).unwrap();
        assert_eq!(actions(&def), Vec::<String>::new());
        assert_eq!(def["assertions"][0]["label"], "c2pa.actions");
        assert_eq!(def["assertions"][0]["data"]["allActionsIncluded"], true);
        assert!(def.get("ingredients").is_none());
        assert!(def.get("claim_generator_info").is_none());
    }

    #[test]
    fn a_redaction_without_a_crop_is_a_four_vertex_polygon_in_percent() {
        let p = plan(
            r#"[{"kind":"redact","regions":[{"region":{"kind":"rect","rect":{"x":0.1,"y":0.2,"width":0.3,"height":0.4}},"mode":"pixelate","amount":12}]}]"#,
        );
        let def = manifest_definition(&p, &DefinitionInput::default()).unwrap();
        assert_eq!(actions(&def), vec!["c2pa.edited"]);
        let a = &def["assertions"][0]["data"]["actions"][0];
        assert_eq!(a["digitalSourceType"], HUMAN_EDITS);
        assert_eq!(a["description"], "Region obscured: pixelate, 12 px");
        let shape = &a["changes"][0]["region"][0]["shape"];
        // Never a rectangle with width and height, and the ring order is the
        // contract: clockwise from the top-left corner. See region_shape.
        assert_eq!(shape["type"], "polygon");
        assert_eq!(shape["unit"], "percent");
        assert!(shape.get("width").is_none() && shape.get("height").is_none());
        assert_eq!(shape["origin"], json!({ "x": 10.0, "y": 20.0 }));
        assert_eq!(
            shape["vertices"],
            json!([
                { "x": 10.0, "y": 20.0 },
                { "x": 40.0, "y": 20.0 },
                { "x": 40.0, "y": 60.0 },
                { "x": 10.0, "y": 60.0 }
            ])
        );
    }

    #[test]
    fn a_turned_rect_gives_its_turned_corners_and_an_ellipse_an_enclosing_polygon() {
        // 1000 x 500 source. A 200 x 100 px rect centred at (500, 250),
        // turned by a quarter, covers 450..550 x 150..350 px. The record grows
        // it by one pixel, for the pixels the outline touches.
        let p = plan(
            r#"[{"kind":"redact","regions":[
                {"region":{"kind":"rect","rect":{"x":0.4,"y":0.4,"width":0.2,"height":0.2},"rotation":1.5707963267948966},"mode":"mosaic","amount":8},
                {"region":{"kind":"ellipse","rect":{"x":0.4,"y":0.4,"width":0.2,"height":0.2}},"mode":"mosaic","amount":8}
            ]}]"#,
        );
        let def = manifest_definition(&p, &DefinitionInput::default()).unwrap();
        let shape = |i: usize| {
            def["assertions"][0]["data"]["actions"][i]["changes"][0]["region"][0]["shape"].clone()
        };
        assert_eq!(
            shape(0)["vertices"],
            json!([
                { "x": 44.9, "y": 29.8 },
                { "x": 55.1, "y": 29.8 },
                { "x": 55.1, "y": 70.2 },
                { "x": 44.9, "y": 70.2 }
            ])
        );
        let vertices = shape(1)["vertices"].as_array().unwrap().clone();
        assert_eq!(vertices.len(), 2 * crate::area::ELLIPSE_VERTICES);
        // Every vertex lies outside the ellipse (x 40..60 %, y 40..60 %), and
        // at most about two pixels away: 0.2 % of x, 0.4 % of y.
        for v in &vertices {
            let (x, y) = (v["x"].as_f64().unwrap(), v["y"].as_f64().unwrap());
            let q = ((x - 50.0) / 10.0).powi(2) + ((y - 50.0) / 10.0).powi(2);
            assert!((1.0..1.12).contains(&q), "({x}, {y}): {q}");
        }
    }

    #[test]
    fn a_soft_edge_grows_the_region_and_is_named() {
        // 1000 x 500 source: a feather of 20 px is 2 % across and 4 % down.
        let p = plan(
            r#"[{"kind":"redact","regions":[{"region":{"kind":"rect","rect":{"x":0.1,"y":0.2,"width":0.3,"height":0.4}},"mode":"blur","amount":12,"feather":20}]}]"#,
        );
        let def = manifest_definition(&p, &DefinitionInput::default()).unwrap();
        let a = &def["assertions"][0]["data"]["actions"][0];
        assert_eq!(
            a["description"],
            "Region obscured: blur, 12 px, soft edge 20 px"
        );
        assert_eq!(
            a["parameters"]["dev.sealpixel.redact"],
            json!({ "mode": "blur", "amount": 12.0, "feather": 20.0 })
        );
        assert_eq!(
            a["changes"][0]["region"][0]["shape"]["vertices"],
            json!([
                { "x": 8.0, "y": 16.0 },
                { "x": 42.0, "y": 16.0 },
                { "x": 42.0, "y": 64.0 },
                { "x": 8.0, "y": 64.0 }
            ])
        );
    }

    #[test]
    fn a_crop_moves_the_region_into_the_output_and_clips_it() {
        // Crop to the right half: a region at x 40..60 % of the source is at
        // x 0..20 % of the output, and the left part is clipped away.
        let p = plan(
            r#"[{"kind":"redact","regions":[{"region":{"kind":"rect","rect":{"x":0.4,"y":0.25,"width":0.2,"height":0.5}},"mode":"blur","amount":8}]},{"kind":"crop","rect":{"x":0.5,"y":0,"width":0.5,"height":1}}]"#,
        );
        let def = manifest_definition(&p, &DefinitionInput::default()).unwrap();
        assert_eq!(actions(&def), vec!["c2pa.edited", "c2pa.cropped"]);
        let shape = &def["assertions"][0]["data"]["actions"][0]["changes"][0]["region"][0]["shape"];
        assert_eq!(shape["type"], "polygon");
        let vertices = shape["vertices"].as_array().unwrap();
        assert_eq!(vertices.len(), 4);
        let xs: Vec<f64> = vertices.iter().map(|v| v["x"].as_f64().unwrap()).collect();
        let ys: Vec<f64> = vertices.iter().map(|v| v["y"].as_f64().unwrap()).collect();
        assert_eq!(xs.iter().cloned().fold(f64::INFINITY, f64::min), 0.0);
        assert_eq!(xs.iter().cloned().fold(f64::NEG_INFINITY, f64::max), 20.0);
        assert_eq!(ys.iter().cloned().fold(f64::INFINITY, f64::min), 25.0);
        assert_eq!(ys.iter().cloned().fold(f64::NEG_INFINITY, f64::max), 75.0);
    }

    #[test]
    fn a_rotated_crop_makes_a_polygon_and_an_orientation_action() {
        let p = plan(
            r#"[{"kind":"redact","regions":[{"region":{"kind":"rect","rect":{"x":0.45,"y":0.45,"width":0.1,"height":0.1}},"mode":"mosaic","amount":10}]},{"kind":"crop","rotation":0.5,"rect":{"x":0.25,"y":0.25,"width":0.5,"height":0.5}}]"#,
        );
        let def = manifest_definition(&p, &DefinitionInput::default()).unwrap();
        assert_eq!(
            actions(&def),
            vec!["c2pa.edited", "c2pa.cropped", "c2pa.orientation"]
        );
        let shape = &def["assertions"][0]["data"]["actions"][0]["changes"][0]["region"][0]["shape"];
        assert_eq!(shape["type"], "polygon");
        let vertices = shape["vertices"].as_array().unwrap();
        assert_eq!(vertices.len(), 4);
        for v in vertices {
            let (x, y) = (v["x"].as_f64().unwrap(), v["y"].as_f64().unwrap());
            assert!(
                (0.0..=100.0).contains(&x) && (0.0..=100.0).contains(&y),
                "{v}"
            );
            // The region sat on the centre of the source, so it sits on the centre of the crop.
            assert!((x - 50.0).abs() < 15.0 && (y - 50.0).abs() < 15.0, "{v}");
        }
    }

    #[test]
    fn a_flipped_crop_keeps_the_ring_clockwise_from_the_top_left() {
        // Mirrored: a strip at x 10..40 % lands at x 60..90 %, and the ring
        // still starts top-left and runs clockwise, as the contract says.
        let p = plan(
            r#"[{"kind":"redact","regions":[{"region":{"kind":"rect","rect":{"x":0.1,"y":0.2,"width":0.3,"height":0.4}},"mode":"pixelate","amount":12}]},{"kind":"crop","flipX":true,"rect":{"x":0,"y":0,"width":1,"height":1}}]"#,
        );
        let def = manifest_definition(&p, &DefinitionInput::default()).unwrap();
        let shape = &def["assertions"][0]["data"]["actions"][0]["changes"][0]["region"][0]["shape"];
        assert_eq!(shape["origin"], json!({ "x": 60.0, "y": 20.0 }));
        assert_eq!(
            shape["vertices"],
            json!([
                { "x": 60.0, "y": 20.0 },
                { "x": 90.0, "y": 20.0 },
                { "x": 90.0, "y": 60.0 },
                { "x": 60.0, "y": 60.0 }
            ])
        );
    }

    #[test]
    fn a_region_outside_the_crop_has_no_changes() {
        let p = plan(
            r#"[{"kind":"redact","regions":[{"region":{"kind":"rect","rect":{"x":0.0,"y":0.0,"width":0.2,"height":0.2}},"mode":"pixelate","amount":12}]},{"kind":"crop","rect":{"x":0.5,"y":0.5,"width":0.5,"height":0.5}}]"#,
        );
        let def = manifest_definition(&p, &DefinitionInput::default()).unwrap();
        let a = &def["assertions"][0]["data"]["actions"][0];
        assert_eq!(a["action"], "c2pa.edited");
        assert!(a.get("changes").is_none());
    }

    #[test]
    fn a_cover_resize_cuts_the_frame_and_the_region_follows() {
        // Source 1000 x 500 to a 500 x 500 cover: the centre square. A strip
        // at x 0..10 % is outside it; one at x 40..60 % is at x 30..70 %.
        let p = plan(
            r#"[{"kind":"redact","regions":[{"region":{"kind":"rect","rect":{"x":0.0,"y":0.0,"width":0.1,"height":1}},"mode":"pixelate","amount":12},{"region":{"kind":"rect","rect":{"x":0.4,"y":0.0,"width":0.2,"height":1}},"mode":"pixelate","amount":12}]},{"kind":"resize","width":500,"height":500,"fit":"cover"}]"#,
        );
        let def = manifest_definition(&p, &DefinitionInput::default()).unwrap();
        let list = def["assertions"][0]["data"]["actions"].as_array().unwrap();
        assert!(list[0].get("changes").is_none(), "{}", list[0]);
        let shape = &list[1]["changes"][0]["region"][0]["shape"];
        assert_eq!(shape["type"], "polygon");
        let vertices = shape["vertices"].as_array().unwrap();
        let xs: Vec<f64> = vertices.iter().map(|v| v["x"].as_f64().unwrap()).collect();
        let ys: Vec<f64> = vertices.iter().map(|v| v["y"].as_f64().unwrap()).collect();
        assert_eq!(xs.iter().cloned().fold(f64::INFINITY, f64::min), 30.0);
        assert_eq!(xs.iter().cloned().fold(f64::NEG_INFINITY, f64::max), 70.0);
        assert_eq!(ys.iter().cloned().fold(f64::INFINITY, f64::min), 0.0);
        assert_eq!(ys.iter().cloned().fold(f64::NEG_INFINITY, f64::max), 100.0);
        assert_eq!(list[2]["action"], "c2pa.resized");
    }

    #[test]
    fn a_fill_counts_only_where_the_crop_turns_and_overrides_match_plugin_or_kind() {
        let p = plan(
            r#"[{"kind":"crop","rect":{"x":0,"y":0,"width":1,"height":1},"fill":[0,0,0,255]}]"#,
        );
        let def = manifest_definition(&p, &DefinitionInput::default()).unwrap();
        assert_eq!(
            actions(&def),
            Vec::<String>::new(),
            "nothing outside the source"
        );
        let p = plan(
            r#"[{"kind":"crop","rotation":0.3,"rect":{"x":0,"y":0,"width":1,"height":1},"fill":[0,0,0,255]},{"kind":"color","brightness":0.2}]"#,
        );
        let mut input = DefinitionInput::default();
        input
            .digital_source_type_by_stage
            .insert("color".into(), "urn:test:kind".into());
        input
            .digital_source_type_by_stage
            .insert("fill".into(), "urn:test:plugin".into());
        let def = manifest_definition(&p, &input).unwrap();
        let list = def["assertions"][0]["data"]["actions"].as_array().unwrap();
        assert_eq!(
            list.iter()
                .map(|a| a["action"].as_str().unwrap())
                .collect::<Vec<_>>(),
            vec![
                "c2pa.cropped",
                "c2pa.orientation",
                "c2pa.edited",
                "c2pa.adjustedColor"
            ]
        );
        assert_eq!(list[2]["digitalSourceType"], "urn:test:plugin");
        assert_eq!(list[3]["digitalSourceType"], "urn:test:kind");
    }

    #[test]
    fn a_filter_alone_is_filtered_and_a_strength_of_zero_is_nothing() {
        let matrix = r#"[[1,0,0,0,0],[0,1,0,0,0],[0,0,1,0,0],[0,0,0,1,0]]"#;
        let p = plan(&format!(
            r#"[{{"kind":"color","matrix":{matrix},"strength":1}}]"#
        ));
        let def = manifest_definition(&p, &DefinitionInput::default()).unwrap();
        assert_eq!(actions(&def), vec!["c2pa.filtered"]);
        let p = plan(&format!(
            r#"[{{"kind":"color","matrix":{matrix},"strength":0}}]"#
        ));
        let def = manifest_definition(&p, &DefinitionInput::default()).unwrap();
        assert_eq!(actions(&def), Vec::<String>::new());
        let p = plan(r#"[{"kind":"color","gamma":1.2}]"#);
        let def = manifest_definition(&p, &DefinitionInput::default()).unwrap();
        assert_eq!(actions(&def), vec!["c2pa.adjustedColor"]);
    }

    #[test]
    fn every_stage_kind_maps_and_kernels_sort_in() {
        let p = plan(
            r#"[{"kind":"annotate","shapes":[{"kind":"text","text":"hi","font":"font.roboto","size":12,"color":[0,0,0,255],"rect":{"x":0.1,"y":0.1,"width":0.3,"height":0.1}},{"kind":"rect","rect":{"x":0.1,"y":0.1,"width":0.2,"height":0.2}}]},{"kind":"color","brightness":0.1,"matrix":[[1,0,0,0,0],[0,1,0,0,0],[0,0,1,0,0],[0,0,0,1,0]],"strength":1},{"kind":"sticker","items":[{"asset":"sticker.checker","rect":{"x":0.1,"y":0.1,"width":0.2,"height":0.2}}]},{"kind":"frame","style":"solid","color":[0,0,0,255],"thickness":4},{"kind":"watermark","source":{"kind":"text","text":"w","font":"font.roboto","color":[0,0,0,255]}},{"kind":"resize","width":500}]"#,
        );
        let mut input = DefinitionInput::default();
        input.kernels.push(KernelStage {
            name: "acme.invert".into(),
            order: 350,
        });
        input.software_agent = Some(SoftwareAgent {
            name: "@sealpixel/render".into(),
            version: Some("1.0.0".into()),
        });
        input.assets.insert(
            "sticker.checker".into(),
            AssetRef {
                title: "checker.png".into(),
                format: Some("image/png".into()),
            },
        );
        input.digital_source_type_by_stage.insert(
            "resize".into(),
            "http://cv.iptc.org/newscodes/digitalsourcetype/algorithmicallyEnhanced".into(),
        );
        let def = manifest_definition(&p, &input).unwrap();
        assert_eq!(
            actions(&def),
            vec![
                "c2pa.addedText",
                "c2pa.drawing",
                "c2pa.edited",
                "c2pa.adjustedColor",
                "c2pa.filtered",
                "c2pa.edited",
                "c2pa.edited",
                "c2pa.addedText",
                "c2pa.resized"
            ]
        );
        let list = def["assertions"][0]["data"]["actions"].as_array().unwrap();
        assert_eq!(list[2]["description"], "Plugin kernel: acme.invert");
        assert_eq!(
            list[5]["parameters"]["dev.sealpixel.asset"],
            "sticker.checker"
        );
        assert_eq!(list[5]["description"], "Sticker placed: checker.png");
        assert!(list.iter().all(|a| a["softwareAgentIndex"] == 0));
        assert_eq!(
            list[8]["digitalSourceType"]
                .as_str()
                .unwrap()
                .rsplit('/')
                .next()
                .unwrap(),
            "algorithmicallyEnhanced"
        );
        assert_eq!(
            def["assertions"][0]["data"]["softwareAgents"][0]["name"],
            "@sealpixel/render"
        );
        assert!(def.get("ingredients").is_none());
    }

    #[test]
    fn the_json_is_stable_and_sorted() {
        let p = plan(r#"[{"kind":"resize","width":10}]"#);
        let a = manifest_definition(&p, &DefinitionInput::default())
            .unwrap()
            .to_string();
        let b = manifest_definition(&p, &DefinitionInput::default())
            .unwrap()
            .to_string();
        assert_eq!(a, b);
        assert!(a.starts_with("{\"assertions\":"), "{a}");
    }
}
