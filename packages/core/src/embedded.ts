/**
 * Reads the edit log Sealpixel embeds in exported files (PNG iTXt, JPEG APP1
 * XMP, WebP XMP chunk). A header scan only: no pixel decoding, no wasm.
 * Mirrors `sealpixel_core::codec::embedded`.
 */
import { SealpixelError } from './errors.js';
import type { Registry } from './registry.js';
import type { EditLog, History } from './types.js';

export const PNG_KEYWORD = 'sealpixel:editlog';
/** Keyword written by releases before the rename (Pincel). Read, never written. */
export const PNG_KEYWORD_LEGACY = 'pincel:editlog';
const XMP_HEADER = 'http://ns.adobe.com/xap/1.0/\0';
const ATTR = 'sealpixel:editLog="';
const ATTR_LEGACY = 'pincel:editLog="';

/** The raw embedded text, or null when the file carries none. */
export function readEmbeddedEditLog(bytes: Uint8Array): string | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return readPng(bytes);
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return readJpeg(bytes);
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') {
    return readWebp(bytes);
  }
  throw new SealpixelError('UNSUPPORTED_FORMAT', 'unknown container');
}

/**
 * Parses and validates an embedded `{ log, index }` state through `registry`.
 * Returns null when nothing is embedded.
 */
export function readEmbeddedState(bytes: Uint8Array, registry: Registry): History | null {
  const text = readEmbeddedEditLog(bytes);
  if (text === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new SealpixelError('INVALID_EDIT_LOG', `embedded edit log is not JSON: ${String(error)}`);
  }
  const state = value as { log?: unknown; index?: unknown };
  const log: EditLog = registry.parseEditLog(state.log);
  const index = typeof state.index === 'number' ? state.index : log.ops.length;
  return { log, index: Math.max(0, Math.min(Math.floor(index), log.ops.length)) };
}

function readPng(bytes: Uint8Array): string | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 8;
  while (pos + 8 <= bytes.length) {
    const len = view.getUint32(pos);
    const kind = ascii(bytes, pos + 4, pos + 8);
    const start = pos + 8;
    const end = start + len;
    if (end > bytes.length) return null;
    if (kind === 'iTXt') {
      const data = bytes.subarray(start, end);
      const nul = data.indexOf(0);
      const keyword = nul > 0 ? ascii(data, 0, nul) : '';
      if (keyword === PNG_KEYWORD || keyword === PNG_KEYWORD_LEGACY) {
        let i = nul + 1;
        const compressed = data[i] !== 0;
        i += 2;
        i = data.indexOf(0, i) + 1; // language tag
        i = data.indexOf(0, i) + 1; // translated keyword
        if (compressed || i <= 0) return null;
        return new TextDecoder().decode(data.subarray(i));
      }
    }
    if (kind === 'IEND') return null;
    pos = end + 4;
  }
  return null;
}

function readJpeg(bytes: Uint8Array): string | null {
  let pos = 2;
  while (pos + 4 <= bytes.length) {
    if (bytes[pos] !== 0xff) return null;
    const marker = bytes[pos + 1];
    if (marker === 0xda || marker === 0xd9) return null;
    const len = ((bytes[pos + 2] as number) << 8) | (bytes[pos + 3] as number);
    const start = pos + 4;
    const end = pos + 2 + len;
    if (end > bytes.length) return null;
    if (marker === 0xe1 && ascii(bytes, start, start + XMP_HEADER.length) === XMP_HEADER) {
      const xmp = new TextDecoder().decode(bytes.subarray(start + XMP_HEADER.length, end));
      const payload = payloadFromXmp(xmp);
      if (payload !== null) return payload;
    }
    pos = end;
  }
  return null;
}

function readWebp(bytes: Uint8Array): string | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 12;
  while (pos + 8 <= bytes.length) {
    const kind = ascii(bytes, pos, pos + 4);
    const len = view.getUint32(pos + 4, true);
    const start = pos + 8;
    const end = start + len;
    if (end > bytes.length) return null;
    if (kind === 'XMP ')
      return payloadFromXmp(new TextDecoder().decode(bytes.subarray(start, end)));
    pos = end + (len & 1);
  }
  return null;
}

/** Files written before the rename carry `pincel:editLog`; both attributes read back. */
function payloadFromXmp(xmp: string): string | null {
  let attr = ATTR;
  let at = xmp.indexOf(attr);
  if (at < 0) {
    attr = ATTR_LEGACY;
    at = xmp.indexOf(attr);
  }
  if (at < 0) return null;
  const start = at + attr.length;
  const end = xmp.indexOf('"', start);
  if (end < 0) return null;
  return xmp
    .slice(start, end)
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

function startsWith(bytes: Uint8Array, prefix: number[]): boolean {
  return prefix.every((b, i) => bytes[i] === b);
}

function ascii(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  for (let i = start; i < end && i < bytes.length; i++)
    out += String.fromCharCode(bytes[i] as number);
  return out;
}
