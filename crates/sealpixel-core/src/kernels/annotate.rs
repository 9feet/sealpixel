//! Annotate stage: vector shapes via tiny-skia and text via ab_glyph, drawn
//! in list order. Lengths are logical pixels scaled to the buffer.

use ab_glyph::{Font, FontRef, PxScale, ScaleFont};
use tiny_skia::{
    FillRule, FilterQuality, LineCap, LineJoin, Paint, Path, PathBuilder, Pixmap, PixmapPaint,
    Transform,
};

use crate::area::{self, Area};
use crate::assets::AssetTable;
use crate::budget::Budget;
use crate::geometry::StageGeometry;
use crate::plan::{AnnotateStage, Color, Rect, Shape, Stroke, TextAlign};
use crate::raster::{from_pixmap, to_pixmap};
use crate::{Result, RgbaImage};

/// Smallest side, in buffer pixels, of a rect or ellipse shape.
const SHAPE_MIN_SIDE: f32 = 0.001;

pub fn apply(
    stage: &AnnotateStage,
    g: &StageGeometry,
    assets: &AssetTable,
    img: RgbaImage,
) -> Result<RgbaImage> {
    apply_within(stage, g, assets, &Budget::unlimited(), img)
}

/// [`apply`] that charges the glyphs it draws to `budget`.
pub fn apply_within(
    stage: &AnnotateStage,
    g: &StageGeometry,
    assets: &AssetTable,
    budget: &Budget,
    img: RgbaImage,
) -> Result<RgbaImage> {
    if stage.shapes.is_empty() {
        return Ok(img);
    }
    let (w, h) = (img.width(), img.height());
    let scale = g.actual_in.width as f64 / g.logical_in.width as f64;
    let mut pixmap = to_pixmap(&img);
    let ctx = Ctx {
        w: w as f32,
        h: h as f32,
        scale: scale as f32,
        origin: (0.0, 0.0),
        budget,
        budget_scale: scale,
    };
    for shape in &stage.shapes {
        draw(&ctx, shape, assets, &mut pixmap)?;
    }
    Ok(from_pixmap(&pixmap))
}

pub(crate) struct Ctx<'a> {
    pub(crate) w: f32,
    pub(crate) h: f32,
    pub(crate) scale: f32,
    /// Buffer position of the pixmap's top-left pixel. Text drawn into a layer
    /// smaller than the buffer subtracts it from every position. A whole-pixel
    /// shift of an `f32` position below 2^24 is exact, so glyph coverage does
    /// not change.
    pub(crate) origin: (f32, f32),
    /// Receives the pixels that text rasterisation costs.
    pub(crate) budget: &'a Budget,
    /// Buffer pixels per logical pixel, along one axis, for the budget.
    pub(crate) budget_scale: f64,
}

impl Ctx<'_> {
    fn x(&self, v: f64) -> f32 {
        v as f32 * self.w
    }
    fn y(&self, v: f64) -> f32 {
        v as f32 * self.h
    }
    fn len(&self, v: f64) -> f32 {
        v as f32 * self.scale
    }
    fn rect(&self, r: &Rect) -> Option<tiny_skia::Rect> {
        area::pixel_rect(r, self.w, self.h, SHAPE_MIN_SIDE)
    }
    /// A turn about the rect's centre, clockwise on screen; identity at zero,
    /// so an unturned shape takes the exact path it always took.
    fn turn(&self, r: &Rect, rotation: f64) -> Transform {
        area::turn(r, rotation, self.w, self.h)
    }
}

fn paint(color: &Color) -> Paint<'static> {
    let mut p = Paint::default();
    p.set_color(
        tiny_skia::Color::from_rgba(
            clamp01(color[0]),
            clamp01(color[1]),
            clamp01(color[2]),
            clamp01(color[3]),
        )
        .expect("clamped"),
    );
    p.anti_alias = true;
    p
}

fn stroke_style(ctx: &Ctx, s: &Stroke) -> tiny_skia::Stroke {
    tiny_skia::Stroke {
        width: ctx.len(s.width).max(0.1),
        line_cap: LineCap::Round,
        line_join: LineJoin::Round,
        ..tiny_skia::Stroke::default()
    }
}

fn fill_path(pixmap: &mut Pixmap, path: &Path, color: &Color) {
    fill_path_with(pixmap, path, color, Transform::identity());
}

fn fill_path_with(pixmap: &mut Pixmap, path: &Path, color: &Color, transform: Transform) {
    pixmap.fill_path(path, &paint(color), FillRule::Winding, transform, None);
}

fn stroke_path(ctx: &Ctx, pixmap: &mut Pixmap, path: &Path, s: &Stroke) {
    stroke_path_with(ctx, pixmap, path, s, Transform::identity());
}

fn stroke_path_with(ctx: &Ctx, pixmap: &mut Pixmap, path: &Path, s: &Stroke, transform: Transform) {
    if s.width <= 0.0 {
        return;
    }
    pixmap.stroke_path(
        path,
        &paint(&s.color),
        &stroke_style(ctx, s),
        transform,
        None,
    );
}

fn draw(ctx: &Ctx, shape: &Shape, assets: &AssetTable, pixmap: &mut Pixmap) -> Result<()> {
    match shape {
        Shape::Rect {
            rect,
            stroke,
            fill,
            radius,
            rotation,
        } => {
            let Some(r) = ctx.rect(rect) else {
                return Ok(());
            };
            let path = rounded_rect(r, ctx.len(*radius));
            let t = ctx.turn(rect, *rotation);
            if let Some(f) = fill {
                fill_path_with(pixmap, &path, f, t);
            }
            if let Some(s) = stroke {
                stroke_path_with(ctx, pixmap, &path, s, t);
            }
        }
        Shape::Ellipse {
            rect,
            stroke,
            fill,
            rotation,
        } => {
            let ellipse = Area::Ellipse {
                rect,
                rotation: *rotation,
            };
            let Some(path) = ellipse.outline(ctx.w, ctx.h, SHAPE_MIN_SIDE) else {
                return Ok(());
            };
            let t = ellipse.turn(ctx.w, ctx.h);
            if let Some(f) = fill {
                fill_path_with(pixmap, &path, f, t);
            }
            if let Some(s) = stroke {
                stroke_path_with(ctx, pixmap, &path, s, t);
            }
        }
        Shape::Line { from, to, stroke } => {
            let mut pb = PathBuilder::new();
            pb.move_to(ctx.x(from[0]), ctx.y(from[1]));
            pb.line_to(ctx.x(to[0]), ctx.y(to[1]));
            if let Some(path) = pb.finish() {
                stroke_path(ctx, pixmap, &path, stroke);
            }
        }
        Shape::Arrow {
            from,
            to,
            stroke,
            head,
        } => {
            let (x0, y0) = (ctx.x(from[0]), ctx.y(from[1]));
            let (x1, y1) = (ctx.x(to[0]), ctx.y(to[1]));
            let head_len = ctx.len(head.unwrap_or(stroke.width * 4.0)).max(1.0);
            let dx = x1 - x0;
            let dy = y1 - y0;
            let dist = (dx * dx + dy * dy).sqrt();
            if dist < 0.01 {
                return Ok(());
            }
            // A head longer than the arrow would reach behind the tail.
            let head_len = head_len.min(dist);
            let (ux, uy) = (dx / dist, dy / dist);
            // Shaft stops where the head begins.
            let sx = x1 - ux * head_len;
            let sy = y1 - uy * head_len;
            let mut pb = PathBuilder::new();
            pb.move_to(x0, y0);
            pb.line_to(sx, sy);
            if let Some(path) = pb.finish() {
                stroke_path(ctx, pixmap, &path, stroke);
            }
            let half = head_len * 0.5;
            let (px, py) = (-uy, ux);
            let mut hb = PathBuilder::new();
            hb.move_to(x1, y1);
            hb.line_to(sx + px * half, sy + py * half);
            hb.line_to(sx - px * half, sy - py * half);
            hb.close();
            if let Some(path) = hb.finish() {
                fill_path(pixmap, &path, &stroke.color);
            }
        }
        Shape::Path {
            points,
            stroke,
            closed,
            fill,
        } => {
            let mut pb = PathBuilder::new();
            for (i, p) in points.iter().enumerate() {
                if i == 0 {
                    pb.move_to(ctx.x(p[0]), ctx.y(p[1]));
                } else {
                    pb.line_to(ctx.x(p[0]), ctx.y(p[1]));
                }
            }
            if *closed {
                pb.close();
            }
            let Some(path) = pb.finish() else {
                return Ok(());
            };
            // The filled area is the closed polygon of the redact path. Fewer
            // than three points enclose nothing.
            if let Some(f) = fill.as_ref().filter(|_| *closed) {
                if let Some(area) = (Area::Path { points }).outline(ctx.w, ctx.h, SHAPE_MIN_SIDE) {
                    fill_path(pixmap, &area, f);
                }
            }
            stroke_path(ctx, pixmap, &path, stroke);
        }
        Shape::Text {
            rect,
            text,
            font,
            size,
            color,
            align,
            line_height,
            background,
            padding,
            rotation,
        } => {
            let bytes = assets.get(font)?;
            let font_ref = FontRef::try_from_slice(bytes)
                .map_err(|e| crate::Error::InvalidPlan(format!("font \"{font}\": {e}")))?;
            let spec = TextSpec {
                rect,
                text,
                size: *size,
                color,
                align: *align,
                line_height: *line_height,
                background: background.as_ref(),
                padding: *padding,
            };
            if *rotation == 0.0 {
                draw_text(ctx, pixmap, &font_ref, spec)?;
            } else {
                // Turned text: rasterised unturned by the same code, on a
                // transparent layer, then composited about the rect's centre.
                // Unturned text keeps its direct path and its exact pixels.
                //
                // The layer covers only the unturned text block, clipped to the
                // image, plus a transparent margin for the bilinear taps and the
                // anti-aliased layer edge. Outside it the full-size layer this
                // replaced was transparent too, and it was clipped to the image
                // as well, so the same glyphs are drawn and charged.
                let Some([x0, y0, x1, y1]) = text_bounds(ctx, &font_ref, &spec)
                    .and_then(|b| layer_window(b, pixmap.width(), pixmap.height()))
                else {
                    return Ok(());
                };
                let turn = ctx.turn(rect, *rotation);
                charge_layer(ctx, [x0, y0, x1, y1], turn, pixmap)?;
                let Some(mut layer) = Pixmap::new(x1 - x0, y1 - y0) else {
                    return Ok(());
                };
                let layer_ctx = Ctx {
                    origin: (x0 as f32, y0 as f32),
                    ..*ctx
                };
                draw_text(&layer_ctx, &mut layer, &font_ref, spec)?;
                let paint = PixmapPaint {
                    quality: FilterQuality::Bilinear,
                    ..PixmapPaint::default()
                };
                pixmap.draw_pixmap(x0 as i32, y0 as i32, layer.as_ref(), &paint, turn, None);
            }
        }
    }
    Ok(())
}

/// Charges a turned-text layer before it is allocated: the layer pixels that
/// are cleared, and the buffer pixels that compositing it touches. These are
/// the bounding box of the turned layer, one pixel wider for anti-aliasing,
/// clipped to the buffer. The glyphs drawn on the layer charge themselves.
fn charge_layer(ctx: &Ctx, window: [u32; 4], turn: Transform, pixmap: &Pixmap) -> Result<()> {
    let [x0, y0, x1, y1] = window.map(|v| v as f32);
    let mut corners = [
        tiny_skia::Point::from_xy(x0, y0),
        tiny_skia::Point::from_xy(x1, y0),
        tiny_skia::Point::from_xy(x0, y1),
        tiny_skia::Point::from_xy(x1, y1),
    ];
    turn.map_points(&mut corners);
    let (mut l, mut t, mut r, mut b) = (f64::MAX, f64::MAX, f64::MIN, f64::MIN);
    for p in corners {
        l = l.min(f64::from(p.x));
        t = t.min(f64::from(p.y));
        r = r.max(f64::from(p.x));
        b = b.max(f64::from(p.y));
    }
    let (w, h) = (f64::from(pixmap.width()), f64::from(pixmap.height()));
    let cw = ((r + 1.0).min(w) - (l - 1.0).max(0.0)).max(0.0);
    let ch = ((b + 1.0).min(h) - (t - 1.0).max(0.0)).max(0.0);
    let layer = f64::from(window[2] - window[0]) * f64::from(window[3] - window[1]);
    ctx.budget.charge_pixels(layer + cw * ch, ctx.budget_scale)
}

/// Transparent pixels kept around the text block of a turned-text layer.
const LAYER_MARGIN: f32 = 2.0;

/// Whole-pixel window `[x0, y0, x1, y1]` around `bounds`, with the margin,
/// clipped to a `width` x `height` buffer. `None` when nothing is left.
fn layer_window(bounds: [f32; 4], width: u32, height: u32) -> Option<[u32; 4]> {
    let clip = |v: f32, max: u32| v.clamp(0.0, max as f32) as u32;
    let x0 = clip((bounds[0] - LAYER_MARGIN).floor(), width);
    let y0 = clip((bounds[1] - LAYER_MARGIN).floor(), height);
    let x1 = clip((bounds[2] + LAYER_MARGIN).ceil(), width);
    let y1 = clip((bounds[3] + LAYER_MARGIN).ceil(), height);
    (x0 < x1 && y0 < y1).then_some([x0, y0, x1, y1])
}

/// Buffer-space box `[left, top, right, bottom]` that [`draw_text`] can
/// paint: the background block and every glyph's pixel bounds.
fn text_bounds(ctx: &Ctx, font: &FontRef<'_>, spec: &TextSpec<'_>) -> Option<[f32; 4]> {
    let layout = TextLayout::new(ctx, font, spec);
    let mut b = [
        f32::INFINITY,
        f32::INFINITY,
        f32::NEG_INFINITY,
        f32::NEG_INFINITY,
    ];
    let mut grow = |l: f32, t: f32, r: f32, bt: f32| {
        b = [b[0].min(l), b[1].min(t), b[2].max(r), b[3].max(bt)];
    };
    if spec.background.is_some() {
        let [l, t, w, h] = layout.background_xywh();
        grow(l, t, l + w, t + h);
    }
    layout.for_each_glyph(font, |outlined| {
        let r = outlined.px_bounds();
        grow(r.min.x, r.min.y, r.max.x, r.max.y);
    });
    b.iter().all(|v| v.is_finite()).then_some(b)
}

#[derive(Clone, Copy)]
pub(crate) struct TextSpec<'a> {
    pub(crate) rect: &'a Rect,
    pub(crate) text: &'a str,
    pub(crate) size: f64,
    pub(crate) color: &'a Color,
    pub(crate) align: TextAlign,
    pub(crate) line_height: f64,
    pub(crate) background: Option<&'a Color>,
    pub(crate) padding: f64,
}

/// Width and height in pixels a text block will occupy at `px` size (no wrap).
pub(crate) fn measure_text(
    font: &FontRef<'_>,
    text: &str,
    px: f32,
    line_height: f32,
) -> (f32, f32) {
    let scaled = font.as_scaled(PxScale::from(px));
    let lines = layout(&scaled, text, 0.0);
    let widest = lines.iter().map(|l| l.width).fold(0.0f32, f32::max);
    (widest, px * line_height * lines.len() as f32)
}

struct Line {
    glyphs: Vec<(ab_glyph::GlyphId, f32)>, // glyph and x offset
    width: f32,
}

/// Word-wrapping layout with explicit line height. Kerning is applied,
/// shaping is not (V1).
fn layout(font: &ab_glyph::PxScaleFont<&FontRef<'_>>, text: &str, max_width: f32) -> Vec<Line> {
    let space = font.h_advance(font.glyph_id(' '));
    let mut lines = Vec::new();
    for paragraph in text.split('\n') {
        let mut line = Line {
            glyphs: Vec::new(),
            width: 0.0,
        };
        for word in paragraph.split(' ') {
            let mut word_glyphs = Vec::new();
            let mut wx = 0.0f32;
            let mut prev: Option<ab_glyph::GlyphId> = None;
            for ch in word.chars() {
                let id = font.glyph_id(ch);
                if let Some(p) = prev {
                    wx += font.kern(p, id);
                }
                word_glyphs.push((id, wx));
                wx += font.h_advance(id);
                prev = Some(id);
            }
            let needs_space = !line.glyphs.is_empty();
            let start = if needs_space { line.width + space } else { 0.0 };
            if needs_space && start + wx > max_width && max_width > 0.0 {
                lines.push(line);
                line = Line {
                    glyphs: Vec::new(),
                    width: 0.0,
                };
            }
            let start = if line.glyphs.is_empty() {
                0.0
            } else {
                line.width + space
            };
            for (id, x) in word_glyphs {
                line.glyphs.push((id, start + x));
            }
            line.width = start + wx;
        }
        lines.push(line);
    }
    lines
}

/// Positions of a text block in pixmap space: the shared part of
/// [`draw_text`] and [`text_bounds`].
struct TextLayout {
    px: f32,
    lines: Vec<Line>,
    line_h: f32,
    ascent: f32,
    left: f32,
    top: f32,
    pad: f32,
    max_width: f32,
    align: TextAlign,
}

impl TextLayout {
    fn new(ctx: &Ctx, font: &FontRef<'_>, spec: &TextSpec<'_>) -> Self {
        let px = ctx.len(spec.size).max(1.0);
        let scaled = font.as_scaled(PxScale::from(px));
        let max_width = ctx.x(spec.rect.width);
        let lines = layout(&scaled, spec.text, max_width);
        Self {
            px,
            line_h: px * spec.line_height as f32,
            ascent: scaled.ascent(),
            left: ctx.x(spec.rect.x) - ctx.origin.0,
            top: ctx.y(spec.rect.y) - ctx.origin.1,
            pad: ctx.len(spec.padding),
            max_width,
            align: spec.align,
            lines,
        }
    }

    /// The background block as `[x, y, width, height]`.
    fn background_xywh(&self) -> [f32; 4] {
        let widest = self.lines.iter().map(|l| l.width).fold(0.0f32, f32::max);
        let block_w = if self.max_width > 0.0 {
            self.max_width
        } else {
            widest
        };
        let block_h = self.line_h * self.lines.len() as f32;
        [
            self.left - self.pad,
            self.top - self.pad,
            block_w + 2.0 * self.pad,
            block_h + 2.0 * self.pad,
        ]
    }

    fn for_each_glyph(&self, font: &FontRef<'_>, mut f: impl FnMut(ab_glyph::OutlinedGlyph)) {
        for (i, line) in self.lines.iter().enumerate() {
            let offset = match self.align {
                TextAlign::Left => 0.0,
                TextAlign::Center => ((self.max_width - line.width) / 2.0).max(0.0),
                TextAlign::Right => (self.max_width - line.width).max(0.0),
            };
            let baseline = self.top + self.ascent + self.line_h * i as f32;
            for (id, x) in &line.glyphs {
                let glyph = ab_glyph::Glyph {
                    id: *id,
                    scale: PxScale::from(self.px),
                    position: ab_glyph::point(self.left + offset + x, baseline),
                };
                if let Some(outlined) = font.outline_glyph(glyph) {
                    f(outlined);
                }
            }
        }
    }
}

pub(crate) fn draw_text(
    ctx: &Ctx,
    pixmap: &mut Pixmap,
    font: &FontRef<'_>,
    spec: TextSpec<'_>,
) -> Result<()> {
    let layout = TextLayout::new(ctx, font, &spec);

    if let Some(bg) = spec.background {
        let [x, y, w, h] = layout.background_xywh();
        if let Some(r) = tiny_skia::Rect::from_xywh(x, y, w, h) {
            let canvas =
                tiny_skia::Rect::from_xywh(0.0, 0.0, pixmap.width() as f32, pixmap.height() as f32);
            if let Some(v) = canvas.and_then(|c| r.intersect(&c)) {
                ctx.budget
                    .charge_pixels(v.width() as f64 * v.height() as f64, ctx.budget_scale)?;
            }
            fill_path(pixmap, &PathBuilder::from_rect(r), bg);
        }
    }

    let color = [
        clamp01(spec.color[0]),
        clamp01(spec.color[1]),
        clamp01(spec.color[2]),
        clamp01(spec.color[3]),
    ];
    let (pw, ph) = (pixmap.width() as i32, pixmap.height() as i32);
    let mut result = Ok(());
    layout.for_each_glyph(font, |outlined| {
        if result.is_err() {
            return;
        }
        let bounds = outlined.px_bounds();
        let ox = bounds.min.x as i32;
        let oy = bounds.min.y as i32;
        // A glyph outside the pixmap draws nothing, so it is not rasterised.
        let (gw, gh) = (bounds.width() as i64, bounds.height() as i64);
        let (pw64, ph64) = (i64::from(pw), i64::from(ph));
        let (ox64, oy64) = (i64::from(ox), i64::from(oy));
        if ox64 >= pw64 || oy64 >= ph64 || ox64 + gw <= 0 || oy64 + gh <= 0 {
            return;
        }
        // The rasteriser covers the whole glyph box, visible or not.
        if let Err(e) = ctx
            .budget
            .charge_pixels(gw as f64 * gh as f64, ctx.budget_scale)
        {
            result = Err(e);
            return;
        }
        let pixels = pixmap.pixels_mut();
        outlined.draw(|gx, gy, c| {
            let x = ox + gx as i32;
            let y = oy + gy as i32;
            if x < 0 || y < 0 || x >= pw || y >= ph {
                return;
            }
            let cov = (c * 255.0 + 0.5) as u32;
            if cov == 0 {
                return;
            }
            let idx = (y * pw + x) as usize;
            let dst = pixels[idx];
            // Source-over in premultiplied 8-bit: src alpha = color alpha * coverage.
            let sa = ((color[3] * 255.0 + 0.5) as u32 * cov.min(255) + 127) / 255;
            let sr = ((color[0] * 255.0 + 0.5) as u32 * sa + 127) / 255;
            let sg = ((color[1] * 255.0 + 0.5) as u32 * sa + 127) / 255;
            let sb = ((color[2] * 255.0 + 0.5) as u32 * sa + 127) / 255;
            let inv = 255 - sa;
            let blend = |s: u32, d: u8| ((s * 255 + d as u32 * inv + 127) / 255).min(255) as u8;
            let out = tiny_skia::PremultipliedColorU8::from_rgba(
                blend(sr, dst.red()),
                blend(sg, dst.green()),
                blend(sb, dst.blue()),
                blend(sa, dst.alpha()),
            );
            if let Some(o) = out {
                pixels[idx] = o;
            }
        });
    });
    result
}

/// Rounded rectangle from cubic corner arcs (kappa 0.5523).
fn rounded_rect(r: tiny_skia::Rect, radius: f32) -> Path {
    let rad = radius.min(r.width() / 2.0).min(r.height() / 2.0).max(0.0);
    if rad <= 0.0 {
        return PathBuilder::from_rect(r);
    }
    let k = 0.552_284_8 * rad;
    let (l, t, rt, b) = (r.left(), r.top(), r.right(), r.bottom());
    let mut pb = PathBuilder::new();
    pb.move_to(l + rad, t);
    pb.line_to(rt - rad, t);
    pb.cubic_to(rt - rad + k, t, rt, t + rad - k, rt, t + rad);
    pb.line_to(rt, b - rad);
    pb.cubic_to(rt, b - rad + k, rt - rad + k, b, rt - rad, b);
    pb.line_to(l + rad, b);
    pb.cubic_to(l + rad - k, b, l, b - rad + k, l, b - rad);
    pb.line_to(l, t + rad);
    pb.cubic_to(l, t + rad - k, l + rad - k, t, l + rad, t);
    pb.close();
    pb.finish().unwrap_or_else(|| PathBuilder::from_rect(r))
}

fn clamp01(v: f64) -> f32 {
    v.clamp(0.0, 1.0) as f32
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geometry::{resolve, Size};
    use crate::plan::{RenderPlan, Stage};

    const FONT: &[u8] = include_bytes!("../../../../fixtures/assets/Roboto-Regular.ttf");

    fn white(w: u32, h: u32) -> RgbaImage {
        RgbaImage::from_vec(w, h, vec![255; (w * h * 4) as usize]).unwrap()
    }

    fn run(shapes: Vec<Shape>, img: RgbaImage, assets: &AssetTable) -> RgbaImage {
        let stage = AnnotateStage { shapes };
        let mut plan = RenderPlan::identity(img.width(), img.height());
        plan.stages.push(Stage::Annotate(stage.clone()));
        let g = resolve(&plan, Size::new(img.width(), img.height())).unwrap();
        apply(&stage, &g.stages[0], assets, img).unwrap()
    }

    fn px(img: &RgbaImage, x: u32, y: u32) -> [u8; 4] {
        let i = ((y * img.width() + x) * 4) as usize;
        img.data()[i..i + 4].try_into().unwrap()
    }

    #[test]
    fn filled_rect_covers_its_area_only() {
        let out = run(
            vec![Shape::Rect {
                rect: Rect {
                    x: 0.25,
                    y: 0.25,
                    width: 0.5,
                    height: 0.5,
                },
                stroke: None,
                fill: Some([1.0, 0.0, 0.0, 1.0]),
                rotation: 0.0,
                radius: 0.0,
            }],
            white(40, 40),
            &AssetTable::new(),
        );
        assert_eq!(px(&out, 20, 20), [255, 0, 0, 255]);
        assert_eq!(px(&out, 2, 2), [255, 255, 255, 255]);
    }

    #[test]
    fn short_arrow_stays_between_its_end_points() {
        // A 3 px arrow with a 16 px head: the head must not reach behind the tail.
        let out = run(
            vec![Shape::Arrow {
                from: [0.5, 0.5],
                to: [0.53, 0.5],
                stroke: Stroke {
                    color: [0.0, 0.0, 0.0, 1.0],
                    width: 1.0,
                },
                head: Some(16.0),
            }],
            white(100, 40),
            &AssetTable::new(),
        );
        let first_dark = (0..100).find(|&x| px(&out, x, 20)[0] < 128);
        assert_eq!(first_dark, Some(50), "dark pixels start behind the tail");
    }

    #[test]
    fn stroke_width_scales_with_the_buffer() {
        // Same shape on a 40px and an 80px buffer with logical size 40: the
        // stroke must be twice as wide in pixels on the larger buffer.
        let shape = Shape::Line {
            from: [0.0, 0.5],
            to: [1.0, 0.5],
            stroke: Stroke {
                color: [0.0, 0.0, 0.0, 1.0],
                width: 4.0,
            },
        };
        let small = run(vec![shape.clone()], white(40, 40), &AssetTable::new());
        let stage = AnnotateStage {
            shapes: vec![shape],
        };
        let mut plan = RenderPlan::identity(40, 40);
        plan.stages.push(Stage::Annotate(stage.clone()));
        let g = resolve(&plan, Size::new(80, 80)).unwrap();
        let large = apply(&stage, &g.stages[0], &AssetTable::new(), white(80, 80)).unwrap();
        let dark_rows = |img: &RgbaImage| {
            (0..img.height())
                .filter(|&y| px(img, img.width() / 2, y)[0] < 128)
                .count()
        };
        assert_eq!(dark_rows(&small), 4);
        assert_eq!(dark_rows(&large), 8);
    }

    #[test]
    fn text_renders_with_the_font_asset_and_fails_without() {
        let mut assets = AssetTable::new();
        assets.put("font.roboto", FONT.to_vec());
        let text = Shape::Text {
            rect: Rect {
                x: 0.05,
                y: 0.1,
                width: 0.9,
                height: 0.5,
            },
            text: "Hello sealpixel".into(),
            font: "font.roboto".into(),
            size: 20.0,
            color: [0.0, 0.0, 1.0, 1.0],
            align: TextAlign::Left,
            line_height: 1.2,
            background: None,
            padding: 0.0,
            rotation: 0.0,
        };
        let out = run(vec![text.clone()], white(120, 60), &assets);
        let blue_pixels = out
            .data()
            .as_chunks::<4>()
            .0
            .iter()
            .filter(|p| p[2] as u32 > p[0] as u32 + 50)
            .count();
        assert!(blue_pixels > 100, "{blue_pixels}");
        let stage = AnnotateStage { shapes: vec![text] };
        let mut plan = RenderPlan::identity(120, 60);
        plan.stages.push(Stage::Annotate(stage.clone()));
        let g = resolve(&plan, Size::new(120, 60)).unwrap();
        let err = apply(&stage, &g.stages[0], &AssetTable::new(), white(120, 60)).unwrap_err();
        assert_eq!(err.code(), "MISSING_ASSET");
    }

    #[test]
    fn wrapping_produces_multiple_lines() {
        let font = FontRef::try_from_slice(FONT).unwrap();
        let scaled = font.as_scaled(PxScale::from(20.0));
        let lines = layout(&scaled, "one two three four five six", 80.0);
        assert!(lines.len() >= 3, "{}", lines.len());
        assert_eq!(layout(&scaled, "a\nb", 1000.0).len(), 2);
    }

    /// Turned text on the full-size layer that the bounded layer replaced.
    fn turned_text_on_full_layer(img: &RgbaImage, shape: &Shape, font: &[u8]) -> RgbaImage {
        let Shape::Text {
            rect,
            text,
            size,
            color,
            align,
            line_height,
            background,
            padding,
            rotation,
            ..
        } = shape
        else {
            unreachable!()
        };
        let budget = Budget::unlimited();
        let ctx = Ctx {
            w: img.width() as f32,
            h: img.height() as f32,
            scale: 1.0,
            origin: (0.0, 0.0),
            budget: &budget,
            budget_scale: 1.0,
        };
        let font = FontRef::try_from_slice(font).unwrap();
        let spec = TextSpec {
            rect,
            text,
            size: *size,
            color,
            align: *align,
            line_height: *line_height,
            background: background.as_ref(),
            padding: *padding,
        };
        let mut pixmap = to_pixmap(img);
        let mut layer = Pixmap::new(pixmap.width(), pixmap.height()).unwrap();
        draw_text(&ctx, &mut layer, &font, spec).unwrap();
        let paint = PixmapPaint {
            quality: FilterQuality::Bilinear,
            ..PixmapPaint::default()
        };
        pixmap.draw_pixmap(
            0,
            0,
            layer.as_ref(),
            &paint,
            ctx.turn(rect, *rotation),
            None,
        );
        from_pixmap(&pixmap)
    }

    #[test]
    fn turned_text_on_a_bounded_layer_matches_the_full_layer() {
        let mut assets = AssetTable::new();
        assets.put("f", FONT.to_vec());
        for (rotation, x, bg) in [(0.35, 0.1, true), (-1.2, 0.6, false), (2.5, -0.2, true)] {
            let shape = Shape::Text {
                rect: Rect {
                    x,
                    y: 0.3,
                    width: 0.7,
                    height: 0.3,
                },
                text: "Sealpixel\nturned text".into(),
                font: "f".into(),
                size: 18.0,
                color: [0.1, 0.2, 0.9, 1.0],
                align: TextAlign::Center,
                line_height: 1.2,
                background: bg.then_some([0.0, 0.0, 0.0, 0.6]),
                padding: 6.0,
                rotation,
            };
            let img = white(160, 90);
            let bounded = run(vec![shape.clone()], img.clone(), &assets);
            let full = turned_text_on_full_layer(&img, &shape, FONT);
            let diff = bounded
                .data()
                .iter()
                .zip(full.data())
                .map(|(a, b)| (*a as i32 - *b as i32).abs())
                .max()
                .unwrap();
            assert!(diff <= 1, "rotation {rotation}: largest difference {diff}");
            assert_ne!(bounded, img, "rotation {rotation} drew something");
        }
    }

    #[test]
    fn a_turned_text_layer_is_charged_its_real_area() {
        // The background spans the whole image, so the layer and the
        // composite each cover all of it.
        let mut assets = AssetTable::new();
        assets.put("f", FONT.to_vec());
        let spent = |rotation: f64| {
            let shape = Shape::Text {
                rect: Rect {
                    x: 0.2,
                    y: 0.2,
                    width: 0.6,
                    height: 0.6,
                },
                text: "W".into(),
                font: "f".into(),
                size: 150.0,
                color: [0.0, 0.0, 0.0, 1.0],
                align: TextAlign::Left,
                line_height: 1.2,
                background: Some([1.0, 0.0, 0.0, 1.0]),
                padding: 300.0,
                rotation,
            };
            let stage = AnnotateStage {
                shapes: vec![shape],
            };
            let mut plan = RenderPlan::identity(256, 256);
            plan.stages.push(Stage::Annotate(stage.clone()));
            let g = resolve(&plan, Size::new(256, 256)).unwrap();
            let budget = Budget::unlimited();
            apply_within(&stage, &g.stages[0], &assets, &budget, white(256, 256)).unwrap();
            budget.spent()
        };
        let image = 256 * 256;
        assert!(
            spent(0.6) >= spent(0.0) + 2 * image,
            "turned {} unturned {}",
            spent(0.6),
            spent(0.0)
        );
    }
}
