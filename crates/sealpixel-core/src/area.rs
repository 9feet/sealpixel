//! Filled areas, shared by the redact and annotate stages: a rectangle or an
//! ellipse turned about its centre, or a closed polygon.
//!
//! Coordinates are normalised to the stage input's image space. A turn is in
//! radians, clockwise on screen, about the rect's centre, and applies in pixel
//! space, so a turned rectangle stays a rectangle on a source that is not
//! square.

use tiny_skia::{Path, PathBuilder, Transform};

use crate::plan::{Rect, Region};
use crate::raster::{polygon_path_px, rotation_at};

/// Smallest side, in buffer pixels, of the rectangle a redact region fills.
pub const REGION_MIN_SIDE: f32 = 0.01;

/// Vertices of the polygon that [`Area::polygon`] gives for an ellipse.
pub const ELLIPSE_VERTICES: usize = 32;

/// One filled area. It borrows its coordinates from a plan item.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Area<'a> {
    Rect {
        rect: &'a Rect,
        rotation: f64,
    },
    /// The ellipse inscribed in `rect`.
    Ellipse {
        rect: &'a Rect,
        rotation: f64,
    },
    /// Closed polygon.
    Path {
        points: &'a [[f64; 2]],
    },
}

impl Region {
    pub fn area(&self) -> Area<'_> {
        match self {
            Region::Rect { rect, rotation } => Area::Rect {
                rect,
                rotation: *rotation,
            },
            Region::Ellipse { rect, rotation } => Area::Ellipse {
                rect,
                rotation: *rotation,
            },
            Region::Path { points } => Area::Path { points },
        }
    }
}

/// Normalised rect to a pixel rect in a `width` x `height` buffer. Each side
/// is at least `min_side` pixels.
pub fn pixel_rect(r: &Rect, width: f32, height: f32, min_side: f32) -> Option<tiny_skia::Rect> {
    tiny_skia::Rect::from_xywh(
        (r.x as f32) * width,
        (r.y as f32) * height,
        ((r.width as f32) * width).max(min_side),
        ((r.height as f32) * height).max(min_side),
    )
}

/// The turn of `rotation` about the centre of `r` in a `width` x `height`
/// buffer. Identity at zero, so an unturned area takes the exact path it
/// always took.
pub fn turn(r: &Rect, rotation: f64, width: f32, height: f32) -> Transform {
    if rotation == 0.0 {
        return Transform::identity();
    }
    let cx = ((r.x + r.width / 2.0) as f32) * width;
    let cy = ((r.y + r.height / 2.0) as f32) * height;
    rotation_at(rotation, cx, cy)
}

impl Area<'_> {
    /// True only for a rectangle without a turn: its edges lie on the pixel
    /// axes, which [`crate::raster::coverage_window`] uses.
    pub fn axis_aligned(&self) -> bool {
        matches!(self, Area::Rect { rotation, .. } if *rotation == 0.0)
    }

    /// The outline before the turn, in a `width` x `height` buffer. A rect or
    /// ellipse side is at least `min_side` pixels. `None` when the area has no
    /// outline, such as a polygon of fewer than three points.
    pub fn outline(&self, width: f32, height: f32, min_side: f32) -> Option<Path> {
        match self {
            Area::Rect { rect, .. } => Some(PathBuilder::from_rect(pixel_rect(
                rect, width, height, min_side,
            )?)),
            Area::Ellipse { rect, .. } => {
                PathBuilder::from_oval(pixel_rect(rect, width, height, min_side)?)
            }
            Area::Path { points } => polygon_path_px(points, width, height),
        }
    }

    /// The turn of the area in a `width` x `height` buffer. Identity for a
    /// polygon and for a rect or ellipse without a turn.
    pub fn turn(&self, width: f32, height: f32) -> Transform {
        match self {
            Area::Rect { rect, rotation } | Area::Ellipse { rect, rotation } => {
                turn(rect, *rotation, width, height)
            }
            Area::Path { .. } => Transform::identity(),
        }
    }

    /// The outline after the turn, in a `width` x `height` buffer, with the
    /// smallest side of a redact region.
    pub fn path(&self, width: u32, height: u32) -> Option<Path> {
        let (w, h) = (width as f32, height as f32);
        let path = self.outline(w, h, REGION_MIN_SIDE)?;
        let t = self.turn(w, h);
        if t.is_identity() {
            Some(path)
        } else {
            path.transform(t)
        }
    }

    /// A polygon in pixels of a `width` x `height` image that encloses the
    /// area. A rect gives its four corners, clockwise from the top-left
    /// corner before the turn. An ellipse gives [`ELLIPSE_VERTICES`] vertices
    /// on the polygon that circumscribes it. A path gives its points.
    pub fn polygon(&self, width: f64, height: f64) -> Vec<(f64, f64)> {
        match self {
            Area::Rect { rect, rotation } => {
                let corners = [
                    (rect.x * width, rect.y * height),
                    ((rect.x + rect.width) * width, rect.y * height),
                    (
                        (rect.x + rect.width) * width,
                        (rect.y + rect.height) * height,
                    ),
                    (rect.x * width, (rect.y + rect.height) * height),
                ];
                if *rotation == 0.0 {
                    return corners.to_vec();
                }
                let (cx, cy) = centre(rect, width, height);
                corners
                    .iter()
                    .map(|&(x, y)| turn_point(x - cx, y - cy, cx, cy, *rotation))
                    .collect()
            }
            Area::Ellipse { rect, rotation } => {
                let (cx, cy) = centre(rect, width, height);
                let n = ELLIPSE_VERTICES as f64;
                // The vertices of a regular polygon at `r / cos(pi / n)`
                // enclose the circle of radius `r`. The ellipse is that circle
                // scaled on each axis, and a scale keeps the enclosure.
                let reach = 1.0 / libm::cos(core::f64::consts::PI / n);
                let a = rect.width * width / 2.0 * reach;
                let b = rect.height * height / 2.0 * reach;
                (0..ELLIPSE_VERTICES)
                    .map(|k| {
                        let theta = 2.0 * core::f64::consts::PI * k as f64 / n;
                        let (dx, dy) = (a * libm::cos(theta), b * libm::sin(theta));
                        turn_point(dx, dy, cx, cy, *rotation)
                    })
                    .collect()
            }
            Area::Path { points } => points
                .iter()
                .map(|p| (p[0] * width, p[1] * height))
                .collect(),
        }
    }

    /// A polygon in pixels of a `width` x `height` image that encloses every
    /// point within `by` pixels of the area. With `by` at zero it is
    /// [`Area::polygon`]. A rect grows by `by` on each side before the turn.
    /// An ellipse or a path takes the convex hull of its polygon and moves
    /// each hull edge out by `by`. (An ellipse with each semi-axis grown by
    /// `by` does not enclose every such point: near the end of the long axis
    /// it bends more tightly than the grown outline.) Each corner is cut by two points that
    /// stay outside the circle of radius `by` about the hull vertex.
    pub fn grown_polygon(&self, width: f64, height: f64, by: f64) -> Vec<(f64, f64)> {
        if by <= 0.0 {
            return self.polygon(width, height);
        }
        match *self {
            Area::Rect { rect, rotation } => Area::Rect {
                rect: &grow_rect(rect, width, height, by),
                rotation,
            }
            .polygon(width, height),
            Area::Ellipse { .. } | Area::Path { .. } => {
                offset_hull(&convex_hull(self.polygon(width, height)), by)
            }
        }
    }

    /// A polygon in pixels of a `width` x `height` image that holds the
    /// centre of every pixel that a redaction of this area with a soft edge
    /// of `feather` pixels changes.
    ///
    /// A redaction gives every pixel the area touches the full effect, and
    /// such a pixel can reach past the outline. An unturned rect gives its
    /// pixel rect, as the kernel builds it in `f32`, rounded out to whole
    /// pixels: it holds every touched pixel, and an exact rect on whole pixels
    /// stays as it is. Any other area can touch a pixel whose centre lies up
    /// to half a diagonal outside its outline, so it grows by one pixel (see
    /// [`Area::grown_polygon`]). A soft edge changes the pixels whose centre
    /// lies less than `feather` from a touched pixel's centre, so the polygon
    /// grows by `feather` on top.
    pub fn changed_polygon(&self, width: f64, height: f64, feather: f64) -> Vec<(f64, f64)> {
        let by = feather.max(0.0);
        let pixels = match *self {
            Area::Rect {
                rect,
                rotation: 0.0,
            } => pixel_rect(rect, width as f32, height as f32, REGION_MIN_SIDE),
            _ => None,
        };
        match pixels {
            Some(r) => {
                let x0 = r.left().floor() as f64;
                let y0 = r.top().floor() as f64;
                let x1 = r.right().ceil() as f64;
                let y1 = r.bottom().ceil() as f64;
                vec![
                    (x0 - by, y0 - by),
                    (x1 + by, y0 - by),
                    (x1 + by, y1 + by),
                    (x0 - by, y1 + by),
                ]
            }
            None => self.grown_polygon(width, height, by + 1.0),
        }
    }

    /// A pixel box `[x0, y0, x1, y1]` that encloses the area and every point
    /// of its [`Area::path`]: the box of [`Area::polygon`], and for an
    /// ellipse the box of its turned rect, which holds the control points of
    /// the curves. `None` for a path without points.
    pub fn bounds(&self, width: f64, height: f64) -> Option<[f64; 4]> {
        let polygon = match *self {
            Area::Ellipse { rect, rotation } => {
                Area::Rect { rect, rotation }.polygon(width, height)
            }
            _ => self.polygon(width, height),
        };
        let first = polygon.first()?;
        Some(
            polygon
                .iter()
                .fold([first.0, first.1, first.0, first.1], |b, &(x, y)| {
                    [b[0].min(x), b[1].min(y), b[2].max(x), b[3].max(y)]
                }),
        )
    }
}

/// `r` grown by `by` pixels on each side, in a `width` x `height` image.
fn grow_rect(r: &Rect, width: f64, height: f64, by: f64) -> Rect {
    Rect {
        x: r.x - by / width,
        y: r.y - by / height,
        width: r.width + 2.0 * by / width,
        height: r.height + 2.0 * by / height,
    }
}

fn cross(o: (f64, f64), a: (f64, f64), b: (f64, f64)) -> f64 {
    (a.0 - o.0) * (b.1 - o.1) - (a.1 - o.1) * (b.0 - o.0)
}

/// The convex hull of `points` by the monotone chain, with a positive
/// [`cross`] at every turn. Collinear points are left out.
fn convex_hull(mut points: Vec<(f64, f64)>) -> Vec<(f64, f64)> {
    points.sort_by(|a, b| a.partial_cmp(b).unwrap_or(core::cmp::Ordering::Equal));
    points.dedup();
    if points.len() < 3 {
        return points;
    }
    let mut hull: Vec<(f64, f64)> = Vec::with_capacity(points.len() * 2);
    for pass in 0..2 {
        let start = hull.len();
        let iter: Box<dyn Iterator<Item = &(f64, f64)>> = if pass == 0 {
            Box::new(points.iter())
        } else {
            Box::new(points.iter().rev())
        };
        for &p in iter {
            while hull.len() >= start + 2
                && cross(hull[hull.len() - 2], hull[hull.len() - 1], p) <= 0.0
            {
                hull.pop();
            }
            hull.push(p);
        }
        hull.pop();
    }
    hull
}

/// A polygon that encloses every point within `by` of the convex polygon
/// `hull` (as [`convex_hull`] orders it). Each edge moves out by `by`. At each
/// vertex, the two moved edges are extended by `by` and joined: the join stays
/// at least `by` from the vertex, so it encloses the round corner.
fn offset_hull(hull: &[(f64, f64)], by: f64) -> Vec<(f64, f64)> {
    match hull.len() {
        0 => return Vec::new(),
        1 => {
            let (x, y) = hull[0];
            return vec![
                (x - by, y - by),
                (x + by, y - by),
                (x + by, y + by),
                (x - by, y + by),
            ];
        }
        _ => {}
    }
    let n = hull.len();
    // The unit direction of the edge from vertex `i` to the next, and its
    // outward normal. A positive cross means a left turn in x-right, y-up
    // terms, so the outside lies to the right of each edge: `(dy, -dx)`.
    let edge = |i: usize| {
        let (a, b) = (hull[i], hull[(i + 1) % n]);
        let (dx, dy) = (b.0 - a.0, b.1 - a.1);
        let len = libm::sqrt(dx * dx + dy * dy);
        ((dx / len, dy / len), (dy / len, -dx / len))
    };
    let mut out = Vec::with_capacity(2 * n);
    for (i, &(x, y)) in hull.iter().enumerate() {
        let (t_in, n_in) = edge((i + n - 1) % n);
        let (t_out, n_out) = edge(i);
        out.push((x + by * (n_in.0 + t_in.0), y + by * (n_in.1 + t_in.1)));
        out.push((x + by * (n_out.0 - t_out.0), y + by * (n_out.1 - t_out.1)));
    }
    out
}

fn centre(r: &Rect, width: f64, height: f64) -> (f64, f64) {
    (
        (r.x + r.width / 2.0) * width,
        (r.y + r.height / 2.0) * height,
    )
}

/// `(cx, cy)` plus the offset `(dx, dy)` turned clockwise on screen by
/// `rotation`, as [`crate::raster::rotation`] turns.
fn turn_point(dx: f64, dy: f64, cx: f64, cy: f64, rotation: f64) -> (f64, f64) {
    if rotation == 0.0 {
        return (cx + dx, cy + dy);
    }
    let (sin, cos) = (libm::sin(rotation), libm::cos(rotation));
    (cx + dx * cos - dy * sin, cy + dx * sin + dy * cos)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(x: f64, y: f64, width: f64, height: f64) -> Rect {
        Rect {
            x,
            y,
            width,
            height,
        }
    }

    #[test]
    fn only_an_unturned_rect_is_axis_aligned() {
        let r = rect(0.1, 0.2, 0.3, 0.4);
        assert!(Area::Rect {
            rect: &r,
            rotation: 0.0
        }
        .axis_aligned());
        assert!(!Area::Rect {
            rect: &r,
            rotation: 0.3
        }
        .axis_aligned());
        assert!(!Area::Ellipse {
            rect: &r,
            rotation: 0.0
        }
        .axis_aligned());
        let points = [[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]];
        assert!(!Area::Path { points: &points }.axis_aligned());
    }

    #[test]
    fn an_unturned_rect_gives_its_corners_and_box() {
        let r = rect(0.1, 0.2, 0.3, 0.4);
        let a = Area::Rect {
            rect: &r,
            rotation: 0.0,
        };
        assert_eq!(
            a.polygon(100.0, 50.0),
            vec![
                (0.1 * 100.0, 0.2 * 50.0),
                ((0.1 + 0.3) * 100.0, 0.2 * 50.0),
                ((0.1 + 0.3) * 100.0, (0.2 + 0.4) * 50.0),
                (0.1 * 100.0, (0.2 + 0.4) * 50.0),
            ]
        );
        assert_eq!(
            a.bounds(100.0, 50.0),
            Some([10.0, 10.0, (0.1 + 0.3) * 100.0, (0.2 + 0.4) * 50.0])
        );
    }

    #[test]
    fn a_quarter_turn_swaps_the_sides_of_the_box_in_pixels() {
        // 40 x 10 px about the centre (50, 25) turned by 90 degrees is
        // 10 x 40 px about the same centre.
        let r = rect(0.3, 0.4, 0.4, 0.2);
        let a = Area::Rect {
            rect: &r,
            rotation: core::f64::consts::FRAC_PI_2,
        };
        let b = a.bounds(100.0, 50.0).unwrap();
        for (got, want) in b.iter().zip([45.0, 5.0, 55.0, 45.0]) {
            assert!((got - want).abs() < 1e-9, "{b:?}");
        }
        // Clockwise on screen: the top-left corner moves to the top right.
        let p = a.polygon(100.0, 50.0);
        assert!(
            (p[0].0 - 55.0).abs() < 1e-9 && (p[0].1 - 5.0).abs() < 1e-9,
            "{p:?}"
        );
    }

    /// True when `(x, y)` lies inside or on the convex polygon `p`, in either
    /// winding.
    fn inside_convex(p: &[(f64, f64)], x: f64, y: f64) -> bool {
        let n = p.len();
        let sides: Vec<f64> = (0..n)
            .map(|i| {
                let (ax, ay) = p[i];
                let (bx, by) = p[(i + 1) % n];
                (bx - ax) * (y - ay) - (by - ay) * (x - ax)
            })
            .collect();
        sides.iter().all(|&s| s >= -1e-9) || sides.iter().all(|&s| s <= 1e-9)
    }

    #[test]
    fn the_ellipse_polygon_encloses_the_ellipse() {
        let r = rect(0.2, 0.1, 0.5, 0.3);
        let (w, h) = (300.0, 200.0);
        for rotation in [0.0, 0.281, 1.0, -2.5] {
            let a = Area::Ellipse { rect: &r, rotation };
            let polygon = a.polygon(w, h);
            assert_eq!(polygon.len(), ELLIPSE_VERTICES);
            let (cx, cy) = centre(&r, w, h);
            let (ra, rb) = (r.width * w / 2.0, r.height * h / 2.0);
            for i in 0..720 {
                let t = i as f64 / 720.0 * 2.0 * core::f64::consts::PI;
                let (x, y) = turn_point(ra * t.cos(), rb * t.sin(), cx, cy, rotation);
                assert!(
                    inside_convex(&polygon, x, y),
                    "rotation {rotation}: ({x}, {y}) outside"
                );
            }
            // Not much larger than the ellipse: every vertex lies within 1%.
            for &(x, y) in &polygon {
                let (dx, dy) = (x - cx, y - cy);
                let (s, c) = (libm::sin(-rotation), libm::cos(-rotation));
                let (u, v) = (dx * c - dy * s, dx * s + dy * c);
                let q = (u / ra).powi(2) + (v / rb).powi(2);
                assert!(q < 1.02, "vertex ({x}, {y}) too far out: {q}");
            }
        }
    }

    #[test]
    fn a_turned_path_is_the_outline_moved_by_the_turn() {
        let r = rect(0.2, 0.3, 0.4, 0.2);
        for area in [
            Area::Rect {
                rect: &r,
                rotation: 0.7,
            },
            Area::Ellipse {
                rect: &r,
                rotation: 0.7,
            },
        ] {
            let turned = area.path(100, 80).unwrap();
            let manual = area
                .outline(100.0, 80.0, REGION_MIN_SIDE)
                .unwrap()
                .transform(area.turn(100.0, 80.0))
                .unwrap();
            assert_eq!(turned, manual);
            // The pixel box of the path lies inside the enclosing box.
            let b = area.bounds(100.0, 80.0).unwrap();
            let pb = turned.bounds();
            assert!(pb.left() as f64 >= b[0] - 1e-3 && pb.right() as f64 <= b[2] + 1e-3);
            assert!(pb.top() as f64 >= b[1] - 1e-3 && pb.bottom() as f64 <= b[3] + 1e-3);
        }
    }

    #[test]
    fn a_path_needs_three_points_for_an_outline() {
        let two = [[0.1, 0.1], [0.5, 0.5]];
        assert!(Area::Path { points: &two }.path(10, 10).is_none());
        let three = [[0.1, 0.1], [0.9, 0.1], [0.5, 0.9]];
        assert!(Area::Path { points: &three }.path(10, 10).is_some());
        assert_eq!(Area::Path { points: &[] }.bounds(10.0, 10.0), None);
    }

    /// True when `(x, y)` lies inside or on the polygon `p`, by the winding
    /// of the edges about it.
    fn inside_polygon(p: &[(f64, f64)], x: f64, y: f64) -> bool {
        let n = p.len();
        let mut winding = 0i32;
        for i in 0..n {
            let (a, b) = (p[i], p[(i + 1) % n]);
            let side = (b.0 - a.0) * (y - a.1) - (b.1 - a.1) * (x - a.0);
            if a.1 <= y {
                if b.1 > y && side > 0.0 {
                    winding += 1;
                }
            } else if b.1 <= y && side < 0.0 {
                winding -= 1;
            }
            if side.abs() < 1e-9
                && x >= a.0.min(b.0) - 1e-9
                && x <= a.0.max(b.0) + 1e-9
                && y >= a.1.min(b.1) - 1e-9
                && y <= a.1.max(b.1) + 1e-9
            {
                return true;
            }
        }
        winding != 0
    }

    #[test]
    fn a_grown_polygon_encloses_every_point_within_the_distance() {
        let (w, h) = (300.0, 200.0);
        let r = rect(0.2, 0.3, 0.4, 0.25);
        let triangle = [[0.1, 0.1], [0.9, 0.2], [0.4, 0.9]];
        let concave = [[0.1, 0.1], [0.5, 0.4], [0.9, 0.1], [0.7, 0.8], [0.3, 0.8]];
        let spike = [[0.1, 0.5], [0.9, 0.49], [0.9, 0.51]];
        let line = [[0.2, 0.2], [0.5, 0.5], [0.8, 0.8]];
        let areas = [
            Area::Rect {
                rect: &r,
                rotation: 0.0,
            },
            Area::Rect {
                rect: &r,
                rotation: 0.6,
            },
            Area::Ellipse {
                rect: &r,
                rotation: 0.0,
            },
            Area::Ellipse {
                rect: &r,
                rotation: -1.1,
            },
            Area::Path { points: &triangle },
            Area::Path { points: &concave },
            Area::Path { points: &spike },
            Area::Path { points: &line },
        ];
        for area in areas {
            for by in [0.5, 7.0, 40.0] {
                let grown = area.grown_polygon(w, h, by);
                // The outline of the area, sampled, and points at `by` around it.
                let outline: Vec<(f64, f64)> = match area {
                    Area::Ellipse { rect, rotation } => {
                        let (cx, cy) = centre(rect, w, h);
                        let (a, b) = (rect.width * w / 2.0, rect.height * h / 2.0);
                        (0..360)
                            .map(|i| {
                                let t = i as f64 / 360.0 * 2.0 * core::f64::consts::PI;
                                turn_point(a * t.cos(), b * t.sin(), cx, cy, rotation)
                            })
                            .collect()
                    }
                    _ => area.polygon(w, h),
                };
                for &(x, y) in &outline {
                    for k in 0..64 {
                        let t = k as f64 / 64.0 * 2.0 * core::f64::consts::PI;
                        let (px, py) = (x + by * 0.999 * t.cos(), y + by * 0.999 * t.sin());
                        assert!(
                            inside_polygon(&grown, px, py),
                            "{area:?} by {by}: ({px}, {py}) outside {grown:?}"
                        );
                    }
                }
            }
        }
    }

    #[test]
    fn a_grown_polygon_without_a_distance_is_the_polygon() {
        let r = rect(0.2, 0.3, 0.4, 0.25);
        let a = Area::Rect {
            rect: &r,
            rotation: 0.3,
        };
        assert_eq!(a.grown_polygon(100.0, 50.0, 0.0), a.polygon(100.0, 50.0));
    }
}
