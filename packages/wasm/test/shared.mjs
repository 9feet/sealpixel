// Shared assertions for the Node, Deno and Bun smoke tests. Each runtime
// imports this file and runs `smoke(loadSealpixelWasm, assert)`.
export const IDENTITY_PLAN =
  '{"version":1,"source":{"width":2,"height":1},"bufferScale":1,"stages":[]}';

export async function smoke(loadSealpixelWasm, assertEqual) {
  const wasm = await loadSealpixelWasm();
  assertEqual(typeof wasm.version(), 'string');
  const image = { width: 2, height: 1, data: new Uint8Array([255, 0, 0, 255, 0, 0, 255, 128]) };
  const png = wasm.encode(image, '{"format":"png"}');
  const decoded = wasm.decode(png);
  assertEqual(decoded.width, 2);
  assertEqual(decoded.height, 1);
  assertEqual(decoded.mimeType, 'image/png');
  assertEqual(Array.from(decoded.data), Array.from(image.data));
  const rendered = wasm.renderRgba(decoded, IDENTITY_PLAN);
  assertEqual(Array.from(rendered.data), Array.from(image.data));
  const again = wasm.encode(rendered, '{"format":"png"}');
  assertEqual(wasm.sha256Hex(again), wasm.sha256Hex(png));
  const second = await loadSealpixelWasm();
  assertEqual(second.version(), wasm.version());
  // The ICC profile goes in with `encode` and comes out of `decode`, in every
  // container, and a decode without one reports none.
  assertEqual(decoded.icc, undefined);
  const icc = new Uint8Array(160);
  icc.set([0, 0, 0, 160], 0);
  icc.set([0x52, 0x47, 0x42, 0x20], 16); // 'RGB '
  icc.set([0x61, 0x63, 0x73, 0x70], 36); // 'acsp'
  for (const format of ['png', 'jpeg', 'webp']) {
    const profiled = wasm.decode(wasm.encode(image, `{"format":"${format}"}`, icc));
    assertEqual(Array.from(profiled.icc), Array.from(icc));
    const again = wasm.encode(profiled, `{"format":"${format}"}`, profiled.icc);
    assertEqual(Array.from(wasm.decode(again).icc), Array.from(icc));
  }
  // The build names itself, and the pixel hash covers the size and the pixels.
  const identity = wasm.identity();
  assertEqual(identity.kind, 'wasm');
  assertEqual(typeof identity.version === 'string' && identity.version !== '0.0.0', true);
  assertEqual(/^[0-9a-f]{64}$/.test(identity.binarySha256), true);
  assertEqual(wasm.version(), identity.version);
  assertEqual(/^[0-9a-f]{64}$/.test(wasm.pixelHash(image)), true);
  assertEqual(wasm.pixelHash(image) === wasm.pixelHash(rendered), true);
  return wasm.sha256Hex(png);
}

export function expectCode(fn, code, assertEqual) {
  let caught;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  assertEqual(caught?.name, code);
}

// A crop far larger than the buffer makes the render fail. The core now rejects
// it with TOO_LARGE; before the stage size check it stopped the core instead.
// Either way the asset table must stay usable, so render_rgba holds no borrow
// of it while the pipeline runs.
export const FAILING_PLAN = JSON.stringify({
  version: 1,
  source: { width: 1, height: 1 },
  bufferScale: 1,
  stages: [{ kind: 'crop', rect: { x: 0, y: 0, width: 60000, height: 60000 } }],
});

export async function assetsAfterFailedRender(loadSealpixelWasm, assertEqual) {
  const wasm = await loadSealpixelWasm();
  wasm.assetPut('before-failure', new Uint8Array([4, 5, 6]));
  let failed = false;
  try {
    wasm.renderRgba({ width: 1, height: 1, data: new Uint8Array(4) }, FAILING_PLAN);
  } catch {
    failed = true;
  }
  assertEqual(failed, true);
  wasm.assetPut('after-failure', new Uint8Array([1, 2, 3]));
  assertEqual(wasm.assetHas('after-failure'), true);
  assertEqual(wasm.assetHas('before-failure'), true);
  wasm.assetClear();
  assertEqual(wasm.assetHas('after-failure'), false);
  assertEqual(wasm.assetHas('before-failure'), false);
  const image = { width: 2, height: 1, data: new Uint8Array(8) };
  assertEqual(wasm.renderRgba(image, IDENTITY_PLAN).width, 2);
}

// The shipped binary with one more custom section: a valid core whose sha256
// differs from the shipped one. Instantiation ignores custom sections.
export function variantBinary(shipped) {
  const name = new TextEncoder().encode('sealpixel-test');
  const payload = new Uint8Array([1]);
  const size = 1 + name.length + payload.length;
  return new Uint8Array([...shipped, 0, size, name.length, ...name, ...payload]);
}

export async function rejectionName(promise) {
  try {
    await promise;
  } catch (error) {
    return error.name;
  }
  return undefined;
}
