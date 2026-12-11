import { describe, expect, it } from 'vitest';
import {
  dragRect,
  keyDelta,
  moveRect,
  newFrame,
  orientedAspect,
  pulledAspect,
  refitAspect,
  resizeCentred,
  swapOrientation,
} from '../src/tools/crop-drag.js';

const full = { x: 0, y: 0, width: 1, height: 1 };
const mid = { x: 0.2, y: 0.2, width: 0.6, height: 0.6 };
/** A stage of 300 by 200 pixels. */
const SA = 1.5;

const close = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => {
  expect(a.x).toBeCloseTo(b.x, 9);
  expect(a.y).toBeCloseTo(b.y, 9);
  expect(a.width).toBeCloseTo(b.width, 9);
  expect(a.height).toBeCloseTo(b.height, 9);
};

describe('moveRect', () => {
  it('moves the frame and stops at the stage edge', () => {
    expect(moveRect({ x: 0.1, y: 0.1, width: 0.5, height: 0.5 }, 0.7, -0.5)).toEqual({
      x: 0.5,
      y: 0,
      width: 0.5,
      height: 0.5,
    });
  });
});

describe('dragRect on a corner', () => {
  it('keeps the opposite corner where it is', () => {
    close(dragRect(mid, 'se', -0.1, -0.2, null, SA), { x: 0.2, y: 0.2, width: 0.5, height: 0.4 });
    close(dragRect(mid, 'nw', 0.1, 0.2, null, SA), { x: 0.3, y: 0.4, width: 0.5, height: 0.4 });
  });

  it('stops each side at the stage edge', () => {
    close(dragRect(mid, 'se', 2, 2, null, SA), { x: 0.2, y: 0.2, width: 0.8, height: 0.8 });
  });

  it('turns the frame over when the pointer passes the fixed corner', () => {
    close(dragRect(mid, 'se', -0.7, -0.7, null, SA), { x: 0.1, y: 0.1, width: 0.1, height: 0.1 });
  });

  it('does not go below the smallest side', () => {
    const r = dragRect(mid, 'se', -0.6, -0.6, null, SA, { min: 0.01 });
    expect(r.width).toBeCloseTo(0.01, 9);
    expect(r.height).toBeCloseTo(0.01, 9);
  });

  it('does not turn over into a side that has no room', () => {
    const r = dragRect(full, 'se', -2, -2, null, SA, { min: 0.01 });
    close(r, { x: 0, y: 0, width: 0.01, height: 0.01 });
  });

  it('holds a ratio, and the longer pull wins', () => {
    // A square in pixels is 1 wide for 1.5 high in normalised units.
    const wide = dragRect({ x: 0, y: 0, width: 0.2, height: 0.3 }, 'se', 0.2, 0, 1, SA);
    close(wide, { x: 0, y: 0, width: 0.4, height: 0.6 });
    const tall = dragRect({ x: 0, y: 0, width: 0.2, height: 0.3 }, 'se', 0, 0.3, 1, SA);
    close(tall, { x: 0, y: 0, width: 0.4, height: 0.6 });
  });

  it('stops whole at the stage edge with a ratio', () => {
    const r = dragRect({ x: 0, y: 0, width: 0.2, height: 0.3 }, 'se', 5, 5, 1, SA);
    expect(r.width / r.height).toBeCloseTo(1 / SA, 9);
    expect(r.y + r.height).toBeCloseTo(1, 9);
    expect(r.x + r.width).toBeLessThanOrEqual(1);
  });
});

describe('dragRect on an edge', () => {
  it('moves one edge and keeps the other three', () => {
    close(dragRect(mid, 'e', -0.1, 0.3, null, SA), { x: 0.2, y: 0.2, width: 0.5, height: 0.6 });
    close(dragRect(mid, 'n', 0.3, 0.1, null, SA), { x: 0.2, y: 0.3, width: 0.6, height: 0.5 });
  });

  it('with a ratio, the other axis follows equally on both sides', () => {
    const start = { x: 0.3, y: 0.35, width: 0.2, height: 0.3 };
    const r = dragRect(start, 'e', 0.1, 0, 1, SA);
    close(r, { x: 0.3, y: 0.275, width: 0.3, height: 0.45 });
    expect(r.y + r.height / 2).toBeCloseTo(start.y + start.height / 2, 9);
  });

  it('with a ratio, the frame stops when the other axis reaches the stage edge', () => {
    const start = { x: 0.1, y: 0, width: 0.2, height: 0.3 };
    // The middle of the frame is 0.15 from the top, so the height stops at 0.3.
    close(dragRect(start, 'e', 0.5, 0, 1, SA), start);
  });
});

describe('dragRect about the centre', () => {
  it('moves the opposite side the other way', () => {
    close(dragRect(mid, 'e', -0.1, 0, null, SA, { centre: true }), {
      x: 0.3,
      y: 0.2,
      width: 0.4,
      height: 0.6,
    });
    close(dragRect(mid, 'se', -0.1, -0.2, null, SA, { centre: true }), {
      x: 0.3,
      y: 0.4,
      width: 0.4,
      height: 0.2,
    });
  });

  it('stops at the nearer stage edge', () => {
    const start = { x: 0.1, y: 0.2, width: 0.2, height: 0.2 };
    const r = dragRect(start, 'e', 0.9, 0, null, SA, { centre: true });
    close(r, { x: 0, y: 0.2, width: 0.4, height: 0.2 });
  });

  it('holds a ratio', () => {
    const start = { x: 0.4, y: 0.35, width: 0.2, height: 0.3 };
    const r = dragRect(start, 'se', 0.1, 0, 1, SA, { centre: true });
    close(r, { x: 0.3, y: 0.2, width: 0.4, height: 0.6 });
  });
});

describe('orientedAspect', () => {
  const start = { x: 0.2, y: 0.2, width: 0.3, height: 0.3 };

  it('gives landscape for a pull that is wider than tall, in pixels', () => {
    expect(orientedAspect(start, 'se', 0.2, 0, 2 / 3, SA)).toBeCloseTo(3 / 2, 9);
    expect(orientedAspect(start, 'se', 0.2, 0, 3 / 2, SA)).toBeCloseTo(3 / 2, 9);
  });

  it('gives portrait for a pull that is taller than wide', () => {
    expect(orientedAspect(start, 'se', -0.2, 0.3, 3 / 2, SA)).toBeCloseTo(2 / 3, 9);
  });

  it('measures from the opposite corner, so the pull of a north-west handle counts the same', () => {
    expect(orientedAspect(start, 'nw', 0.2, -0.3, 3 / 2, SA)).toBeCloseTo(2 / 3, 9);
  });

  it('leaves the ratio of an edge drag and a square as they are', () => {
    expect(orientedAspect(start, 'e', 0, 0.5, 3 / 2, SA)).toBe(3 / 2);
    expect(orientedAspect(start, 'se', -0.2, 0.3, 1, SA)).toBe(1);
  });
});

describe('keyDelta', () => {
  it('is the key step when there is no ratio, and on an edge', () => {
    expect(keyDelta('se', -0.1, 0, null, SA)).toEqual([-0.1, 0]);
    expect(keyDelta('e', -0.1, 0, 1, SA)).toEqual([-0.1, 0]);
  });

  it('adds the other axis on a corner with a ratio, so one key step changes the frame', () => {
    const start = { x: 0.2, y: 0.2, width: 0.2, height: 0.3 };
    for (const handle of ['se', 'nw', 'ne', 'sw'] as const) {
      // Towards the inside of the frame on the x axis.
      const inwards = handle.includes('e') ? -0.05 : 0.05;
      const [dx, dy] = keyDelta(handle, inwards, 0, 1, SA);
      const r = dragRect(start, handle, dx, dy, 1, SA);
      expect(r.width, handle).toBeCloseTo(0.15, 9);
      expect(r.height, handle).toBeCloseTo(0.225, 9);
    }
    const [dx, dy] = keyDelta('se', 0, -0.06, 1, SA);
    expect(dragRect(start, 'se', dx, dy, 1, SA).height).toBeCloseTo(0.24, 9);
  });
});

describe('dragRect and the limits of the edit log', () => {
  it('never starts below 0 or ends past 1, with a ratio at the stage edge', () => {
    // The first case gave y = -2.78e-17 before the clamp.
    const cases: [
      Parameters<typeof dragRect>[0],
      Parameters<typeof dragRect>[1],
      number,
      number,
    ][] = [[{ x: 0.471, y: 0.0121, width: 0.274, height: 0.331 }, 'e', 0.454, -0.626]];
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
    for (let i = 0; i < 4000; i++) {
      const x = random() * 0.8;
      const y = random() * 0.8;
      cases.push([
        { x, y, width: 0.01 + random() * (0.99 - x), height: 0.01 + random() * (0.99 - y) },
        handles[i % 8] as (typeof handles)[number],
        random() * 3 - 1.5,
        random() * 3 - 1.5,
      ]);
    }
    for (const [start, handle, dx, dy] of cases) {
      for (const centre of [false, true]) {
        const r = dragRect(start, handle, dx, dy, 0.5625, 1.499, { centre });
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width).toBeLessThanOrEqual(1 + 1e-12);
        expect(r.y + r.height).toBeLessThanOrEqual(1 + 1e-12);
        expect(r.width).toBeGreaterThan(0);
        expect(r.height).toBeGreaterThan(0);
      }
    }
  });

  it('takes a smallest side for each axis', () => {
    const r = dragRect(mid, 'se', -0.6, -0.6, null, SA, { min: { x: 0.01, y: 0.02 } });
    expect(r.width).toBeCloseTo(0.01, 9);
    expect(r.height).toBeCloseTo(0.02, 9);
  });
});

describe('dragRect for a key step', () => {
  it('stops at the smallest size and does not turn the frame over', () => {
    let r = { x: 0.2, y: 0.2, width: 0.1, height: 0.1 };
    for (let i = 0; i < 8; i++)
      r = dragRect(r, 'se', -0.04, 0, null, SA, { min: 0.01, turn: false });
    close(r, { x: 0.2, y: 0.2, width: 0.01, height: 0.1 });
    for (let i = 0; i < 8; i++)
      r = dragRect(r, 's', 0, -0.04, null, SA, { min: 0.01, turn: false });
    close(r, { x: 0.2, y: 0.2, width: 0.01, height: 0.01 });
    for (let i = 0; i < 4; i++)
      r = dragRect(r, 'nw', 0.04, 0.04, null, SA, { min: 0.01, turn: false });
    close(r, { x: 0.2, y: 0.2, width: 0.01, height: 0.01 });
  });
});

describe('newFrame', () => {
  it('runs from the press to the pointer, in each direction', () => {
    close(newFrame(0.2, 0.3, 0.6, 0.8, null, SA), { x: 0.2, y: 0.3, width: 0.4, height: 0.5 });
    close(newFrame(0.6, 0.8, 0.2, 0.3, null, SA), { x: 0.2, y: 0.3, width: 0.4, height: 0.5 });
  });

  it('puts a press outside the stage on its edge, and stops there', () => {
    close(newFrame(-0.2, 0.5, 0.3, 1.4, null, SA), { x: 0, y: 0.5, width: 0.3, height: 0.5 });
  });

  it('holds a ratio, and the longer pull gives the size', () => {
    // A square of 0.3 of the height is 0.2 of the width of this stage.
    close(newFrame(0.1, 0.1, 0.15, 0.4, 1, SA), { x: 0.1, y: 0.1, width: 0.2, height: 0.3 });
  });

  it('is at least the smallest side', () => {
    const r = newFrame(0.5, 0.5, 0.5, 0.5, null, SA, { x: 0.01, y: 0.02 });
    expect(r.width).toBeCloseTo(0.01, 9);
    expect(r.height).toBeCloseTo(0.02, 9);
  });
});

describe('pulledAspect', () => {
  it('gives landscape for a pull that is wider than tall in pixels, and portrait otherwise', () => {
    expect(pulledAspect(0.3, 0.3, 2 / 3, SA)).toBeCloseTo(3 / 2, 9);
    expect(pulledAspect(-0.1, 0.3, 3 / 2, SA)).toBeCloseTo(2 / 3, 9);
  });
});

describe('resizeCentred', () => {
  it('keeps the centre', () => {
    close(resizeCentred(mid, 0.2, 0.4), { x: 0.4, y: 0.3, width: 0.2, height: 0.4 });
  });

  it('cuts each axis to the stage on its own', () => {
    close(resizeCentred(mid, 1.5, 0.4), { x: 0, y: 0.3, width: 1, height: 0.4 });
  });

  it('with the ratio kept, cuts both axes by the same factor', () => {
    close(resizeCentred(mid, 2, 1, true), { x: 0, y: 0.25, width: 1, height: 0.5 });
  });

  it('moves a frame in that would leave the stage', () => {
    const corner = { x: 0.8, y: 0.8, width: 0.2, height: 0.2 };
    close(resizeCentred(corner, 0.4, 0.4), { x: 0.6, y: 0.6, width: 0.4, height: 0.4 });
  });
});

describe('refitAspect', () => {
  it('keeps the centre and the area', () => {
    // 0.3 by 0.3 of a 300 by 200 stage is 90 by 60 pixels.
    const start = { x: 0.2, y: 0.3, width: 0.3, height: 0.3 };
    const square = refitAspect(start, 1, SA);
    expect(square.width * 300).toBeCloseTo(square.height * 200, 9);
    expect(square.width * square.height).toBeCloseTo(0.09, 9);
    expect(square.x + square.width / 2).toBeCloseTo(0.35, 9);
    expect(square.y + square.height / 2).toBeCloseTo(0.45, 9);
  });

  it('is smaller, with the ratio, when the area has no room', () => {
    const r = refitAspect(full, 1, SA);
    close(r, { x: 1 / 6, y: 0, width: 2 / 3, height: 1 });
  });
});

describe('swapOrientation', () => {
  it('lets width and height in pixels change places, about the centre', () => {
    // 60 by 120 pixels becomes 120 by 60.
    const tall = { x: 0.4, y: 0.2, width: 0.2, height: 0.6 };
    close(swapOrientation(tall, SA), { x: 0.3, y: 0.35, width: 0.4, height: 0.3 });
  });

  it('is smaller, with the ratio, when the stage has no room', () => {
    // 300 by 200 turned is 200 by 300, which is cut to 133.3 by 200.
    const r = swapOrientation(full, SA);
    expect((r.width * 300) / (r.height * 200)).toBeCloseTo(2 / 3, 9);
    expect(r.height).toBeCloseTo(1, 9);
  });
});
