import { describe, expect, it } from 'vitest';
import { newShapeBox, nudgeDelta, sliderAngle, sliderKeys } from '../src/tools/keys.js';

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
