/**
 * The limits of the demo endpoint, shared by the Lambda and the local route.
 *
 * 48 MP is what a 3008 MB function is sized for. `estimateMemoryMB` gives
 * about 1390 MB for 48 MP. Measured when the manifest still carried a
 * 47.1 MP sample (8384 × 5612, which needs 1386 MB): a local Node process
 * peaked at 1.3 GB for it and at 2.0 GB when 45 MP and 47 MP renders
 * alternate, because the WebAssembly memory keeps its high-water mark.
 * 3008 MB leaves room for both. The one sample today is 25.3 MP; the limit
 * stays, so the endpoint accepts what the function is sized for.
 */
export const DEMO_LIMITS = {
  maxMegapixels: 48,
  maxBytes: 60e6,
} as const;

/**
 * The request carries the log and an image id, not the image. 1 MB is far
 * above any log the editor writes.
 */
export const MAX_BODY_BYTES = 1024 * 1024;

/**
 * A 47 MP render (the former largest sample) with the full pipeline took 8.4 to 9.7 s on one core of an
 * Apple M-series laptop (decode 0.6 s, render 7.2 to 8.3 s, encode 0.5 to
 * 0.8 s). A Lambda core is slower, so the abort comes at 45 s, and the
 * function timeout in sst.config.ts is 60 s.
 */
export const RENDER_TIMEOUT_MS = 45_000;

/**
 * Signing hashes the original and the render and, with a timestamp authority,
 * waits on the network. 45 s of render plus this stay inside the 60 s of the
 * function. A signing that runs longer, or fails, leaves the render unsigned.
 */
export const SIGN_TIMEOUT_MS = 10_000;
