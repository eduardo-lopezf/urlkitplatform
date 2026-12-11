/**
 * Saving and listing on /v1/account/history (007/T015, contracts/api-history.md), every response
 * validated against packages/contracts/openapi.json. The tool contract tests do not change.
 */
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { FIXTURE_REPUTATION } from '../helpers.ts';
import { conforms } from './published.ts';
import { err, historySetup, TOOLS } from './history-harness.ts';

describe('POST and GET /v1/account/history (007)', () => {
  it.each(TOOLS)('saves the 200 response of the %s endpoint (201)', async (tool) => {
    const t = await historySetup();
    const body = await t.entry(tool);
    const res = await t.save(body);
    expect(res.status).toBe(201);
    expect(await conforms(res, 'post', '/account/history')).toMatchObject({ id: body.id, tool });
  });

  it('saves a URL Reputation result without looking anything up again (010/T038, FR-041)', async () => {
    let lookups = 0;
    const t = await historySetup({
      reputation: {
        lookup: (keys) => (lookups++, FIXTURE_REPUTATION.lookup(keys)),
      },
    });
    const body = await t.entry('reputation');
    const before = lookups;
    expect((await t.save(body)).status).toBe(201);
    expect(lookups).toBe(before);
    const broken = { ...body, id: randomUUID(), result: { ...body.result, hops: 'x' } };
    expect((await t.save(broken)).status).toBe(400);
  });

  it('answers 200 with the stored entry for a repeated id, and saves one', async () => {
    const t = await historySetup();
    const body = await t.entry();
    await t.save(body);
    const again = await t.save(body);
    expect(again.status).toBe(200);
    expect(await conforms(again, 'post', '/account/history')).toMatchObject({ id: body.id });
    const list = await conforms(
      await t.call('GET', '/v1/account/history'),
      'get',
      '/account/history',
    );
    expect(list?.total).toBe(1);
  });

  it('answers 400 request.invalid for an unknown tool or a result that is not the tool’s own', async () => {
    const t = await historySetup();
    const body = await t.entry();
    for (const bad of [
      { ...body, tool: 'nope' },
      // 011 (research R8): Smart Check results are not kept
      { ...body, tool: 'check' },
      { ...body, tool: 'parse' },
      { ...body, result: { output: 1 } },
      { ...body, id: 'x' },
    ]) {
      const res = await t.save(bad);
      expect(res.status).toBe(400);
      expect(await conforms(res, 'post', '/account/history')).toMatchObject({
        code: 'request.invalid',
      });
    }
  });

  it('answers 403 for an inactive organization and for a plan without history', async () => {
    const t = await historySetup();
    const [org] = await t.keyStore.listOrganizations();
    await t.keyStore.setPlan(org?.id ?? '', 'anonymous');
    const noHistory = await t.save(await t.entry());
    expect(noHistory.status).toBe(403);
    expect(await conforms(noHistory, 'post', '/account/history')).toEqual(
      err('history.unavailable'),
    );
    await t.keyStore.setStatus(org?.id ?? '', 'inactive');
    const inactive = await t.save(await t.entry());
    expect(inactive.status).toBe(403);
    expect(await conforms(inactive, 'post', '/account/history')).toEqual(
      err('account.organization-inactive'),
    );
  });

  it('answers 409 history.full with the maximum, and 409 history.id-conflict', async () => {
    const t = await historySetup();
    const first = await t.entry();
    expect((await t.save(first)).status).toBe(201);
    const stored = await t.historyStore.get(t.accountId, first.id);
    if (!stored) throw new Error('not stored');
    // Fill the history up to the trial maximum through the store.
    for (let i = 1; i < 1000; i++)
      await t.historyStore.insertWithin({ ...stored, id: randomUUID() }, 1000);
    const full = await t.save(await t.entry());
    expect(full.status).toBe(409);
    expect(await conforms(full, 'post', '/account/history')).toEqual(
      err('history.full', { max: 1000 }),
    );

    const other = await t.signIn('otra@example.com');
    const conflict = await t.save({ ...(await t.entry()), id: first.id }, other.auth);
    expect(conflict.status).toBe(409);
    expect(await conforms(conflict, 'post', '/account/history')).toEqual(
      err('history.id-conflict'),
    );
  });

  it('answers 413 history.entry-too-large with the maximum, and keeps nothing', async () => {
    const t = await historySetup();
    const body = await t.entry();
    const big = { ...body, result: { ...body.result, unwrapped: ['x'.repeat(263_000)] } };
    const res = await t.save(big);
    expect(res.status).toBe(413);
    expect(await conforms(res, 'post', '/account/history')).toEqual(
      err('history.entry-too-large', { max: 262_144 }),
    );
  });

  it('answers 429 when history-save is spent, with the RateLimit headers', async () => {
    const t = await historySetup();
    const body = await t.entry();
    for (let i = 0; i < 60; i++) await t.save({ ...body, id: randomUUID() });
    const res = await t.save({ ...body, id: randomUUID() });
    expect(res.status).toBe(429);
    expect(res.headers.get('RateLimit-Limit')).toBe('60');
    expect(await conforms(res, 'post', '/account/history')).toMatchObject({
      code: 'quota.exceeded',
    });
  });

  it('lists newest first with nextCursor, total and max', async () => {
    const t = await historySetup();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const body = await t.entry();
      ids.unshift(body.id);
      await t.save(body);
      t.clock.advance(1000);
    }
    const first = await t.call('GET', '/v1/account/history?limit=2');
    const page = await conforms(first, 'get', '/account/history');
    expect((page?.items as Array<{ id: string }>).map((i) => i.id)).toEqual(ids.slice(0, 2));
    expect(page).toMatchObject({ total: 3, max: 1000 });
    const next = await t.call(
      'GET',
      `/v1/account/history?limit=2&cursor=${encodeURIComponent(String(page?.nextCursor))}`,
    );
    const rest = await conforms(next, 'get', '/account/history');
    expect((rest?.items as Array<{ id: string }>).map((i) => i.id)).toEqual(ids.slice(2));
    const bad = await t.call('GET', '/v1/account/history?cursor=garbage');
    expect(bad.status).toBe(400);
    await conforms(bad, 'get', '/account/history');
  });

  it('answers 401 auth.missing without a session and auth.invalid with an API key (FR-015)', async () => {
    const t = await historySetup();
    const body = await t.entry();
    const missing = await t.save(body, {});
    expect(missing.status).toBe(401);
    expect(await conforms(missing, 'post', '/account/history')).toEqual(err('auth.missing'));
    const withKey = await t.save(body, { authorization: 'Bearer uk_abcdefghjkmn_secret' });
    expect(withKey.status).toBe(401);
    expect(await conforms(withKey, 'post', '/account/history')).toEqual(err('auth.invalid'));
    const list = await t.app.request('/v1/account/history', {
      headers: { authorization: 'Bearer uk_abcdefghjkmn_secret' },
    });
    expect(list.status).toBe(401);
  });

  it('lets the web origin send Authorization to /v1/account/history (CORS)', async () => {
    const t = await historySetup();
    const res = await t.app.request('/v1/account/history', {
      method: 'OPTIONS',
      headers: {
        origin: 'http://localhost:4321',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization, content-type',
      },
    });
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:4321');
    expect(res.headers.get('access-control-allow-headers')?.toLowerCase()).toContain(
      'authorization',
    );
  });
});
