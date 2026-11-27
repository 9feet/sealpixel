import { describe, expect, it } from 'vitest';
import { PNG_KEYWORD, PNG_KEYWORD_LEGACY, readEmbeddedEditLog } from '../src/embedded.js';

const enc = new TextEncoder();

function chunk(kind: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  new DataView(out.buffer).setUint32(0, data.length);
  out.set(enc.encode(kind), 4);
  out.set(data, 8);
  return out; // CRC left zero: the header scan does not verify it
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function pngWithItxt(keyword: string, text: string): Uint8Array {
  const itxt = concat([enc.encode(keyword), new Uint8Array([0, 0, 0, 0, 0]), enc.encode(text)]);
  return concat([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0])),
    chunk('iTXt', itxt),
    chunk('IEND', new Uint8Array()),
  ]);
}

function jpegWithXmp(xmp: string): Uint8Array {
  const payload = concat([enc.encode('http://ns.adobe.com/xap/1.0/\0'), enc.encode(xmp)]);
  const len = payload.length + 2;
  return concat([
    new Uint8Array([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 0xff]),
    payload,
    new Uint8Array([0xff, 0xd9]),
  ]);
}

describe('embedded edit log: legacy keys', () => {
  it('reads the legacy PNG keyword and the current one', () => {
    expect(readEmbeddedEditLog(pngWithItxt(PNG_KEYWORD_LEGACY, '{"log":1}'))).toBe('{"log":1}');
    expect(readEmbeddedEditLog(pngWithItxt(PNG_KEYWORD, '{"log":2}'))).toBe('{"log":2}');
    expect(readEmbeddedEditLog(pngWithItxt('other:key', '{"log":3}'))).toBeNull();
  });

  it('reads the legacy XMP attribute and the current one', () => {
    const packet = (ns: string) =>
      `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description xmlns:${ns}="https://${ns}.dev/ns/1.0/" ${ns}:editLog="{&quot;a&quot;:1}"/></rdf:RDF></x:xmpmeta>`;
    expect(readEmbeddedEditLog(jpegWithXmp(packet('pincel')))).toBe('{"a":1}');
    expect(readEmbeddedEditLog(jpegWithXmp(packet('sealpixel')))).toBe('{"a":1}');
  });
});
