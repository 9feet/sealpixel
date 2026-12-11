import { describe, expect, it, vi } from 'vitest';
import {
  dragBox,
  newShapeBox,
  nudgeDelta,
  screenCorners,
  sliderAngle,
  sliderKeys,
  viewOf,
} from '../src/tools/keys.js';

const stage = { width: 1200, height: 800, zoom: 0.5 };

describe('nudgeDelta', () => {
  it('moves one screen pixel in unit space, ten with Shift', () => {
    expect(nudgeDelta('ArrowRight', false, stage)).toEqual([1 / 600, 0]);
    expect(nudgeDelta('ArrowLeft', false, stage)).toEqual([-1 / 600, 0]);
    expect(nudgeDelta('ArrowDown', false, stage)).toEqual([0, 1 / 400]);
    expect(nudgeDelta('ArrowUp', false, stage)).toEqual([0, -1 / 400]);
    expect(nudgeDelta('ArrowRight', true, stage)).toEqual([10 / 600, 0]);
  });

  it('follows the zoom: a closer view moves less of the image per pixel', () => {
    expect(nudgeDelta('ArrowRight', false, { ...stage, zoom: 2 })).toEqual([1 / 2400, 0]);
  });

  it('is null for other keys and for an empty stage', () => {
    expect(nudgeDelta('a', false, stage)).toBeNull();
    expect(nudgeDelta('Enter', false, stage)).toBeNull();
    expect(nudgeDelta('ArrowRight', false, { width: 0, height: 0, zoom: 1 })).toBeNull();
    expect(nudgeDelta('ArrowRight', false, { ...stage, zoom: 0 })).toBeNull();
  });
});

describe('sliderKeys', () => {
  const run = (key: string, shift = false, start = 10) => {
    let value = start;
    let commits = 0;
    const keys = sliderKeys(
      { min: -180, max: 180, step: 1, largeStep: 15 },
      {
        set: (next) => {
          value = next(value);
        },
        commit: () => {
          commits++;
        },
        escape: () => false,
      },
    );
    // The node environment has no KeyboardEvent; the listeners read only these fields.
    const event = {
      key,
      shiftKey: shift,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      preventDefault: () => {},
      stopPropagation: () => {},
    } as unknown as KeyboardEvent;
    keys.keydown(event);
    keys.keyup(event);
    return { value, commits };
  };

  it('steps by one, by the large step with Shift or a page key, and jumps to the ends', () => {
    expect(run('ArrowRight')).toEqual({ value: 11, commits: 1 });
    expect(run('ArrowUp').value).toBe(11);
    expect(run('ArrowLeft').value).toBe(9);
    expect(run('ArrowDown', true).value).toBe(-5);
    expect(run('PageUp').value).toBe(25);
    expect(run('PageDown').value).toBe(-5);
    expect(run('Home').value).toBe(-180);
    expect(run('End').value).toBe(180);
  });

  it('clamps to the range and ignores other keys', () => {
    expect(run('ArrowRight', true, 175).value).toBe(180);
    expect(run('a')).toEqual({ value: 10, commits: 0 });
  });
});

describe('newShapeBox', () => {
  it('is a square on screen at the centre of the image, a quarter of the shorter side', () => {
    const box = newShapeBox(400, 200, null, null);
    expect(box.width * 400).toBeCloseTo(50);
    expect(box.height * 200).toBeCloseTo(50);
    expect(box.x + box.width / 2).toBeCloseTo(0.5);
    expect(box.y + box.height / 2).toBeCloseTo(0.5);
  });

  it('centres on the part in view and inside the crop', () => {
    const box = newShapeBox(
      400,
      200,
      { x0: 200, y0: -50, x1: 600, y1: 250 },
      {
        x: 0,
        y: 0,
        width: 300,
        height: 100,
      },
    );
    // In view and kept: x 200..300, y 0..100.
    expect((box.x + box.width / 2) * 400).toBeCloseTo(250);
    expect((box.y + box.height / 2) * 200).toBeCloseTo(50);
    expect(box.width * 400).toBeCloseTo(25);
  });

  it('ignores a limit that leaves nothing', () => {
    const box = newShapeBox(400, 200, { x0: 500, y0: 0, x1: 600, y1: 200 }, null);
    expect(box.x + box.width / 2).toBeCloseTo(0.5);
  });
});

describe('sliderAngle', () => {
  const region = { kind: 'path', points: [[0.1, 0.2]] };
  const kept = { id: 'a', degrees: 120, of: JSON.stringify(region) };

  it('is the kept angle while the element is the one it was kept for', () => {
    expect(sliderAngle(kept, 'a', { kind: 'path', points: [[0.1, 0.2]] }, 0)).toBe(120);
  });

  it('falls back to the frame angle for another element or a changed one', () => {
    expect(sliderAngle(kept, 'b', region, 7)).toBe(7);
    expect(sliderAngle(kept, 'a', { kind: 'path', points: [[0.2, 0.2]] }, 7)).toBe(7);
    expect(sliderAngle(null, 'a', region, 7)).toBe(7);
  });
});

describe('a stage that shows the preview turned', () => {
  // A quarter turn: right on the screen is up in the preview.
  const turned = {
    width: 600,
    height: 400,
    zoom: 1,
    axis: -Math.PI / 2,
    vector: (dx: number, dy: number): [number, number] => [dy, -dx],
  };

  it('moves along the screen axes', () => {
    expect(nudgeDelta('ArrowRight', false, turned)).toEqual([0, -1 / 400]);
    const down = nudgeDelta('ArrowDown', true, turned);
    expect(down?.[0]).toBeCloseTo(10 / 600);
    expect(down?.[1]).toBeCloseTo(0);
  });

  it('gives a drag a box with its sides the other way, and no rotation', () => {
    // 60 by 120 preview pixels, so 120 by 60 on screen.
    const { rect, rotation } = dragBox([0.5, 0.5], [0.6, 0.2], turned);
    expect(rotation).toBe(0);
    expect(rect.x).toBeCloseTo(0.5);
    expect(rect.y).toBeCloseTo(0.2);
    expect(rect.width).toBeCloseTo(0.1);
    expect(rect.height).toBeCloseTo(0.3);
  });

  it('keeps a box at the edge of a quarter-turned image in the unit range', () => {
    const { rect, rotation } = dragBox([0.1, 0.1], [0.9, 0.9], {
      ...turned,
      width: 1200,
      height: 800,
    });
    expect(rotation).toBe(0);
    expect(rect.x).toBeCloseTo(0.1);
    expect(rect.y).toBeCloseTo(0.1);
    expect(rect.width).toBeCloseTo(0.8);
    expect(rect.height).toBeCloseTo(0.8);
  });

  it('gives a box on a flipped stage no rotation, and text on a half turn the half turn', () => {
    const flipped = {
      width: 600,
      height: 400,
      zoom: 1,
      vector: (dx: number, dy: number): [number, number] => [-dx, dy],
    };
    expect(dragBox([0.2, 0.2], [0.5, 0.5], flipped).rotation).toBe(0);
    const half = {
      width: 600,
      height: 400,
      zoom: 1,
      vector: (dx: number, dy: number): [number, number] => [-dx, -dy],
    };
    expect(dragBox([0.2, 0.2], [0.5, 0.5], half).rotation).toBe(0);
    expect(Math.abs(dragBox([0.2, 0.2], [0.5, 0.5], half, undefined, true).rotation)).toBeCloseTo(
      Math.PI,
    );
  });

  it('turns a box on a tilted stage, and moves it in at the edge of the image', () => {
    const a = 0.3;
    const tilted = {
      width: 600,
      height: 400,
      zoom: 1,
      // Right on the screen is turned by -0.3 in the preview.
      vector: (dx: number, dy: number): [number, number] => [
        Math.cos(a) * dx + Math.sin(a) * dy,
        -Math.sin(a) * dx + Math.cos(a) * dy,
      ],
    };
    const p: [number, number] = [0.5, 0.5];
    // 120 to the right and 60 down on screen.
    const [vx, vy] = tilted.vector(120, 60);
    const q: [number, number] = [0.5 + vx / 600, 0.5 + vy / 400];
    const { rect, rotation } = dragBox(p, q, tilted);
    expect(rotation).toBeCloseTo(-a);
    expect(rect.width * 600).toBeCloseTo(120);
    expect(rect.height * 400).toBeCloseTo(60);
    expect(rect.x + rect.width / 2).toBeCloseTo((p[0] + q[0]) / 2);

    const edge = dragBox([0, 0.4], [0.02, 1], tilted).rect;
    expect(edge.x).toBeGreaterThanOrEqual(0);
    expect(edge.y).toBeGreaterThanOrEqual(0);
    expect(edge.x + edge.width).toBeLessThanOrEqual(1);
    expect(edge.y + edge.height).toBeLessThanOrEqual(1);
  });

  it('gives the same box as before on a stage with no turn', () => {
    const stage = { width: 600, height: 400, zoom: 1 };
    // The same arithmetic as before the stage had a turn.
    expect(dragBox([0.6, 0.5], [0.2, 0.25], stage)).toEqual({
      rect: { x: 0.2, y: 0.25, width: Math.abs(0.2 - 0.6), height: Math.abs(0.25 - 0.5) },
      rotation: 0,
    });
    expect(dragBox([0.2, 0.2], [0.2, 0.2], stage, { width: 0.3, height: 0.1 }).rect).toEqual({
      x: 0.2,
      y: 0.2,
      width: 0.3,
      height: 0.1,
    });
  });

  it('grows a small box to the right and down on screen', () => {
    const { rect } = dragBox([0.5, 0.5], [0.5, 0.5], turned, { width: 0.1, height: 0.1 });
    // 60 wide and 40 high on screen: 40 by 60 in the preview, up and to the right of the point.
    expect(rect.width * 600).toBeCloseTo(40);
    expect(rect.height * 400).toBeCloseTo(60);
    expect((rect.x + rect.width / 2) * 600).toBeCloseTo(300 + 20);
    expect((rect.y + rect.height / 2) * 400).toBeCloseTo(200 - 30);
  });

  it('gives the corners of a square box that dragBox turns back into the box', () => {
    const box = { x: 0.4, y: 0.35, width: 0.2, height: 0.3 };
    const [a, b] = screenCorners(box, turned);
    const { rect } = dragBox(a, b, turned);
    expect(rect.x).toBeCloseTo(box.x);
    expect(rect.y).toBeCloseTo(box.y);
    expect(rect.width).toBeCloseTo(box.width);
    expect(rect.height).toBeCloseTo(box.height);
  });
});

describe('viewOf', () => {
  // The tests run without a DOM. `viewOf` only needs the class and the host.
  class FakeShadowRoot {
    host = {
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        right: 900,
        bottom: 600,
        width: 900,
        height: 600,
      }),
    };
  }
  vi.stubGlobal('ShadowRoot', FakeShadowRoot);
  const root = new FakeShadowRoot();
  const el = { getRootNode: () => root } as unknown as Element;

  it('is the box of the stage in preview pixels on a straight stage', () => {
    expect(viewOf(el, (x, y) => ({ x: x * 2, y: y * 2 }))).toEqual({
      x0: 0,
      y0: 0,
      x1: 1800,
      y1: 1200,
    });
  });

  it('is a square in the middle of the view on a tilted stage', () => {
    const a = 0.55;
    const toImage = (x: number, y: number) => ({
      x: 600 + Math.cos(a) * (x - 450) + Math.sin(a) * (y - 300),
      y: 400 - Math.sin(a) * (x - 450) + Math.cos(a) * (y - 300),
    });
    const view = viewOf(el, toImage);
    expect(view).not.toBeNull();
    if (!view) return;
    // About the middle of the stage, and a side of the same order as the stage.
    expect((view.x0 + view.x1) / 2).toBeCloseTo(600);
    expect((view.y0 + view.y1) / 2).toBeCloseTo(400);
    expect(view.x1 - view.x0).toBeCloseTo(600 / Math.SQRT2);
    expect(view.y1 - view.y0).toBeCloseTo(600 / Math.SQRT2);
  });
});
