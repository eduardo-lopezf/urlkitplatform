/**
 * Admin CLI against a real PostgreSQL (003, contracts/admin-cli.md). Runs only with DATABASE_URL.
 * The CLI is driven through `runCli`, the same function `node src/admin/cli.ts` calls.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCli } from '../../src/admin/cli.ts';
import { createPgHistoryStore } from '../../src/db/history-store.ts';
import { createKeyVerifier } from '../../src/auth/verify.ts';
import { createDb, type Db } from '../../src/db/client.ts';
import { createPgKeyStore } from '../../src/db/key-store.ts';
import { migrateToLatest } from '../../src/db/migrate.ts';
import { createPgUsageStore } from '../../src/db/usage-store.ts';
import { createPgBatchStore } from '../../src/db/batch-store.ts';
import { createPgAccountStore } from '../../src/db/account-store.ts';
import { PLAN_LIST } from '../../src/quota/plans.ts';
import { MemoryBillingProvider } from '../../src/billing/provider.ts';
import { createBillingService } from '../../src/billing/service.ts';
import { createPgSubscriptionStore } from '../../src/db/subscription-store.ts';
import { DATABASE_URL, freshDatabase, type TestDatabase } from '../db.ts';
import { skipUnless } from '../requires.ts';

describe.skipIf(skipUnless(Boolean(DATABASE_URL), 'DATABASE_URL'))('admin CLI (003)', () => {
  let database: TestDatabase;
  let db: Db;

  beforeAll(async () => {
    database = await freshDatabase();
    db = createDb(database.url);
    await migrateToLatest(db.kysely);
  });

  afterAll(async () => {
    await db?.close();
    await database?.drop();
  });

  async function cli(...argv: string[]) {
    const out: string[] = [];
    const err: string[] = [];
    const code = await runCli(argv, {
      store: createPgKeyStore(db.kysely),
      usage: createPgUsageStore(db.kysely),
      batches: createPgBatchStore(db.kysely),
      accounts: createPgAccountStore(db.kysely),
      history: createPgHistoryStore(db.kysely),
      plans: PLAN_LIST,
      out: (line) => out.push(line),
      err: (line) => err.push(line),
    });
    return { code, out: out.join('\n'), err: err.join('\n') };
  }
  const json = async (...argv: string[]) => {
    const result = await cli(...argv, '--json');
    expect(result.code, result.err).toBe(0);
    return JSON.parse(result.out) as Record<string, unknown>;
  };

  describe('US1: organizations and keys (FR-001–FR-004)', () => {
    it('creates an organization, and rejects a repeated name or an unknown plan', async () => {
      const org = await json('org', 'create', '--name', 'Acme', '--plan', 'organization');
      expect(org).toMatchObject({ name: 'Acme', plan: 'organization', status: 'active' });
      for (const argv of [
        ['org', 'create', '--name', 'ACME', '--plan', 'organization'],
        ['org', 'create', '--name', 'Other', '--plan', 'gold'],
        ['org', 'create', '--plan', 'organization'],
        ['org', 'frobnicate'],
      ]) {
        const result = await cli(...argv);
        expect(result.code, argv.join(' ')).toBe(1);
        expect(result.err, argv.join(' ')).not.toBe('');
      }
      const list = (await json('org', 'list')) as unknown as { organizations: unknown[] };
      expect(list.organizations).toMatchObject([{ name: 'Acme', activeKeys: 0 }]);
    });

    it('prints a new key once, and that key verifies', async () => {
      const created = await json('key', 'create', 'Acme');
      expect(created.key).toMatch(/^uk_[0-9a-hjkmnp-tv-z]{12}_[A-Za-z0-9_-]{43}$/);
      expect(created.id).toBe(String(created.key).split('_')[1]);
      const text = await cli('key', 'create', 'Acme');
      expect(text.code).toBe(0);
      expect(text.out).toMatch(/uk_\S+/);
      expect(text.out).toMatch(/no se volverá a mostrar/);
      const verifier = createKeyVerifier({ store: createPgKeyStore(db.kysely) });
      expect(await verifier.verify(`Bearer ${String(created.key)}`)).toMatchObject({
        kind: 'valid',
        planId: 'organization',
      });
    });

    it('lists keys with id and dates, never the secret', async () => {
      const created = await json('key', 'create', 'Acme');
      const listed = (await json('key', 'list', 'Acme')) as unknown as {
        keys: Array<Record<string, unknown>>;
      };
      expect(listed.keys.map((k) => k.id)).toContain(created.id);
      for (const key of listed.keys)
        expect(Object.keys(key).sort()).toEqual(['createdAt', 'id', 'revokedAt']);
      const secret = String(created.key).split('_').slice(2).join('_');
      expect(JSON.stringify(listed)).not.toContain(secret);
      expect((await cli('key', 'list', 'Acme')).out).not.toContain(secret);
    });

    it('fails with exit code 1 for an organization that does not exist', async () => {
      expect((await cli('key', 'create', 'Nobody')).code).toBe(1);
      expect((await cli('key', 'list', 'Nobody')).code).toBe(1);
    });
  });

  describe('US2: plans (FR-022)', () => {
    it('lists the plans of plans.json', async () => {
      const plans = (await json('plans', 'list')) as unknown as { plans: Array<{ id: string }> };
      // 006 adds `trial`, the plan of organizations created with an account.
      expect(plans.plans.map((p) => p.id)).toEqual(['anonymous', 'organization', 'trial']);
    });

    it('changes the plan of an organization, and rejects an unknown one', async () => {
      await json('org', 'create', '--name', 'Planned', '--plan', 'organization');
      const changed = await json('org', 'set-plan', 'Planned', '--plan', 'anonymous');
      expect(changed).toMatchObject({ previous: 'organization', plan: 'anonymous' });
      expect((await cli('org', 'set-plan', 'Planned', '--plan', 'gold')).code).toBe(1);
      expect((await createPgKeyStore(db.kysely).findOrganization('Planned'))?.planId).toBe(
        'anonymous',
      );
    });
  });

  describe('US3: revocation, deactivation and usage (FR-006, FR-013, FR-031, FR-032)', () => {
    it('revokes a key for good, idempotently, and lists it as revoked', async () => {
      await json('org', 'create', '--name', 'Rev', '--plan', 'organization');
      const key = await json('key', 'create', 'Rev');
      const revoked = await json('key', 'revoke', String(key.id));
      expect(revoked.revokedAt).toEqual(expect.any(String));
      const again = await json('key', 'revoke', String(key.id));
      expect(again.revokedAt).toBe(revoked.revokedAt);
      expect((await cli('key', 'revoke', 'zzzzzzzzzzzz')).code).toBe(1);
      const listed = (await json('key', 'list', 'Rev')) as unknown as {
        keys: Array<{ id: string; revokedAt: string | null }>;
      };
      expect(listed.keys.find((k) => k.id === key.id)?.revokedAt).toBe(revoked.revokedAt);
    });

    it('deactivates and reactivates an organization, effective in under a minute', async () => {
      await json('org', 'create', '--name', 'Toggle', '--plan', 'organization');
      const key = await json('key', 'create', 'Toggle');
      let now = Date.now();
      const verifier = createKeyVerifier({ store: createPgKeyStore(db.kysely), now: () => now });
      const verify = () => verifier.verify(`Bearer ${String(key.key)}`);
      expect((await verify()).kind).toBe('valid');
      expect(await json('org', 'deactivate', 'Toggle')).toMatchObject({ status: 'inactive' });
      expect((await verify()).kind).toBe('valid'); // cached
      now += 31_000;
      expect((await verify()).kind).toBe('invalid'); // seen within the minute (SC-003)
      const all = (await json('org', 'list', '--all')) as unknown as {
        organizations: Array<{ name: string; status: string }>;
      };
      expect(all.organizations.find((o) => o.name === 'Toggle')?.status).toBe('inactive');
      expect(await json('org', 'activate', 'Toggle')).toMatchObject({ status: 'active' });
      now += 31_000;
      expect((await verify()).kind).toBe('valid');
    });

    it('shows usage per day, key and bucket with a total, without URLs or IPs', async () => {
      const org = await json('org', 'create', '--name', 'Used', '--plan', 'organization');
      const key = await json('key', 'create', 'Used');
      const usage = createPgUsageStore(db.kysely);
      for (const [day, bucket] of [
        ['2026-11-12', 'inspect'],
        ['2026-11-12', 'inspect'],
        ['2026-11-13', 'local'],
      ] as const)
        await usage.add(day, String(org.id), String(key.id), bucket);
      const shown = (await json('usage', 'show', 'Used')) as unknown as {
        rows: Array<{ day: string; keyId: string; bucket: string; count: number }>;
        total: number;
      };
      expect(shown.total).toBe(3);
      expect(shown.rows).toEqual([
        { day: '2026-11-12', keyId: key.id, bucket: 'inspect', count: 2 },
        { day: '2026-11-13', keyId: key.id, bucket: 'local', count: 1 },
      ]);
      const filtered = (await json('usage', 'show', 'Used', '--from', '2026-11-13')) as unknown as {
        total: number;
      };
      expect(filtered.total).toBe(1);
      expect((await cli('usage', 'show', 'Used')).out).not.toMatch(/https?:|\d+\.\d+\.\d+\.\d+/);
    });

    it('prunes usage older than 13 months', async () => {
      const org = await json('org', 'create', '--name', 'Old', '--plan', 'organization');
      const key = await json('key', 'create', 'Old');
      await createPgUsageStore(db.kysely).add(
        '2020-01-01',
        String(org.id),
        String(key.id),
        'inspect',
      );
      const pruned = await json('usage', 'prune');
      expect(pruned.deleted).toBeGreaterThanOrEqual(1);
      expect(((await json('usage', 'show', 'Old')) as unknown as { total: number }).total).toBe(0);
    });
  });

  describe('005: batch list (FR-043) and batch usage (FR-033)', () => {
    it('lists batches with counts and dates, never items, options or results', async () => {
      const org = await json('org', 'create', '--name', 'BatchCo', '--plan', 'organization');
      const created = await json('key', 'create', 'BatchCo');
      const keyId = String((created as { id: string }).id);
      const batches = createPgBatchStore(db.kysely);
      const batch = await batches.create({
        organizationId: String(org.id),
        keyId,
        tool: 'clean',
        options: { keep: ['secret-param'] },
        items: [{ input: { url: 'https://secret.example/path?token=abc' } }],
        now: new Date(),
      });
      if (batch === 'too-many-active') throw new Error('unexpected');
      const listed = (await json('batch', 'list', '--org', 'BatchCo')) as {
        batches: Array<Record<string, unknown>>;
      };
      expect(listed.batches).toEqual([
        expect.objectContaining({
          id: batch.id,
          tool: 'clean',
          status: 'queued',
          total: 1,
          done: 0,
          error: 0,
        }),
      ]);
      const text = (await cli('batch', 'list')).out;
      expect(text).toContain(batch.id);
      for (const needle of ['secret.example', 'token=abc', 'secret-param'])
        expect(text).not.toContain(needle);
      expect((await cli('batch', 'list', '--org', 'Nadie')).code).toBe(1);
    });
  });

  describe('006: accounts (FR-012)', () => {
    it('links an account to an existing organization, lists accounts and deletes one', async () => {
      const org = await json('org', 'create', '--name', 'Linked', '--plan', 'organization');
      const created = await json(
        'account',
        'create',
        '--email',
        ' Dev@Example.com ',
        '--org',
        'Linked',
      );
      expect(created).toMatchObject({ email: 'dev@example.com', organization: 'Linked' });
      const accounts = createPgAccountStore(db.kysely);
      expect((await accounts.findAccountByEmail('dev@example.com'))?.organizationId).toBe(org.id);
      // One account per address and per organization; an unknown organization is refused.
      expect(
        (await cli('account', 'create', '--email', 'dev@example.com', '--org', 'Linked')).code,
      ).toBe(1);
      await json('org', 'create', '--name', 'Other', '--plan', 'organization');
      expect(
        (await cli('account', 'create', '--email', 'b@example.com', '--org', 'Linked')).code,
      ).toBe(1);
      expect(
        (await cli('account', 'create', '--email', 'b@example.com', '--org', 'Nadie')).code,
      ).toBe(1);
      expect(
        (await cli('account', 'create', '--email', 'not-an-address', '--org', 'Other')).code,
      ).toBe(1);

      // Two saved entries (007, FR-030): the CLI shows how many, never what.
      const linked = await accounts.findAccountByEmail('dev@example.com');
      for (const n of [1, 2])
        await createPgHistoryStore(db.kysely).insertWithin(
          {
            id: randomUUID(),
            accountId: linked?.id ?? '',
            tool: 'clean',
            domain: 'secret.example',
            primaryUrl: `https://secret.example/history-${n}?token=abc`,
            input: { url: `https://secret.example/history-${n}?token=abc` },
            result: { output: 'https://secret.example/' },
            sizeBytes: 80,
            savedAt: new Date(),
          },
          1000,
        );
      const listed = (await json('account', 'list')) as {
        accounts: Array<Record<string, unknown>>;
      };
      expect(listed.accounts).toEqual([
        expect.objectContaining({ organization: 'Linked', history: 2 }),
      ]);
      const text = (await cli('account', 'list')).out;
      expect(text).toContain('historial 2');
      for (const output of [text, JSON.stringify(listed)])
        for (const needle of ['secret.example', 'history-1', 'token=abc'])
          expect(output).not.toContain(needle);
      expect(JSON.stringify(listed)).not.toContain('dev@example.com');
      const shown = (await json('account', 'list', '--show-email')) as {
        accounts: Array<Record<string, unknown>>;
      };
      expect(shown.accounts[0]).toMatchObject({ email: 'dev@example.com' });

      expect((await cli('account', 'delete', 'nadie@example.com')).code).toBe(1);
      expect((await cli('account', 'delete', 'dev@example.com')).code).toBe(0);
      expect(await accounts.findAccountByEmail('dev@example.com')).toBeNull();
      expect((await createPgKeyStore(db.kysely).findOrganization('Linked'))?.status).toBe(
        'inactive',
      );
    });
  });

  describe('009: paid subscriptions (FR-050, FR-051)', () => {
    async function paying(name: string) {
      const keys = createPgKeyStore(db.kysely);
      const store = createPgSubscriptionStore(db.kysely);
      const provider = new MemoryBillingProvider();
      const billing = createBillingService({
        store,
        provider,
        keys,
        now: Date.now,
        webOrigin: 'http://localhost:4321',
        logger: { info() {}, warn() {}, error() {} },
      });
      const org = await keys.createOrganization({ name, planId: 'trial' });
      const accounts = createPgAccountStore(db.kysely);
      const account = await accounts.createAccount({
        email: `${name.toLowerCase()}@example.com`,
        organizationId: org.id,
        now: new Date(),
      });
      await billing.checkout(account, 'es');
      const sub = provider.completeCheckout([...provider.sessions.keys()][0] ?? '');
      await billing.syncOrganization(org.id);
      const run = async (...argv: string[]) => {
        const out: string[] = [];
        const err: string[] = [];
        const code = await runCli(argv, {
          store: keys,
          usage: createPgUsageStore(db.kysely),
          batches: createPgBatchStore(db.kysely),
          accounts,
          history: createPgHistoryStore(db.kysely),
          billing,
          plans: PLAN_LIST,
          out: (line) => out.push(line),
          err: (line) => err.push(line),
        });
        return { code, out: out.join('\n'), err: err.join('\n') };
      };
      return { org, sub, provider, run, account };
    }

    it('shows whether each organization pays, without provider ids', async () => {
      const t = await paying('Paga1');
      const listed = await t.run('org', 'list', '--json');
      const row = (
        JSON.parse(listed.out) as { organizations: Array<Record<string, unknown>> }
      ).organizations.find((o) => o.name === 'Paga1');
      expect(row).toMatchObject({ plan: 'organization', billing: 'active' });
      const text = await t.run('org', 'list');
      expect(text.out).toMatch(/Paga1 .*pago: active/);
      expect(text.out + listed.out).not.toMatch(/cus_|sub_|cs_test/);
    });

    it('asks for --force before changing the plan of a paying organization', async () => {
      const t = await paying('Paga2');
      const refused = await t.run('org', 'set-plan', 'Paga2', '--plan', 'trial');
      expect(refused.code).toBe(1);
      expect(refused.err).toContain('--force');
      const forced = await t.run('org', 'set-plan', 'Paga2', '--plan', 'trial', '--force');
      expect(forced.code).toBe(0);
      expect(t.provider.subscriptions.get(t.sub)?.status).toBe('active');
    });

    it('schedules the cancellation at period end when deactivating a paying organization', async () => {
      const t = await paying('Paga3');
      const res = await t.run('org', 'deactivate', 'Paga3');
      expect(res.code).toBe(0);
      expect(res.out).toContain('al final del periodo pagado');
      expect(t.provider.subscriptions.get(t.sub)?.cancelAtPeriodEnd).toBe(true);
    });

    it('keeps a paying organization active if the provider cannot schedule the cancellation', async () => {
      const t = await paying('Paga5');
      t.provider.failing.add('cancelAtPeriodEnd');
      const failed = await t.run('org', 'deactivate', 'Paga5');
      expect(failed.code).toBe(2);
      expect(failed.err).toContain('no se ha desactivado');
      expect((await t.run('org', 'list', '--json')).out).toMatch(
        /"name": "Paga5",[^}]*"status": "active"/,
      );
      t.provider.failing.clear();
      expect((await t.run('org', 'deactivate', 'Paga5')).code).toBe(0);
    });

    it('cancels at once before deleting an account, and keeps it if the provider fails', async () => {
      const t = await paying('Paga4');
      t.provider.failing.add('cancelNow');
      const failed = await t.run('account', 'delete', t.account.id);
      expect(failed.code).toBe(2);
      t.provider.failing.clear();
      const done = await t.run('account', 'delete', t.account.id);
      expect(done.code).toBe(0);
      expect(t.provider.subscriptions.get(t.sub)?.status).toBe('canceled');
    });
  });
});
