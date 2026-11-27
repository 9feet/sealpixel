/**
 * Runs third-party kernels between core segments: JavaScript functions, or
 * WebAssembly modules implementing the Sealpixel kernel ABI v1
 * (`sealpixel_alloc`, `sealpixel_free`, `sealpixel_run`, `sealpixel_kernel_abi`).
 * WASM kernels transform the RGBA buffer in place; dimensions never change.
 */
import type { RgbaBuffer } from '@sealpixel/wasm';
import { SealpixelError } from './errors.js';
import type { AnyPlugin, KernelContext, StageParams } from './plugin.js';

interface KernelExports {
  memory: WebAssembly.Memory;
  sealpixel_alloc(len: number): number;
  sealpixel_free(ptr: number, len: number): void;
  sealpixel_run(
    imgPtr: number,
    width: number,
    height: number,
    paramsPtr: number,
    paramsLen: number,
  ): number;
  sealpixel_kernel_abi?(): number;
}

const instances = new Map<string, Promise<KernelExports>>();

/** Runs `plugin.kernel` on `image` with `params`. */
export async function runExternalKernel(
  plugin: AnyPlugin,
  image: RgbaBuffer,
  params: StageParams,
  ctx: KernelContext,
): Promise<RgbaBuffer> {
  const kernel = plugin.kernel;
  if (kernel.kind === 'js') return kernel.run(image, params, ctx);
  if (kernel.kind !== 'wasm') {
    throw new SealpixelError(
      'INVALID_EDIT_LOG',
      `plugin "${plugin.id}" has a core kernel but no core stage`,
    );
  }
  const exports = await instantiate(plugin.id, kernel.module);
  const paramsBytes = new TextEncoder().encode(JSON.stringify(params));
  const len = image.data.byteLength;
  const imgPtr = exports.sealpixel_alloc(len);
  const paramsPtr = exports.sealpixel_alloc(paramsBytes.byteLength);
  try {
    new Uint8Array(exports.memory.buffer, imgPtr, len).set(image.data);
    new Uint8Array(exports.memory.buffer, paramsPtr, paramsBytes.byteLength).set(paramsBytes);
    const status = exports.sealpixel_run(
      imgPtr,
      image.width,
      image.height,
      paramsPtr,
      paramsBytes.byteLength,
    );
    if (status !== 0) {
      throw new SealpixelError('KERNEL_FAILED', `plugin "${plugin.id}" kernel returned ${status}`, {
        status,
      });
    }
    // Re-read the buffer: memory may have grown and detached the old view.
    const out = new Uint8Array(len);
    out.set(new Uint8Array(exports.memory.buffer, imgPtr, len));
    return { width: image.width, height: image.height, data: out };
  } finally {
    exports.sealpixel_free(imgPtr, len);
    exports.sealpixel_free(paramsPtr, paramsBytes.byteLength);
  }
}

function instantiate(id: string, load: () => Promise<WebAssembly.Module>): Promise<KernelExports> {
  let pending = instances.get(id);
  if (!pending) {
    pending = (async () => {
      const module = await load();
      const instance = await WebAssembly.instantiate(module, {});
      const exports = instance.exports as unknown as KernelExports;
      for (const name of [
        'memory',
        'sealpixel_alloc',
        'sealpixel_free',
        'sealpixel_run',
      ] as const) {
        if (!(name in exports)) {
          throw new SealpixelError(
            'KERNEL_FAILED',
            `plugin "${id}" kernel module lacks export "${name}"`,
          );
        }
      }
      const abi = exports.sealpixel_kernel_abi?.() ?? 1;
      if (abi !== 1)
        throw new SealpixelError(
          'KERNEL_FAILED',
          `plugin "${id}" kernel ABI ${abi} is not supported`,
        );
      return exports;
    })().catch((error) => {
      instances.delete(id);
      throw error;
    });
    instances.set(id, pending);
  }
  return pending;
}

/** Drops cached kernel instances (tests, hot reload). */
export function resetExternalKernels(): void {
  instances.clear();
}
