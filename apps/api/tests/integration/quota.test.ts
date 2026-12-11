import { describe, expect, it } from 'vitest';
import { createLimiter } from '../../src/quota/limiter.ts';
import { ANONYMOUS_PLAN } from '../../src/quota/plans.ts';
import { MemoryStore, type QuotaStore } from '../../src/quota/store.ts';
import type { Subject } from '../../src/quota/types.ts';
import { post, T0, testApp } from '../helpers.ts';

const anon: Subject = { type: 'anon-ip', hash: 'a'.repeat(64) };

function recordingStore(
  now: () => number,
): QuotaStore & { calls: Array<{ key: string; ttl: number }> } {
  const inner = new MemoryStore(now);
  const calls: Array<{ key: string; ttl: number }> = [];
  return {
    calls,
    async increment(key, ttl) {
      calls.push({ key, ttl });
      return inner.increment(key, ttl);
    },
  };
}

describe('quota limiter', () => {
  it('uses the anonymous plan from the spec', () => {
    expect(ANONYMOUS_PLAN).toEqual({
      id: 'anonymous',
      limits: {
        inspect: { hour: 10, day: 50 },
        local: { hour: 600 },
        metrics: { hour: 300 },
        // v2 network tools (002/T012, research R9)
        headers: { hour: 10, day: 50 },
        metadata: { hour: 10, day: 50 },
        tls: { hour: 10, day: 50 },
        dns: { hour: 10, day: 50 },
        security: { hour: 10, day: 50 },
        // 010: URL Reputation (research R10)
        reputation: { hour: 10, day: 50 },
        check: { hour: 10, day: 50 },
        // 005: requests to /v1/batches other than creating one.
        batches: { hour: 60 },
        // 006: asking for access to an account, and the account's own requests.
        account: { hour: 600 },
        'account-sign-in': { hour: 10, day: 30 },
        'account-sign-in-email': { hour: 5, day: 10 },
        // 007: saving to the history; anonymous has no history, this is only the fallback.
        'history-save': { hour: 60 },
        // 008: generating reports; anonymous has none, this is only the fallback.
        reports: { hour: 30 },
        // 009: opening Checkout or the Customer Portal; anonymous has none, only the fallback.
        billing: { hour: 20 },
        // 009: the payment provider's webhook, per IP.
        'billing-webhook': { hour: 600 },
      },
    });
  });

  it('refunds one use in every window, never below zero (002/T072)', async () => {
    const now = T0;
    const limiter = createLimiter({ store: new MemoryStore(() => now), now: () => now });
    await limiter.consume(anon, 'dns');
    await limiter.consume(anon, 'dns');
    await limiter.refund(anon, 'dns');
    expect(await limiter.consume(anon, 'dns')).toMatchObject({ remaining: 8 });
    await limiter.refund(anon, 'tls'); // nothing consumed: stays at zero
    expect(await limiter.consume(anon, 'tls')).toMatchObject({ remaining: 9 });
  });

  it('keeps every v2 network tool in its own bucket (FR-005)', async () => {
    const now = T0;
    const limiter = createLimiter({ store: new MemoryStore(() => now), now: () => now });
    for (let i = 1; i <= 10; i++)
      expect(await limiter.consume(anon, 'headers')).toMatchObject({ allowed: true });
    expect(await limiter.consume(anon, 'headers')).toMatchObject({ allowed: false });
    for (const bucket of ['inspect', 'metadata', 'tls', 'dns', 'security', 'reputation'] as const) {
      const decision = await limiter.consume(anon, bucket);
      expect(decision).toMatchObject({ allowed: true, limit: 10, remaining: 9 });
      expect(Object.keys(decision).sort()).toEqual([
        'allowed',
        'limit',
        'remaining',
        'resetSeconds',
      ]);
    }
  });

  it('counts in fixed hour and day windows with a TTL equal to the remaining window', async () => {
    const now = T0 + 25 * 60 * 1000; // 10:25 UTC
    const store = recordingStore(() => now);
    const limiter = createLimiter({ store, now: () => now });
    await limiter.consume(anon, 'inspect');
    const hourStart = Math.floor(now / 1000 / 3600) * 3600;
    const dayStart = Math.floor(now / 1000 / 86_400) * 86_400;
    expect(store.calls).toEqual([
      { key: `quota:inspect:hour:${hourStart}:anon-ip:${anon.hash}`, ttl: 35 * 60 },
      {
        key: `quota:inspect:day:${dayStart}:anon-ip:${anon.hash}`,
        ttl: dayStart + 86_400 - now / 1000,
      },
    ]);
  });

  it('allows 10 inspections per hour and reports the most restrictive window', async () => {
    let now = T0;
    const limiter = createLimiter({ store: new MemoryStore(() => now), now: () => now });
    for (let i = 1; i <= 10; i++) {
      const d = await limiter.consume(anon, 'inspect');
      expect(d).toMatchObject({ allowed: true, limit: 10, remaining: 10 - i });
    }
    const denied = await limiter.consume(anon, 'inspect');
    expect(denied).toMatchObject({
      allowed: false,
      limit: 10,
      remaining: 0,
      retryAfterSeconds: 3600,
    });
    now += 3600 * 1000;
    expect(await limiter.consume(anon, 'inspect')).toMatchObject({ allowed: true });
  });

  it('enforces 50 inspections per day across hours', async () => {
    let now = T0;
    const limiter = createLimiter({ store: new MemoryStore(() => now), now: () => now });
    for (let hour = 0; hour < 5; hour++) {
      for (let i = 0; i < 10; i++)
        expect((await limiter.consume(anon, 'inspect')).allowed).toBe(true);
      now += 3600 * 1000;
    }
    const denied = await limiter.consume(anon, 'inspect');
    expect(denied).toMatchObject({ allowed: false, limit: 50 });
    expect(denied.retryAfterSeconds).toBe(
      Math.floor(T0 / 86_400_000) * 86_400 + 86_400 - now / 1000,
    );
  });

  it('does not count refused requests in any window, so retrying cannot spend the day', async () => {
    let now = T0;
    const limiter = createLimiter({ store: new MemoryStore(() => now), now: () => now });
    for (let i = 0; i < 10; i++)
      expect((await limiter.consume(anon, 'inspect')).allowed).toBe(true);
    for (let i = 0; i < 50; i++) {
      const refused = await limiter.consume(anon, 'inspect');
      expect(refused).toMatchObject({ allowed: false, limit: 10, remaining: 0 });
    }
    now += 3600 * 1000;
    // 10 used, 40 left today: the next hour gets its 10 again.
    for (let i = 1; i <= 10; i++)
      expect(await limiter.consume(anon, 'inspect')).toMatchObject({
        allowed: true,
        remaining: 10 - i,
      });
  });

  it('expires counters in the memory store', async () => {
    let now = T0;
    const store = new MemoryStore(() => now);
    expect(await store.increment('k', 10)).toBe(1);
    expect(await store.increment('k', 10)).toBe(2);
    now += 10_000;
    expect(await store.increment('k', 10)).toBe(1);
  });
});

describe('batch reservations (005, research R7)', () => {
  const org: Subject = { type: 'organization', organizationId: 'o1' };

  it('reserves a whole batch in one step on the daily window, or nothing', async () => {
    const now = T0;
    const limiter = createLimiter({ store: new MemoryStore(() => now), now: () => now });
    const first = await limiter.consume(org, 'batch', 'organization', 9000);
    expect(first).toMatchObject({ allowed: true, limit: 10000, remaining: 1000 });
    const tooMany = await limiter.consume(org, 'batch', 'organization', 1001);
    expect(tooMany).toMatchObject({ allowed: false, remaining: 1000 });
    const endOfDay = (Math.floor(T0 / 86_400_000) + 1) * 86_400 - T0 / 1000;
    expect(tooMany.retryAfterSeconds).toBe(Math.ceil(endOfDay));
    // The refused reservation left nothing behind.
    expect(await limiter.consume(org, 'batch', 'organization', 1000)).toMatchObject({
      allowed: true,
      remaining: 0,
    });
  });

  it('never allows batches to a plan without a batch section', async () => {
    const limiter = createLimiter({ store: new MemoryStore(() => T0), now: () => T0 });
    expect(await limiter.consume(org, 'batch', 'anonymous', 1)).toMatchObject({ allowed: false });
    expect(await limiter.consume(anon, 'batch', undefined, 1)).toMatchObject({ allowed: false });
  });

  it('keeps consuming one use when no amount is given', async () => {
    const limiter = createLimiter({ store: new MemoryStore(() => T0), now: () => T0 });
    expect(await limiter.consume(anon, 'inspect')).toMatchObject({ allowed: true, remaining: 9 });
  });
});

describe('peek (006/T041, FR-031)', () => {
  const org: Subject = { type: 'organization', organizationId: 'o-peek' };

  it('tells what is left of every window without spending anything or creating a counter', async () => {
    const store = new MemoryStore(() => T0);
    const limiter = createLimiter({ store, now: () => T0 });
    expect(await limiter.peek(org, 'headers', 'trial')).toMatchObject({ limit: 30, remaining: 30 });
    await limiter.consume(org, 'headers', 'trial');
    await limiter.consume(org, 'headers', 'trial');
    const left = await limiter.peek(org, 'headers', 'trial');
    expect(left).toMatchObject({ allowed: true, limit: 30, remaining: 28 });
    expect(left.resetSeconds).toBeGreaterThan(0);
    expect(await limiter.peek(org, 'headers', 'trial')).toEqual(left);
    expect(await limiter.peek(org, 'batch', 'trial')).toMatchObject({ limit: 200, remaining: 200 });
    expect(await limiter.peek(org, 'batch', 'anonymous')).toMatchObject({ limit: 0, remaining: 0 });
  });
});

describe('quota over HTTP', () => {
  it('sends RateLimit-* headers on every tool response', async () => {
    const { app } = testApp();
    const res = await post(app, '/v1/parse', { url: 'https://ejemplo.com/' });
    expect(res.status).toBe(200);
    expect(res.headers.get('RateLimit-Limit')).toBe('600');
    expect(res.headers.get('RateLimit-Remaining')).toBe('599');
    expect(Number(res.headers.get('RateLimit-Reset'))).toBeGreaterThan(0);
  });

  it('answers 429 quota.exceeded with Retry-After after 10 inspections in an hour', async () => {
    const { app } = testApp();
    for (let i = 0; i < 10; i++)
      expect((await post(app, '/v1/inspect', { url: 'https://ejemplo.com/' })).status).toBe(200);
    const res = await post(app, '/v1/inspect', { url: 'https://ejemplo.com/' });
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('3600');
    expect(await res.json()).toMatchObject({
      code: 'quota.exceeded',
      message: { code: 'quota.exceeded' },
      retryAfterSeconds: 3600,
    });
    // Other tools keep working (separate bucket).
    expect((await post(app, '/v1/clean', { url: 'https://ejemplo.com/' })).status).toBe(200);
  });

  it('limits metrics events to 300 per hour per visitor and returns 429', async () => {
    const { app } = testApp();
    for (let i = 0; i < 300; i++) {
      expect(
        (await post(app, '/v1/metrics/events', { tool: 'clean', outcome: 'success' })).status,
      ).toBe(204);
    }
    expect(
      (await post(app, '/v1/metrics/events', { tool: 'clean', outcome: 'success' })).status,
    ).toBe(429);
    // Another visitor is unaffected.
    expect(
      (
        await post(
          app,
          '/v1/metrics/events',
          { tool: 'clean', outcome: 'success' },
          { 'x-test-ip': '198.51.100.9' },
        )
      ).status,
    ).toBe(204);
  });

  it('does not count invalid requests against the quota', async () => {
    const { app } = testApp();
    expect((await post(app, '/v1/inspect', { nope: true })).status).toBe(400);
    const ok = await post(app, '/v1/inspect', { url: 'https://ejemplo.com/' });
    expect(ok.headers.get('RateLimit-Remaining')).toBe('9');
  });
});
