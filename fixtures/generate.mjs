// Generates the fixture images deterministically. Idempotent: writes a file
// only when its content differs. Run: node fixtures/generate.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'images');

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
/** Encodes RGBA8 as PNG with filter 0 on every row and zlib level 9. */
function png(width, height, rgba, colorType = 6) {
  const bpp = colorType === 6 ? 4 : 3;
  const raw = Buffer.alloc((width * bpp + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * bpp + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const dst = y * (width * bpp + 1) + 1 + x * bpp;
      raw[dst] = rgba[src];
      raw[dst + 1] = rgba[src + 1];
      raw[dst + 2] = rgba[src + 2];
      if (bpp === 4) raw[dst + 3] = rgba[src + 3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function pixels(width, height, fn) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = fn(x, y);
      data.set([r, g, b, a], (y * width + x) * 4);
    }
  }
  return data;
}

const fixtures = {
  'pixel-1x1.png': () =>
    png(
      1,
      1,
      pixels(1, 1, () => [255, 0, 0, 255]),
    ),
  'rgb-gradient-64x48.png': () =>
    png(
      64,
      48,
      pixels(64, 48, (x, y) => [Math.floor((x * 255) / 63), Math.floor((y * 255) / 47), 128, 255]),
      2,
    ),
  'rgba-checker-32x32.png': () =>
    png(
      32,
      32,
      pixels(32, 32, (x, y) => {
        const on = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0;
        return on ? [20, 120, 220, 255] : [220, 120, 20, 96];
      }),
    ),
  'landscape-120x80.png': () =>
    png(
      120,
      80,
      pixels(120, 80, (x, y) => {
        const sky = y < 50;
        const sun = (x - 90) ** 2 + (y - 18) ** 2 < 100;
        if (sun) return [255, 220, 80, 255];
        if (sky) return [90 + Math.floor(y * 2), 150 + Math.floor(y * 1.5), 230, 255];
        return [40 + Math.floor((x % 12) * 4), 120 + Math.floor((y - 50) * 3), 50, 255];
      }),
      2,
    ),
};

/**
 * Inserts an EXIF APP1 segment with Orientation=`orientation` right after the
 * SOI marker of a JPEG. Little-endian TIFF header, one IFD0 entry.
 */
function withExifOrientation(jpeg, orientation) {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('not a JPEG');
  const tiff = Buffer.from([
    0x49,
    0x49,
    0x2a,
    0x00, // "II", 42
    0x08,
    0x00,
    0x00,
    0x00, // IFD0 offset
    0x01,
    0x00, // one entry
    0x12,
    0x01, // tag 0x0112 Orientation
    0x03,
    0x00, // SHORT
    0x01,
    0x00,
    0x00,
    0x00, // count 1
    orientation,
    0x00,
    0x00,
    0x00, // value
    0x00,
    0x00,
    0x00,
    0x00, // next IFD: none
  ]);
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const app1 = Buffer.alloc(4);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), app1, payload, jpeg.subarray(2)]);
}

// Derived fixtures read an existing file from `images/` and transform it.
const derived = {
  'landscape-120x80-exif6.jpg': () =>
    withExifOrientation(readFileSync(join(out, 'landscape-120x80.jpg')), 6),
};

let changed = 0;
for (const [name, make] of [...Object.entries(fixtures), ...Object.entries(derived)]) {
  const bytes = make();
  const path = join(out, name);
  if (existsSync(path) && Buffer.compare(readFileSync(path), bytes) === 0) continue;
  writeFileSync(path, bytes);
  changed++;
  console.log(`wrote ${name} (${bytes.length} bytes)`);
}
console.log(changed === 0 ? 'fixtures: up to date' : `fixtures: ${changed} file(s) written`);
