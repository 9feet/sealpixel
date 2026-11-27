import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadSealpixelWasm } from '@sealpixel/wasm';
import { describe, expect, it } from 'vitest';
import { estimateMemoryMB, readImageSize } from '../src/image-size.js';

const fixtures = join(import.meta.dirname, '..', '..', '..', 'fixtures', 'images');

describe('readImageSize', () => {
  it('reads PNG, JPEG and WebP headers without decoding', async () => {
    expect(
      readImageSize(new Uint8Array(readFileSync(join(fixtures, 'landscape-120x80.png')))),
    ).toEqual({ width: 120, height: 80, mimeType: 'image/png' });
    expect(
      readImageSize(new Uint8Array(readFileSync(join(fixtures, 'landscape-120x80.jpg')))),
    ).toEqual({ width: 120, height: 80, mimeType: 'image/jpeg' });
    expect(
      readImageSize(new Uint8Array(readFileSync(join(fixtures, 'landscape-120x80-exif6.jpg')))),
    ).toMatchObject({ width: 120, height: 80 });
    const wasm = await loadSealpixelWasm();
    const webp = wasm.encode(
      { width: 37, height: 21, data: new Uint8Array(37 * 21 * 4).fill(90) },
      '{"format":"webp"}',
    );
    expect(readImageSize(webp)).toEqual({ width: 37, height: 21, mimeType: 'image/webp' });
    expect(() => readImageSize(new Uint8Array([1, 2, 3, 4]))).toThrow(
      expect.objectContaining({ name: 'UNSUPPORTED_FORMAT' }),
    );
  });

  it('estimates memory per the documented table', () => {
    expect(estimateMemoryMB(4000, 3000)).toBe(544);
    expect(estimateMemoryMB(6000, 4000)).toBe(832);
    expect(estimateMemoryMB(8660, 5774)).toBe(1457);
  });
});
