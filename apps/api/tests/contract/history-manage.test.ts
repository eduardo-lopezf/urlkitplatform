/**
 * Finding, downloading and deleting on /v1/account/history (007/T030, contracts/api-history.md),
 * every response validated against packages/contracts/openapi.json.
 */
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { conforms } from './published.ts';
import { err, historySetup } from './history-harness.ts';

async function filled() {
  const t = await historySetup();
  const ids: string[] = [];
  for (const tool of ['clean', 'parse', 'security'] as const) {
    const body = await t.entry(tool);
    ids.push(body.id);
    await t.save(body);
    t.clock.advance(86_400_000);
  }
  return { ...t, ids };
}

const idsOf = async (res: Response) =>
  ((await conforms(res, 'get', '/account/history'))?.items as Array<{ id: string }>).map(
    (i) => i.id,
  );

describe('finding, downloading and deleting (007)', () => {
  it('filters the list by tool, by domain and by dates', async () => {
    const t = await filled();
    const [clean, parse, security] = t.ids;
    expect(await idsOf(await t.call('GET', '/v1/account/history?tool=parse'))).toEqual([parse]);
    expect(
      await idsOf(await t.call('GET', '/v1/account/history?domain=https%3A%2F%2FWWW.example.com')),
    ).toEqual([security, parse, clean]);
    const day = new Date(t.clock.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    expect(await idsOf(await t.call('GET', `/v1/account/history?from=${day}&to=${day}`))).toEqual([
      parse,
    ]);
    const bad = await t.call('GET', '/v1/account/history?from=ayer');
    expect(bad.status).toBe(400);
    await conforms(bad, 'get', '/account/history');
  });

  it('downloads every entry as one JSON attachment, oldest first', async () => {
    const t = await filled();
    const res = await t.call('GET', '/v1/account/history/export');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^application\/json/);
    expect(res.headers.get('content-disposition')).toMatch(
      /^attachment; filename="urlkit-history-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    const doc = await conforms(res, 'get', '/account/history/export');
    expect((doc?.entries as Array<{ id: string }>).map((e) => e.id)).toEqual(t.ids);
    expect(doc?.exportedAt).toEqual(expect.any(String));
  });

  it('downloads an empty history as an empty list', async () => {
    const t = await historySetup();
    const doc = await conforms(
      await t.call('GET', '/v1/account/history/export'),
      'get',
      '/account/history/export',
    );
    expect(doc?.entries).toEqual([]);
  });

  it('deletes one entry (204, then 404)', async () => {
    const t = await filled();
    const [first] = t.ids;
    const deleted = await t.call('DELETE', `/v1/account/history/${first}`);
    expect(deleted.status).toBe(204);
    await conforms(deleted, 'delete', '/account/history/{id}');
    const again = await t.call('DELETE', `/v1/account/history/${first}`);
    expect(again.status).toBe(404);
    expect(await conforms(again, 'delete', '/account/history/{id}')).toEqual(
      err('history.not-found'),
    );
    expect((await t.call('GET', `/v1/account/history/${first}`)).status).toBe(404);
    const unknown = await t.call('DELETE', `/v1/account/history/${randomUUID()}`);
    expect(unknown.status).toBe(404);
  });

  it('deletes everything with «delete-all», and refuses any other confirmation', async () => {
    const t = await filled();
    const wrong = await t.call('DELETE', '/v1/account/history', { confirm: 'sí' });
    expect(wrong.status).toBe(400);
    expect(await conforms(wrong, 'delete', '/account/history')).toEqual(
      err('account.confirm-mismatch'),
    );
    const done = await t.call('DELETE', '/v1/account/history', { confirm: 'delete-all' });
    expect(done.status).toBe(200);
    expect(await conforms(done, 'delete', '/account/history')).toEqual({ deleted: 3 });
    const list = await conforms(
      await t.call('GET', '/v1/account/history'),
      'get',
      '/account/history',
    );
    expect(list).toMatchObject({ items: [], total: 0 });
  });

  it('never deletes another account’s entries', async () => {
    const t = await filled();
    const other = await t.signIn('otra@example.com');
    const res = await t.app.request(`/v1/account/history/${t.ids[0]}`, {
      method: 'DELETE',
      headers: other.auth,
    });
    expect(res.status).toBe(404);
    const all = await t.app.request('/v1/account/history', {
      method: 'DELETE',
      headers: { ...other.auth, 'content-type': 'application/json' },
      body: JSON.stringify({ confirm: 'delete-all' }),
    });
    expect(await all.json()).toEqual({ deleted: 0 });
    expect(await t.historyStore.count(t.accountId)).toBe(3);
  });

  it('lets an inactive organization read, download and delete, but not save (FR-008)', async () => {
    const t = await filled();
    const [org] = await t.keyStore.listOrganizations();
    await t.keyStore.setStatus(org?.id ?? '', 'inactive');
    expect((await t.call('GET', '/v1/account/history')).status).toBe(200);
    expect((await t.call('GET', `/v1/account/history/${t.ids[0]}`)).status).toBe(200);
    expect((await t.call('GET', '/v1/account/history/export')).status).toBe(200);
    expect((await t.call('DELETE', `/v1/account/history/${t.ids[0]}`)).status).toBe(204);
    expect((await t.save(await t.entry())).status).toBe(403);
  });
});
