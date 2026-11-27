import { describe, expect, it } from 'vitest';
import { createTokenBucket, withSpendCap } from '../src/rate-limit.js';

/** A clock the test moves by hand, so nothing here waits on real time. */
function clock(start = 0) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe('token bucket', () => {
  it('serves a burst and then refuses', () => {
    const c = clock();
    const b = createTokenBucket({ perMinute: 60, burst: 3, now: c.now });
    expect([b.take(), b.take(), b.take()]).toEqual([true, true, true]);
    expect(b.take()).toBe(false);
  });

  it('refills at the configured rate', () => {
    const c = clock();
    const b = createTokenBucket({ perMinute: 60, burst: 2, now: c.now });
    b.take();
    b.take();
    expect(b.take()).toBe(false);
    c.advance(1000); // 60 a minute is one a second
    expect(b.take()).toBe(true);
    expect(b.take()).toBe(false);
  });

  it('never refills past the burst', () => {
    const c = clock();
    const b = createTokenBucket({ perMinute: 60, burst: 2, now: c.now });
    c.advance(60_000);
    expect([b.take(), b.take()]).toEqual([true, true]);
    expect(b.take()).toBe(false);
  });

  it('reports a retry that is at least a second and in step with the rate', () => {
    const c = clock();
    const b = createTokenBucket({ perMinute: 6, burst: 1, now: c.now }); // one per 10s
    expect(b.take()).toBe(true);
    expect(b.retryAfter()).toBe(10);
    c.advance(5000);
    expect(b.retryAfter()).toBe(5);
  });
});

describe('withSpendCap', () => {
  const ok = async () => new Response('rendered', { status: 200 });

  it('passes a request through while tokens last and refuses after', async () => {
    const c = clock();
    const capped = withSpendCap(ok, createTokenBucket({ perMinute: 60, burst: 1, now: c.now }));
    expect((await capped(new Request('https://x/', { method: 'POST' }))).status).toBe(200);

    const refused = await capped(new Request('https://x/', { method: 'POST' }));
    expect(refused.status).toBe(429);
    expect(refused.headers.get('retry-after')).toBe('1');
    // No CORS header here: the Function URL adds it, and setting it twice is
    // what a browser reads as none at all.
    expect(refused.headers.get('access-control-allow-origin')).toBeNull();
    expect(await refused.json()).toMatchObject({ error: 'RATE_LIMITED' });
  });

  it('never counts a preflight', async () => {
    const c = clock();
    const capped = withSpendCap(ok, createTokenBucket({ perMinute: 60, burst: 1, now: c.now }));
    for (let i = 0; i < 5; i += 1) {
      expect((await capped(new Request('https://x/', { method: 'OPTIONS' }))).status).toBe(200);
    }
    // The single token is still there for the render that follows.
    expect((await capped(new Request('https://x/', { method: 'POST' }))).status).toBe(200);
  });
});
