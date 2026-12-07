/** Deleting unused accounts (006/T043, FR-042), with an injected clock. */
import { describe, expect, it } from 'vitest';
import { runInactivity, warningDate, deletionDate } from '../../../src/account/inactivity.ts';
import { setup } from './service.test.ts';

const T0 = Date.UTC(2026, 10, 19, 10, 0, 0);
const monthsLater = (months: number) => {
  const d = new Date(T0);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.getTime();
};

async function account(t: ReturnType<typeof setup>, email: string) {
  await t.signedIn(email);
  return (await t.store.findAccountByEmail(email))!;
}

describe('inactivity (006, FR-042)', () => {
  it('warns 30 days before 24 months, and deletes at 24 months', async () => {
    const t = setup();
    const me = await account(t, 'idle@example.com');
    expect(deletionDate(me.lastActiveAt).getTime()).toBe(monthsLater(24));
    expect(warningDate(me.lastActiveAt).getTime()).toBe(monthsLater(24) - 30 * 86_400_000);
    const run = (now: number) =>
      runInactivity({
        store: t.store,
        usage: t.usage,
        mailer: t.mailer,
        service: t.service,
        now: new Date(now),
        webOrigin: 'http://localhost:4321',
      });
    expect(await run(monthsLater(23))).toEqual({ warned: 0, deleted: 0 });
    expect(await run(warningDate(me.lastActiveAt).getTime())).toEqual({ warned: 1, deleted: 0 });
    expect(t.mailer.last('idle@example.com')?.subject).toContain('se borrará');
    // Running again does not warn twice.
    expect(await run(warningDate(me.lastActiveAt).getTime() + 1000)).toEqual({
      warned: 0,
      deleted: 0,
    });
    expect(await run(monthsLater(24))).toEqual({ warned: 0, deleted: 1 });
    expect(await t.store.findAccountByEmail('idle@example.com')).toBeNull();
  });

  it('keeps an account whose key was used after the warning', async () => {
    const t = setup();
    const me = await account(t, 'used@example.com');
    const run = (now: number) =>
      runInactivity({
        store: t.store,
        usage: t.usage,
        mailer: t.mailer,
        service: t.service,
        now: new Date(now),
        webOrigin: 'http://localhost:4321',
      });
    await run(warningDate(me.lastActiveAt).getTime());
    const day = new Date(warningDate(me.lastActiveAt).getTime() + 86_400_000)
      .toISOString()
      .slice(0, 10);
    await t.usage.add(day, me.organizationId, 'k1', 'local');
    expect(await run(monthsLater(24))).toEqual({ warned: 0, deleted: 0 });
    expect(await t.store.findAccountByEmail('used@example.com')).not.toBeNull();
  });

  it('keeps an account that signed in after the warning', async () => {
    const t = setup();
    const me = await account(t, 'back@example.com');
    const run = (now: number) =>
      runInactivity({
        store: t.store,
        usage: t.usage,
        mailer: t.mailer,
        service: t.service,
        now: new Date(now),
        webOrigin: 'http://localhost:4321',
      });
    await run(warningDate(me.lastActiveAt).getTime());
    await t.store.touchAccount(me.id, new Date(monthsLater(23) + 86_400_000));
    expect(await run(monthsLater(24))).toEqual({ warned: 0, deleted: 0 });
  });

  it('deletes on its date even if the warning could not be sent', async () => {
    const t = setup();
    const me = await account(t, 'gone@example.com');
    t.mailer.failing = true;
    const run = (now: number) =>
      runInactivity({
        store: t.store,
        usage: t.usage,
        mailer: t.mailer,
        service: t.service,
        now: new Date(now),
        webOrigin: 'http://localhost:4321',
      });
    // Not counted and not recorded: every daily run tries again, until the deletion date.
    expect(await run(warningDate(me.lastActiveAt).getTime())).toEqual({ warned: 0, deleted: 0 });
    expect(await run(warningDate(me.lastActiveAt).getTime() + 86_400_000)).toEqual({
      warned: 0,
      deleted: 0,
    });
    expect(await run(monthsLater(24))).toEqual({ warned: 0, deleted: 1 });
    expect(await t.store.findAccountByEmail('gone@example.com')).toBeNull();
  });

  it('retries a warning the mail server did not take, and keeps the date of the one that went out', async () => {
    const t = setup();
    const me = await account(t, 'retry@example.com');
    const run = (now: number) =>
      runInactivity({
        store: t.store,
        usage: t.usage,
        mailer: t.mailer,
        service: t.service,
        now: new Date(now),
        webOrigin: 'http://localhost:4321',
      });
    t.mailer.failing = true;
    expect(await run(warningDate(me.lastActiveAt).getTime())).toEqual({ warned: 0, deleted: 0 });
    expect((await t.store.findAccountByEmail('retry@example.com'))?.deletionWarnedAt).toBeNull();
    t.mailer.failing = false;
    const nextDay = warningDate(me.lastActiveAt).getTime() + 86_400_000;
    expect(await run(nextDay)).toEqual({ warned: 1, deleted: 0 });
    expect(t.mailer.last('retry@example.com')?.subject).toContain('se borrará');
    expect((await t.store.findAccountByEmail('retry@example.com'))?.deletionWarnedAt).toEqual(
      new Date(nextDay),
    );
  });
});
