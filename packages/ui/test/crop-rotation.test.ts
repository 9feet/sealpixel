import { describe, expect, it } from 'vitest';
import { applyDrag } from '../src/tools/crop.js';
import {
  constrainDrag,
  insideImage,
  quarterTurn,
  rotatedBox,
  splitDegrees,
  straighten,
} from '../src/tools/crop-rotation.js';

const image = { width: 120, height: 80 };
const deg = (d: number) => (d * Math.PI) / 180;
/** The rect in output pixels for an angle. */
const pixels = (rect: { width: number; height: number }, angle: number) => {
  const b = rotatedBox(image, angle);
  return { width: rect.width * b.width, height: rect.height * b.height };
};
/** True when every corner of the rect, turned back by −angle, is inside the image. */
const inside = (rect: { x: number; y: number; width: number; height: number }, angle: number) => {
  const b = rotatedBox(image, angle);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const corners = [
    [rect.x, rect.y],
    [rect.x + rect.width, rect.y],
    [rect.x, rect.y + rect.height],
    [rect.x + rect.width, rect.y + rect.height],
  ];
  return corners.every(([u, v]) => {
    const x = (u as number) * b.width - b.width / 2;
    const y = (v as number) * b.height - b.height / 2;
    const bx = x * cos + y * sin;
    const by = -x * sin + y * cos;
    return Math.abs(bx) <= image.width / 2 + 1e-6 && Math.abs(by) <= image.height / 2 + 1e-6;
  });
};

describe('rotatedBox', () => {
  it('is the image at 0° and the image turned at 90°', () => {
    expect(rotatedBox(image, 0)).toEqual({ width: 120, height: 80 });
    const q = rotatedBox(image, deg(90));
    expect(q.width).toBeCloseTo(80, 9);
    expect(q.height).toBeCloseTo(120, 9);
  });
});

describe('straighten', () => {
  const centred = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };

  it('keeps the frame size in pixels when it fits', () => {
    const r = straighten(centred, 0, deg(20), image);
    const before = pixels(centred, 0);
    const after = pixels(r, deg(20));
    expect(after.width).toBeCloseTo(before.width, 9);
    expect(after.height).toBeCloseTo(before.height, 9);
    expect(inside(r, deg(20))).toBe(true);
  });

  it('keeps the frame where it is on the stage', () => {
    // The offset of the frame's centre from the box centre, in pixels, is the same.
    const off = { x: 10, y: -6 };
    const b0 = rotatedBox(image, 0);
    const rect = {
      x: (b0.width / 2 + off.x - 20) / b0.width,
      y: (b0.height / 2 + off.y - 12) / b0.height,
      width: 40 / b0.width,
      height: 24 / b0.height,
    };
    const r = straighten(rect, 0, deg(15), image);
    const b1 = rotatedBox(image, deg(15));
    expect((r.x + r.width / 2) * b1.width - b1.width / 2).toBeCloseTo(off.x, 9);
    expect((r.y + r.height / 2) * b1.height - b1.height / 2).toBeCloseTo(off.y, 9);
  });

  it('shrinks a frame at the corner of the box until it is inside the image, aspect kept', () => {
    const corner = { x: 0, y: 0, width: 0.8, height: 0.75 };
    const r = straighten(corner, 0, deg(30), image);
    const before = pixels(corner, 0);
    const after = pixels(r, deg(30));
    expect(after.width).toBeLessThan(before.width);
    expect(after.width / after.height).toBeCloseTo(before.width / before.height, 9);
    expect(inside(r, deg(30))).toBe(true);
    // Not a collapse: the constraint binds, it does not empty the frame.
    expect(after.width).toBeGreaterThan(before.width / 2);
  });

  it('returns to the original crop when no shrink was needed', () => {
    const r = straighten(straighten(centred, 0, deg(25), image), deg(25), 0, image);
    expect(r.x).toBeCloseTo(centred.x, 9);
    expect(r.y).toBeCloseTo(centred.y, 9);
    expect(r.width).toBeCloseTo(centred.width, 9);
    expect(r.height).toBeCloseTo(centred.height, 9);
  });

  it('is the identity for an unchanged angle when the frame fits', () => {
    const r = straighten(centred, deg(10), deg(10), image);
    expect(r.width).toBeCloseTo(centred.width, 9);
    expect(r.x).toBeCloseTo(centred.x, 9);
  });

  it('moves a frame whose centre would fall outside the image', () => {
    // A tiny frame in the box's corner: at 45° that corner is outside the image.
    const tiny = { x: 0, y: 0, width: 0.05, height: 0.05 };
    const r = straighten(tiny, 0, deg(45), image);
    expect(inside(r, deg(45))).toBe(true);
    expect(r.width).toBeGreaterThan(0);
  });
});

describe('quarterTurn', () => {
  const rect = { x: 0.1, y: 0.2, width: 0.5, height: 0.25 };

  it('turns the rect with the image, clockwise: top-left goes to top-right', () => {
    const r = quarterTurn(rect, 1);
    // Clockwise, (u, v) → (1 − v, u): the old top edge is the new right edge.
    expect(r).toEqual({ x: 1 - (0.2 + 0.25), y: 0.1, width: 0.25, height: 0.5 });
  });

  it('is undone by the opposite turn and completes a circle in four', () => {
    const back = quarterTurn(quarterTurn(rect, 1), -1);
    expect(back.x).toBeCloseTo(rect.x, 12);
    expect(back.y).toBeCloseTo(rect.y, 12);
    let r = rect;
    for (let i = 0; i < 4; i++) r = quarterTurn(r, 1);
    expect(r.x).toBeCloseTo(rect.x, 12);
    expect(r.height).toBeCloseTo(rect.height, 12);
  });
});

describe('straighten without the constraint', () => {
  it('keeps the frame size even where it leaves the image', () => {
    const corner = { x: 0, y: 0, width: 0.8, height: 0.75 };
    const r = straighten(corner, 0, deg(30), image, false);
    const before = pixels(corner, 0);
    const after = pixels(r, deg(30));
    expect(after.width).toBeCloseTo(before.width, 9);
    expect(after.height).toBeCloseTo(before.height, 9);
    expect(insideImage(r, deg(30), image)).toBe(false);
  });
});

describe('constrainDrag', () => {
  const start = { x: 0.3, y: 0.3, width: 0.3, height: 0.3 };
  const angle = deg(30);
  const stageAspect = rotatedBox(image, angle).width / rotatedBox(image, angle).height;
  const apply = (dx: number, dy: number) => applyDrag(start, 'se', dx, dy, null, stageAspect);
  const moveBy = (dx: number, dy: number) => applyDrag(start, 'move', dx, dy, null, stageAspect);

  it('is the free drag while it stays inside', () => {
    expect(constrainDrag(apply, 0.05, 0.05, angle, image)).toEqual(apply(0.05, 0.05));
  });

  it('stops a corner at the edge of the turned image instead of the box', () => {
    const free = apply(0.4, 0.4);
    expect(insideImage(free, angle, image)).toBe(false);
    const held = constrainDrag(apply, 0.4, 0.4, angle, image);
    expect(insideImage(held, angle, image)).toBe(true);
    expect(held.width).toBeGreaterThan(start.width);
    expect(held.width).toBeLessThan(free.width);
  });

  it('slides along the edge: the axis that still has room keeps moving', () => {
    // Pulling right and down until only one direction is blocked still uses
    // the other one fully or nearly so.
    const held = constrainDrag(moveBy, 0.35, 0.02, angle, image);
    const straightRight = constrainDrag(moveBy, 0.35, 0, angle, image);
    expect(held.x).toBeGreaterThan(start.x);
    expect(Math.abs(held.x - straightRight.x)).toBeLessThan(0.05);
    expect(insideImage(held, angle, image)).toBe(true);
  });

  it('does not hold back a frame that starts outside', () => {
    const out = { x: 0, y: 0, width: 0.2, height: 0.2 };
    const applyOut = (dx: number, dy: number) => applyDrag(out, 'move', dx, dy, null, stageAspect);
    expect(constrainDrag(applyOut, 0.3, 0.3, angle, image)).toEqual(applyOut(0.3, 0.3));
  });

  it('changes nothing at 0°, where the box is the image', () => {
    const flat = (dx: number, dy: number) => applyDrag(start, 'se', dx, dy, null, 1.5);
    // Margin 0: the tool never calls this at 0°, where the box is the image.
    expect(constrainDrag(flat, 0.7, 0.7, 0, image, 0)).toEqual(flat(0.7, 0.7));
  });
});

describe('splitDegrees', () => {
  it('keeps the straightening within ±45° and counts the quarters', () => {
    expect(splitDegrees(0)).toEqual({ quarters: 0, fine: 0 });
    expect(splitDegrees(10)).toEqual({ quarters: 0, fine: 10 });
    expect(splitDegrees(-10)).toEqual({ quarters: 0, fine: -10 });
    expect(splitDegrees(100)).toEqual({ quarters: 1, fine: 10 });
    expect(splitDegrees(80)).toEqual({ quarters: 1, fine: -10 });
    expect(splitDegrees(-100)).toEqual({ quarters: -1, fine: -10 });
    expect(splitDegrees(190)).toEqual({ quarters: 2, fine: 10 });
    expect(splitDegrees(-350)).toEqual({ quarters: -4, fine: 10 });
  });

  it('is exact after a quarter turn stored in radians', () => {
    const { quarters, fine } = splitDegrees(((Math.PI / 2) * 180) / Math.PI);
    expect(quarters).toBe(1);
    expect(Math.abs(fine)).toBeLessThan(1e-9);
  });

  it('keeps the slider at the end it was put on', () => {
    // Without a shown value the tie goes to −45° at the nearest quarter.
    expect(splitDegrees(45)).toEqual({ quarters: 1, fine: -45 });
    expect(splitDegrees(45, 45)).toEqual({ quarters: 0, fine: 45 });
    expect(splitDegrees(45, -45)).toEqual({ quarters: 1, fine: -45 });
    expect(splitDegrees(-45, -45)).toEqual({ quarters: 0, fine: -45 });
    expect(splitDegrees(-45, 45)).toEqual({ quarters: -1, fine: 45 });
    expect(splitDegrees(135, -45)).toEqual({ quarters: 2, fine: -45 });
    // Away from the ends the shown value changes nothing.
    expect(splitDegrees(30, -45)).toEqual({ quarters: 0, fine: 30 });
  });
});
