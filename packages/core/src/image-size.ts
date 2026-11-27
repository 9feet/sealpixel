/**
 * Reads width, height and container from the first bytes of a PNG, JPEG or
 * WebP without decoding pixels. Used to enforce size limits before decoding.
 * EXIF orientation is not applied; callers only need the pixel count.
 */
import { SealpixelError } from './errors.js';

export interface ImageSize {
  width: number;
  height: number;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
}

export function readImageSize(bytes: Uint8Array): ImageSize {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { width: view.getUint32(16), height: view.getUint32(20), mimeType: 'image/png' };
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let pos = 2;
    while (pos + 9 < bytes.length) {
      if (bytes[pos] !== 0xff) {
        pos++;
        continue;
      }
      const marker = bytes[pos + 1] as number;
      if (
        marker === 0xd8 ||
        (marker >= 0xd0 && marker <= 0xd7) ||
        marker === 0x01 ||
        marker === 0xff
      ) {
        pos += marker === 0xff ? 1 : 2;
        continue;
      }
      const len = view.getUint16(pos + 2);
      const isSof =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof) {
        return {
          height: view.getUint16(pos + 5),
          width: view.getUint16(pos + 7),
          mimeType: 'image/jpeg',
        };
      }
      if (marker === 0xd9 || marker === 0xda) break;
      pos += 2 + len;
    }
    throw new SealpixelError('DECODE_FAILED', 'JPEG has no frame header');
  }
  if (bytes.length >= 30 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') {
    const chunk = ascii(bytes, 12, 16);
    if (chunk === 'VP8 ') {
      return {
        width: view.getUint16(26, true) & 0x3fff,
        height: view.getUint16(28, true) & 0x3fff,
        mimeType: 'image/webp',
      };
    }
    if (chunk === 'VP8L') {
      const b0 = bytes[21] as number;
      const b1 = bytes[22] as number;
      const b2 = bytes[23] as number;
      const b3 = bytes[24] as number;
      const width = 1 + (((b1 & 0x3f) << 8) | b0);
      const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
      return { width, height, mimeType: 'image/webp' };
    }
    if (chunk === 'VP8X') {
      const width =
        1 + ((bytes[24] as number) | ((bytes[25] as number) << 8) | ((bytes[26] as number) << 16));
      const height =
        1 + ((bytes[27] as number) | ((bytes[28] as number) << 8) | ((bytes[29] as number) << 16));
      return { width, height, mimeType: 'image/webp' };
    }
  }
  throw new SealpixelError('UNSUPPORTED_FORMAT', 'unknown container');
}

/**
 * Peak memory a server render needs: 24 bytes per pixel, six RGBA buffers of
 * the image, plus the runtime. Measured on Node 24: 12 wasm bytes per pixel
 * for the heaviest stage, the decoded and the rendered image in JS, and the
 * encoder. Lambda sizes: 12 MP needs 1024 MB, 24 MP 1769 MB, 50 MP 2048 MB.
 */
export function estimateMemoryMB(width: number, height: number): number {
  const megapixels = (width * height) / 1e6;
  return Math.ceil(megapixels * 6 * 4 + 256);
}

function ascii(bytes: Uint8Array, start: number, end: number): string {
  let s = '';
  for (let i = start; i < end; i++) s += String.fromCharCode(bytes[i] as number);
  return s;
}
