/**
 * A spend cap for the demo endpoint.
 *
 * The Function URL is unauthenticated and its address ships inside the demo's
 * bundle, so anyone can call it. Reserved concurrency caps how many renders run
 * at once; this caps how many start at all.
 *
 * It is deliberately a global bucket rather than a per-caller one. The goal is
 * a ceiling on cost, and a per-IP limit cannot give that — a caller with many
 * addresses walks past it. Fairness between callers is a different problem and
 * belongs in front of the function, in WAF, not here.
 *
 * The bucket lives in the container, so the effective ceiling is the configured
 * rate times the number of warm containers, which reserved concurrency bounds.
 * With a concurrency of 2 the ceiling is about twice `perMinute`.
 */
export interface TokenBucket {
  /** Takes one token. False when the bucket is empty. */
  take(): boolean;
  /** Whole seconds until the next token, at least 1. */
  retryAfter(): number;
}

export function createTokenBucket(options: {
  perMinute: number;
  /** How many may arrive at once. Defaults to half a minute's worth, minimum 1. */
  burst?: number;
  /** Injectable for the tests. */
  now?: () => number;
}): TokenBucket {
  const perMinute = Math.max(1, options.perMinute);
  const capacity = Math.max(1, options.burst ?? Math.ceil(perMinute / 2));
  const now = options.now ?? Date.now;
  const perMs = perMinute / 60_000;

  let tokens = capacity;
  let last = now();

  const refill = () => {
    const t = now();
    if (t > last) {
      tokens = Math.min(capacity, tokens + (t - last) * perMs);
      last = t;
    }
  };

  return {
    take() {
      refill();
      if (tokens < 1) return false;
      tokens -= 1;
      return true;
    },
    retryAfter() {
      refill();
      if (tokens >= 1) return 1;
      return Math.max(1, Math.ceil((1 - tokens) / perMs / 1000));
    },
  };
}

/**
 * Wraps a fetch handler in the bucket. A preflight is never counted: it carries
 * no body, costs nothing to answer, and refusing it would hide the 429 from the
 * browser behind a CORS error instead of showing it.
 *
 * No CORS headers are set here. The Function URL adds them to every response it
 * returns, and setting them in both places sends each one twice, which a
 * browser rejects as if none were present.
 */
export function withSpendCap(
  inner: (req: Request) => Promise<Response>,
  bucket: TokenBucket,
): (req: Request) => Promise<Response> {
  return async (req) => {
    if (req.method === 'OPTIONS') return inner(req);
    if (bucket.take()) return inner(req);
    const retry = bucket.retryAfter();
    return new Response(
      JSON.stringify({
        error: 'RATE_LIMITED',
        message: `This demo endpoint is rate limited. Try again in ${retry}s, or run @sealpixel/render yourself.`,
      }),
      {
        status: 429,
        headers: {
          'content-type': 'application/json',
          'retry-after': String(retry),
        },
      },
    );
  };
}
