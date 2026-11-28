/**
 * Reading an entry, GET /v1/account/history/{id} (007/T025, contracts/api-history.md): the entry
 * comes back exactly as saved, and reading never runs the tool again (FR-011, SC-003).
 */
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { catalog } from '@urlkit/rules';
import { testApp } from '../helpers.ts';
import { conforms } from './published.ts';
import { err, historySetup, TOOLS } from './history-harness.ts';

describe('GET /v1/account/history/{id} (007)', () => {
  it.each(TOOLS)('gives back the %s entry with its input and result as saved', async (tool) => {
    const t = await historySetup();
    const body = await t.entry(tool);
    await t.save(body);
    const res = await t.call('GET', `/v1/account/history/${body.id}`);
    expect(res.status).toBe(200);
    const entry = await conforms(res, 'get', '/account/history/{id}');
    expect(entry).toMatchObject({ id: body.id, tool, savedAt: expect.any(String) });
    expect(entry?.input).toEqual(body.input);
    // Same text, key order included.
    expect(JSON.stringify(entry?.result)).toBe(JSON.stringify(body.result));
  });

  it('answers 404 history.not-found alike for an unknown id and for another account’s', async () => {
    const t = await historySetup();
    const body = await t.entry();
    await t.save(body);
    const other = await t.signIn('otra@example.com');
    const unknown = await t.call('GET', `/v1/account/history/${randomUUID()}`);
    const foreign = await t.app.request(`/v1/account/history/${body.id}`, {
      headers: other.auth,
    });
    const garbage = await t.call('GET', '/v1/account/history/not-an-id');
    for (const res of [unknown, foreign, garbage]) {
      expect(res.status).toBe(404);
      expect(await conforms(res, 'get', '/account/history/{id}')).toEqual(err('history.not-found'));
    }
  });

  it('keeps the catalogVersion it was saved with after the catalog changes', async () => {
    const t = await historySetup();
    const body = await t.entry('clean');
    await t.save(body);
    const saved = body.result.catalogVersion;
    // The same stores behind an API whose catalog is another version.
    const later = testApp({ ...t.deps, catalog: { ...catalog, version: '99.0.0' } });
    const res = await later.app.request(`/v1/account/history/${body.id}`, { headers: t.auth });
    const entry = await conforms(res, 'get', '/account/history/{id}');
    expect((entry?.result as { catalogVersion: string }).catalogVersion).toBe(saved);
    expect(saved).not.toBe('99.0.0');
    // A new clean on that API does say the new version: reading did not run it.
    const fresh = await later.app.request('/v1/clean', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: 'https://ejemplo.com/?utm_source=x' }),
    });
    expect(((await fresh.json()) as { catalogVersion: string }).catalogVersion).toBe('99.0.0');
  });

  it('answers 401 with an API key', async () => {
    const t = await historySetup();
    const res = await t.app.request(`/v1/account/history/${randomUUID()}`, {
      headers: { authorization: 'Bearer uk_abcdefghjkmn_secret' },
    });
    expect(res.status).toBe(401);
  });
});
