import { describe, expect, it } from 'vitest';
import { dragRect, moveRect } from '../src/tools/crop-drag.js';
import {
  constrainDrag,
  insideImage,
  largestInside,
  quarterTurn,
  rotatedBox,
  splitDegrees,
  turnAboutFrame,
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

describe('turnAboutFrame and a frame at the image centre or in a corner', () => {
  const centred = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };

  it('keeps the frame size in pixels when it fits', () => {
    const r = turnAboutFrame(centred, 0, deg(20), image);
    const before = pixels(centred, 0);
    const after = pixels(r, deg(20));
    expect(after.width).toBeCloseTo(before.width, 9);
    expect(after.height).toBeCloseTo(before.height, 9);
    expect(inside(r, deg(20))).toBe(true);
  });

  it('shrinks a frame at the corner of the box until it is inside the image, aspect kept', () => {
    const corner = { x: 0, y: 0, width: 0.8, height: 0.75 };
    const r = turnAboutFrame(corner, 0, deg(30), image);
    const before = pixels(corner, 0);
    const after = pixels(r, deg(30));
    expect(after.width).toBeLessThan(before.width);
    expect(after.width / after.height).toBeCloseTo(before.width / before.height, 9);
    expect(inside(r, deg(30))).toBe(true);
    // Not a collapse: the constraint binds, it does not empty the frame.
    expect(after.width).toBeGreaterThan(before.width / 2);
  });

  it('returns to the original crop when no shrink was needed', () => {
    const r = turnAboutFrame(turnAboutFrame(centred, 0, deg(25), image), deg(25), 0, image);
    expect(r.x).toBeCloseTo(centred.x, 9);
    expect(r.y).toBeCloseTo(centred.y, 9);
    expect(r.width).toBeCloseTo(centred.width, 9);
    expect(r.height).toBeCloseTo(centred.height, 9);
  });

  it('is the identity for an unchanged angle when the frame fits', () => {
    const r = turnAboutFrame(centred, deg(10), deg(10), image);
    expect(r.width).toBeCloseTo(centred.width, 9);
    expect(r.x).toBeCloseTo(centred.x, 9);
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

describe('constrainDrag', () => {
  const start = { x: 0.3, y: 0.3, width: 0.3, height: 0.3 };
  const angle = deg(30);
  const stageAspect = rotatedBox(image, angle).width / rotatedBox(image, angle).height;
  const apply = (dx: number, dy: number) => dragRect(start, 'se', dx, dy, null, stageAspect);
  const moveBy = (dx: number, dy: number) => moveRect(start, dx, dy);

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
    const applyOut = (dx: number, dy: number) => moveRect(out, dx, dy);
    expect(constrainDrag(applyOut, 0.3, 0.3, angle, image)).toEqual(applyOut(0.3, 0.3));
  });

  it('changes nothing at 0°, where the box is the image', () => {
    const flat = (dx: number, dy: number) => dragRect(start, 'se', dx, dy, null, 1.5);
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

describe('turnAboutFrame', () => {
  /** The source pixel under the centre of a rect, measured from the image centre. */
  const sourceCentre = (
    rect: { x: number; y: number; width: number; height: number },
    angle: number,
  ) => {
    const b = rotatedBox(image, angle);
    const x = (rect.x + rect.width / 2) * b.width - b.width / 2;
    const y = (rect.y + rect.height / 2) * b.height - b.height / 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return { x: x * cos + y * sin, y: -x * sin + y * cos };
  };
  const small = { x: 0.55, y: 0.3, width: 0.2, height: 0.2 };

  it('keeps the source pixel under the frame centre and the size in pixels', () => {
    const turned = turnAboutFrame(small, 0, deg(15), image);
    const before = sourceCentre(small, 0);
    const after = sourceCentre(turned, deg(15));
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
    const px = pixels(turned, deg(15));
    expect(px.width).toBeCloseTo(24, 9);
    expect(px.height).toBeCloseTo(16, 9);
  });

  it('shrinks a frame that no longer fits, about its centre, aspect kept', () => {
    const whole = { x: 0, y: 0, width: 1, height: 1 };
    const turned = turnAboutFrame(whole, 0, deg(20), image);
    expect(inside(turned, deg(20))).toBe(true);
    const px = pixels(turned, deg(20));
    expect(px.width).toBeLessThan(120);
    expect(px.width / px.height).toBeCloseTo(1.5, 6);
    expect(turned.x + turned.width / 2).toBeCloseTo(0.5, 9);
    expect(turned.y + turned.height / 2).toBeCloseTo(0.5, 9);
  });

  it('gives the whole image at 0°: an image with no angle needs no margin', () => {
    const whole = { x: 0, y: 0, width: 1, height: 1 };
    // Each turn of a run starts from the crop before the run, as the tool does.
    const back = turnAboutFrame(whole, 0, 0, image);
    expect(back.x).toBeCloseTo(0, 12);
    expect(back.y).toBeCloseTo(0, 12);
    expect(back.width).toBeCloseTo(1, 12);
    expect(back.height).toBeCloseTo(1, 12);
  });

  it('keeps a margin of one pixel at an angle', () => {
    const whole = { x: 0, y: 0, width: 1, height: 1 };
    const turned = turnAboutFrame(whole, 0, deg(20), image);
    expect(insideImage(turned, deg(20), image, 1)).toBe(true);
    expect(insideImage(turned, deg(20), image, 1.01)).toBe(false);
  });

  it('keeps the size where the frame leaves the image, without the constraint', () => {
    const whole = { x: 0, y: 0, width: 1, height: 1 };
    const px = pixels(turnAboutFrame(whole, 0, deg(20), image, false), deg(20));
    expect(px.width).toBeCloseTo(120, 9);
    expect(px.height).toBeCloseTo(80, 9);
  });

  it('without the constraint, shrinks about its centre a frame that the box has no room for', () => {
    const wide = { x: 0, y: 0, width: 1, height: 0.2 };
    const turned = turnAboutFrame(wide, 0, deg(40), image, false);
    expect(turned.x + turned.width).toBeLessThanOrEqual(1 + 1e-12);
    const px = pixels(turned, deg(40));
    expect(px.width).toBeLessThan(120);
    expect(px.width / px.height).toBeCloseTo(120 / 16, 6);
    // The centre is the source pixel that it was.
    expect(sourceCentre(turned, deg(40)).x).toBeCloseTo(sourceCentre(wide, 0).x, 9);
    expect(sourceCentre(turned, deg(40)).y).toBeCloseTo(sourceCentre(wide, 0).y, 9);
  });

  it('never starts below 0 or ends past 1', () => {
    for (let d = -180; d <= 180; d += 7) {
      for (const rect of [small, { x: 0, y: 0, width: 1, height: 1 }]) {
        const r = turnAboutFrame(rect, 0, deg(d), image);
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width).toBeLessThanOrEqual(1 + 1e-12);
        expect(r.y + r.height).toBeLessThanOrEqual(1 + 1e-12);
      }
    }
  });
});

describe('largestInside', () => {
  it('is the whole image when there is no ratio and no angle', () => {
    expect(largestInside(null, 0, image)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    expect(largestInside(null, deg(90), image)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it('is the largest centred rect of a ratio in an image with no angle', () => {
    const square = largestInside(1, 0, image);
    expect(pixels(square, 0).width).toBeCloseTo(80, 9);
    expect(pixels(square, 0).height).toBeCloseTo(80, 9);
    expect(square.x).toBeCloseTo(1 / 6, 9);
    expect(square.y).toBeCloseTo(0, 9);
    const wide = largestInside(3, 0, image);
    expect(pixels(wide, 0).width).toBeCloseTo(120, 9);
    expect(pixels(wide, 0).height).toBeCloseTo(40, 9);
  });

  it('lies inside the turned image and touches its edge', () => {
    for (const aspect of [null, 1, 16 / 9, 2 / 3]) {
      const r = largestInside(aspect, deg(25), image);
      expect(insideImage(r, deg(25), image, 1)).toBe(true);
      const grown = {
        x: r.x - 0.01 * r.width,
        y: r.y - 0.01 * r.height,
        width: r.width * 1.02,
        height: r.height * 1.02,
      };
      expect(insideImage(grown, deg(25), image, 1)).toBe(false);
      const px = pixels(r, deg(25));
      expect(px.width / px.height).toBeCloseTo(aspect ?? 1.5, 6);
    }
  });

  it('takes the ratio of the turned image when there is no ratio past 45°', () => {
    const px = pixels(largestInside(null, deg(70), image), deg(70));
    expect(px.width / px.height).toBeCloseTo(80 / 120, 6);
  });

  it('is the box when the frame may leave the image', () => {
    expect(largestInside(null, deg(25), image, false)).toEqual({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });
    const b = rotatedBox(image, deg(25));
    const square = pixels(largestInside(1, deg(25), image, false), deg(25));
    expect(square.width).toBeCloseTo(Math.min(b.width, b.height), 9);
    expect(square.height).toBeCloseTo(Math.min(b.width, b.height), 9);
  });
});
