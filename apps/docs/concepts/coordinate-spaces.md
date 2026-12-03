---
description: "Which space each value of an edit log is in: image space for redact and annotate, crop space for sticker, frame and watermark, source pixels for sizes."
---

# Coordinate spaces

| Space | Range | Used by |
|---|---|---|
| `image` | 0..1 over the source after EXIF orientation | redact, annotate |
| `crop` | 0..1 over the crop output rectangle | sticker, frame, watermark |
| `SourcePx` | pixels of the logical full resolution | stroke widths, font sizes, blur radii, frame thickness |

The renderer knows the logical size and the actual buffer size at every stage and scales `SourcePx` values by their ratio. A 3 px stroke looks the same on a 2048 px working copy and on the 8000 px original. Pixelate cells snap to the logical grid so both show the same blocks. A cell is never smaller than 2 buffer pixels, because the mean of a one-pixel cell is the pixel itself. Below that size, the working copy shows larger blocks than the original.

Resize targets are absolute output pixels. A truth render produces them exactly, also above the source size when `upscale` is true. In preview mode they become a ratio, and a working copy is never upscaled.

## A turned rect or ellipse in `image` space

A redact region and an annotate shape can be a `rect` or an `ellipse` with a `rotation`. The `rect` is in `image` space. The `rotation` is in radians, clockwise on the screen, about the centre of the `rect`. It lies within -2π..2π, one full turn either way. A plan or a log with a larger `rotation` is rejected. The renderer applies the turn in pixels, not in the normalised space. On a source that is not square, a turned rectangle thus stays a rectangle and a turned circle stays a circle. To write the four corners of a turned rectangle, turn them in source pixels, then divide by the source width and height.

## The crop rectangle under rotation

The crop rectangle is normalised to the bounding box of the *rotated* source, not to the source itself: the output is `rect × rotated bounding box`, so the same rectangle covers more pixels the further the image is turned, and a rectangle that touches the box's edge takes in area outside the turned image, which `fill` paints.

The default crop tool therefore writes a new rectangle with every change of angle, and the log stays a plain `crop.set` with `rect` and `rotation`. With the slider, the frame stays where it is on the stage and keeps its size in pixels while the image turns behind it; it then shrinks about its centre, aspect kept, until every corner lies inside the turned image, so turning back restores the original crop unless that shrink had to happen. With the 90° buttons, the crop turns with the image: the output is the previous output turned by a quarter. Handle drags stop at the turned image's edge for the same reason. The crop option `outside: 'allow'` lifts both constraints for a host that wants the painted area. A host that writes `crop.set` itself decides for itself.
