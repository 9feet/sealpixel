//! Frame stage: a border drawn inside the image bounds.

use tiny_skia::{FillRule, Paint, PathBuilder, Transform};

use crate::geometry::StageGeometry;
use crate::plan::{FrameKind, FrameStage};
use crate::raster::{from_pixmap, to_pixmap};
use crate::RgbaImage;

pub fn apply(stage: &FrameStage, g: &StageGeometry, img: RgbaImage) -> RgbaImage {
    let scale = g.actual_in.width as f32 / g.logical_in.width as f32;
    let t = (stage.thickness as f32 * scale).max(0.0);
    if t <= 0.0 {
        return img;
    }
    let (w, h) = (img.width() as f32, img.height() as f32);
    let radius = (stage.radius as f32 * scale).max(0.0);
    let mut pixmap = to_pixmap(&img);
    let mut paint = Paint::default();
    paint.set_color(
        tiny_skia::Color::from_rgba(
            stage.color[0].clamp(0.0, 1.0) as f32,
            stage.color[1].clamp(0.0, 1.0) as f32,
            stage.color[2].clamp(0.0, 1.0) as f32,
            stage.color[3].clamp(0.0, 1.0) as f32,
        )
        .expect("clamped"),
    );
    paint.anti_alias = true;

    match stage.style {
        FrameKind::Solid | FrameKind::Polaroid => {
            let bottom = if stage.style == FrameKind::Polaroid {
                t * 3.0
            } else {
                t
            };
            let Some(outer) = tiny_skia::Rect::from_xywh(0.0, 0.0, w, h) else {
                return img;
            };
            let inner_w = (w - 2.0 * t).max(0.0);
            let inner_h = (h - t - bottom).max(0.0);
            let mut pb = PathBuilder::new();
            pb.push_rect(outer);
            if let Some(inner) = tiny_skia::Rect::from_xywh(t, t, inner_w, inner_h) {
                append_rounded(&mut pb, inner, radius);
            }
            if let Some(path) = pb.finish() {
                pixmap.fill_path(
                    &path,
                    &paint,
                    FillRule::EvenOdd,
                    Transform::identity(),
                    None,
                );
            }
        }
        FrameKind::Inset => {
            let line = (t / 4.0).max(1.0);
            if let Some(r) =
                tiny_skia::Rect::from_xywh(t, t, (w - 2.0 * t).max(0.0), (h - 2.0 * t).max(0.0))
            {
                let mut pb = PathBuilder::new();
                append_rounded(&mut pb, r, radius);
                if let Some(path) = pb.finish() {
                    let stroke = tiny_skia::Stroke {
                        width: line,
                        ..tiny_skia::Stroke::default()
                    };
                    pixmap.stroke_path(&path, &paint, &stroke, Transform::identity(), None);
                }
            }
        }
    }
    from_pixmap(&pixmap)
}

fn append_rounded(pb: &mut PathBuilder, r: tiny_skia::Rect, radius: f32) {
    let rad = radius.min(r.width() / 2.0).min(r.height() / 2.0);
    if rad <= 0.0 {
        pb.push_rect(r);
        return;
    }
    let k = 0.552_284_8 * rad;
    let (l, t, rt, b) = (r.left(), r.top(), r.right(), r.bottom());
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
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geometry::{resolve, Size};
    use crate::plan::{RenderPlan, Stage};

    fn run(stage: FrameStage, img: RgbaImage) -> RgbaImage {
        let mut plan = RenderPlan::identity(img.width(), img.height());
        plan.stages.push(Stage::Frame(stage.clone()));
        let g = resolve(&plan, Size::new(img.width(), img.height())).unwrap();
        apply(&stage, &g.stages[0], img)
    }

    #[test]
    fn solid_frame_paints_the_border_and_keeps_the_centre() {
        let img = RgbaImage::from_vec(40, 30, [0, 0, 255, 255].repeat(1200)).unwrap();
        let out = run(
            FrameStage {
                style: FrameKind::Solid,
                color: [1.0, 1.0, 1.0, 1.0],
                thickness: 4.0,
                radius: 0.0,
            },
            img,
        );
        let px = |x: u32, y: u32| {
            &out.data()[((y * 40 + x) * 4) as usize..((y * 40 + x) * 4 + 4) as usize]
        };
        assert_eq!(px(1, 1), &[255, 255, 255, 255]);
        assert_eq!(px(20, 15), &[0, 0, 255, 255]);
        assert_eq!((out.width(), out.height()), (40, 30));
    }

    #[test]
    fn polaroid_has_a_taller_bottom_and_inset_is_thin() {
        let img = RgbaImage::from_vec(40, 40, [0, 0, 0, 255].repeat(1600)).unwrap();
        let pol = run(
            FrameStage {
                style: FrameKind::Polaroid,
                color: [1.0, 1.0, 1.0, 1.0],
                thickness: 3.0,
                radius: 0.0,
            },
            img.clone(),
        );
        let px = |o: &RgbaImage, x: u32, y: u32| o.data()[((y * 40 + x) * 4) as usize];
        assert_eq!(px(&pol, 20, 35), 255, "bottom border 9px tall");
        assert_eq!(px(&pol, 20, 5), 0, "top border only 3px");
        let inset = run(
            FrameStage {
                style: FrameKind::Inset,
                color: [1.0, 1.0, 1.0, 1.0],
                thickness: 8.0,
                radius: 0.0,
            },
            img,
        );
        assert_eq!(
            px(&inset, 1, 1),
            0,
            "outside the inset line stays untouched"
        );
        assert!(px(&inset, 8, 20) > 100, "the line sits at the inset");
    }
}
