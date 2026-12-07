/**
 * Operator CLI (003, research R7, contracts/admin-cli.md). It is not part of the public API or
 * the web: it runs inside the API container, against the database this service owns.
 *
 *   docker compose exec api node apps/api/src/admin/cli.ts <command> [arguments] [--json]
 *   pnpm --filter @urlkit/api admin <command> [arguments] [--json]
 *
 * It never prints a secret except the new key in `key create`, nor any item of a batch. Exit codes: 0 done, 1 invalid
 * arguments or not found (nothing changed), 2 the database does not answer.
 */
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { generateKey, hashSecret } from '../auth/key-format.ts';
import { DuplicateNameError, type KeyStore, type Organization } from '../auth/key-store.ts';
import type { Plan } from '../quota/types.ts';
import { pruneUsage } from '../usage/prune.ts';
import type { UsageStore } from '../usage/record.ts';
import type { BatchStore } from '../batch/store.ts';
import {
  DuplicateEmailError,
  OrganizationTakenError,
  type Account,
  type AccountStore,
} from '../account/store.ts';
import { normalizeEmail } from '../account/service.ts';
import type { HistoryStore } from '../history/store.ts';
import type { BillingService } from '../billing/service.ts';
import { ProviderError } from '../billing/provider.ts';

export interface CliDeps {
  store: KeyStore;
  usage: UsageStore;
  /** 005: only for `batch list`, which shows counts and dates, never items (FR-043). */
  batches: BatchStore;
  /** 006: accounts; the CLI never shows an address unless asked with --show-email. */
  accounts: AccountStore;
  /** 007: only for `account list`, which shows how many entries, never their content (FR-030). */
  history: Pick<HistoryStore, 'count'>;
  /**
   * 009: paid subscriptions. `org list` shows their state (never provider ids); `set-plan` and
   * `deactivate` take them into account; `account delete` cancels first (FR-050, FR-051).
   */
  billing?: Pick<BillingService, 'statusOf' | 'cancelAtPeriodEnd' | 'cancelForDeletion'>;
  plans: readonly Plan[];
  out(line: string): void;
  err(line: string): void;
}

/** A mistake of the operator: exit code 1 and nothing changed. */
class UsageError extends Error {}

const OPTIONS = {
  name: { type: 'string' },
  plan: { type: 'string' },
  note: { type: 'string' },
  json: { type: 'boolean' },
  all: { type: 'boolean' },
  from: { type: 'string' },
  to: { type: 'string' },
  org: { type: 'string' },
  email: { type: 'string' },
  'show-email': { type: 'boolean' },
  force: { type: 'boolean' },
} as const;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const USAGE = [
  'Uso: cli.ts <orden> [argumentos] [--json]',
  '  plans list',
  '  org create --name <nombre> --plan <plan> [--note <nota>]',
  '  org set-plan <org> --plan <plan> [--force]',
  '  org list [--all]',
  '  org deactivate <org>',
  '  org activate <org>',
  '  key create <org>',
  '  key list <org>',
  '  key revoke <key-id>',
  '  usage show <org> [--from AAAA-MM-DD] [--to AAAA-MM-DD]',
  '  usage prune',
  '  batch list [--org <org>]',
  '  account create --email <dirección> --org <org>',
  '  account list [--show-email]',
  '  account delete <id|dirección>',
].join('\n');

/** Subscription states that mean the organization pays (009). */
const PAYING = ['active', 'trialing', 'past_due', 'canceling'];

const iso = (date: Date | null) => (date ? date.toISOString() : null);

export async function runCli(argv: string[], deps: CliDeps): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true });
  } catch (error) {
    deps.err(`${(error as Error).message}\n${USAGE}`);
    return 1;
  }
  const { values, positionals } = parsed;
  const [group, action, target] = positionals;
  const print = (data: unknown, text: string[]) => {
    if (values.json) deps.out(JSON.stringify(data, null, 2));
    else for (const line of text) deps.out(line);
  };
  const organization = async (ref: string | undefined): Promise<Organization> => {
    if (!ref) throw new UsageError(`Falta la organización.\n${USAGE}`);
    const found = await deps.store.findOrganization(ref);
    if (!found) throw new UsageError(`No existe la organización «${ref}».`);
    return found;
  };
  const planIds = deps.plans.map((p) => p.id);
  const plan = (id: string | undefined) => {
    if (!id) throw new UsageError(`Falta --plan.\n${USAGE}`);
    if (!planIds.includes(id))
      throw new UsageError(`No existe el plan «${id}». Planes: ${planIds.join(', ')}.`);
    return id;
  };

  try {
    switch (`${group} ${action}`) {
      case 'plans list': {
        print(
          { plans: deps.plans.map((p) => ({ id: p.id, limits: p.limits })) },
          deps.plans.map(
            (p) =>
              `${p.id}: ${Object.entries(p.limits)
                .map(
                  ([bucket, w]) =>
                    `${bucket} ${Object.entries(w)
                      .map(([k, n]) => `${n}/${k}`)
                      .join(' ')}`,
                )
                .join(', ')}`,
          ),
        );
        return 0;
      }
      case 'org set-plan': {
        const org = await organization(target);
        const next = plan(values.plan);
        const paying = await deps.billing?.statusOf(org.id);
        if (paying && PAYING.includes(paying) && values.force !== true)
          throw new UsageError(
            `${org.name} paga una suscripción (${paying}). El cambio a mano dura hasta el siguiente aviso del proveedor y no la cancela; para quitarle el plan de pago, cancela la suscripción. Repite con --force para cambiarlo igualmente.`,
          );
        await deps.store.setPlan(org.id, next);
        print({ id: org.id, name: org.name, previous: org.planId, plan: next }, [
          `${org.name}: plan ${org.planId} → ${next}. Se aplica en menos de un minuto.`,
        ]);
        return 0;
      }
      case 'org create': {
        if (!values.name) throw new UsageError(`Falta --name.\n${USAGE}`);
        const org = await deps.store.createOrganization({
          name: values.name,
          planId: plan(values.plan),
          ...(values.note === undefined ? {} : { note: values.note }),
        });
        print({ id: org.id, name: org.name, plan: org.planId, status: org.status }, [
          `Organización creada: ${org.name} (plan ${org.planId}, id ${org.id}).`,
        ]);
        return 0;
      }
      case 'org list': {
        const orgs = await deps.store.listOrganizations({ all: values.all === true });
        const billing = deps.billing;
        const states = billing
          ? await Promise.all(orgs.map((o) => billing.statusOf(o.id)))
          : orgs.map(() => undefined);
        print(
          {
            organizations: orgs.map((o, i) => ({
              id: o.id,
              name: o.name,
              plan: o.planId,
              status: o.status,
              activeKeys: o.activeKeys,
              ...(billing ? { billing: states[i] ?? null } : {}),
            })),
          },
          orgs.length
            ? orgs.map(
                (o, i) =>
                  `${o.name}  plan ${o.planId}  ${o.status}  claves activas: ${o.activeKeys}${billing ? `  pago: ${states[i] ?? '—'}` : ''}`,
              )
            : ['No hay organizaciones.'],
        );
        return 0;
      }
      case 'key create': {
        const org = await organization(target);
        const key = generateKey();
        await deps.store.createKey(org.id, key.id, hashSecret(key.secret));
        print({ id: key.id, key: key.key, organization: org.name }, [
          `Clave creada para ${org.name} (id ${key.id}):`,
          key.key,
          'Guárdala ahora: no se volverá a mostrar.',
        ]);
        return 0;
      }
      case 'key list': {
        const org = await organization(target);
        const keys = await deps.store.listKeys(org.id);
        print(
          {
            keys: keys.map((k) => ({
              id: k.id,
              createdAt: iso(k.createdAt),
              revokedAt: iso(k.revokedAt),
            })),
          },
          keys.length
            ? keys.map(
                (k) =>
                  `${k.id}  creada ${iso(k.createdAt)}  ${k.revokedAt ? `revocada ${iso(k.revokedAt)}` : 'activa'}`,
              )
            : [`${org.name} no tiene claves.`],
        );
        return 0;
      }
      case 'org deactivate':
      case 'org activate': {
        const org = await organization(target);
        const status = action === 'deactivate' ? 'inactive' : 'active';
        // A paying organization stops paying at the end of the period it already paid (FR-051).
        // First, so that one still charged is never left deactivated.
        let canceled = false;
        try {
          if (status === 'inactive' && deps.billing)
            canceled = await deps.billing.cancelAtPeriodEnd(org.id);
        } catch (error) {
          if (!(error instanceof ProviderError)) throw error;
          deps.err(
            'No se pudo programar la cancelación de su suscripción de pago; la organización no se ha desactivado. Reintenta más tarde.',
          );
          return 2;
        }
        await deps.store.setStatus(org.id, status);
        print(
          {
            id: org.id,
            name: org.name,
            status,
            ...(canceled ? { subscription: 'canceling' } : {}),
          },
          [
            `${org.name}: ${status === 'inactive' ? 'desactivada; sus claves dejan de funcionar' : 'reactivada'} en menos de un minuto.`,
            ...(canceled
              ? [
                  'Su suscripción de pago se cancela al final del periodo pagado. Los reembolsos, si proceden, se hacen en el panel del proveedor.',
                ]
              : []),
          ],
        );
        return 0;
      }
      case 'key revoke': {
        if (!target) throw new UsageError(`Falta el id de la clave.\n${USAGE}`);
        const key = await deps.store.revokeKey(target);
        if (!key) throw new UsageError(`No existe la clave «${target}».`);
        print({ id: key.id, revokedAt: iso(key.revokedAt) }, [
          `Clave ${key.id} revocada (${iso(key.revokedAt)}). Deja de funcionar en menos de un minuto.`,
        ]);
        return 0;
      }
      case 'usage show': {
        const org = await organization(target);
        for (const day of [values.from, values.to])
          if (day !== undefined && !DAY.test(day))
            throw new UsageError(`Fecha no válida: «${day}». Usa AAAA-MM-DD.`);
        const rows = await deps.usage.read(org.id, values.from, values.to);
        const total = rows.reduce((sum, r) => sum + r.count, 0);
        print({ organization: org.name, rows, total }, [
          ...rows.map((r) => `${r.day}  ${r.keyId}  ${r.bucket}  ${r.count}`),
          `Total: ${total}`,
        ]);
        return 0;
      }
      case 'usage prune': {
        const deleted = await pruneUsage(deps.usage);
        print({ deleted }, [`Recuentos de más de 13 meses borrados: ${deleted}.`]);
        return 0;
      }
      case 'account create': {
        const email = normalizeEmail(values.email ?? '');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
          throw new UsageError(`Falta --email o no es una dirección válida.\n${USAGE}`);
        const org = await organization(values.org);
        let account: Account;
        try {
          account = await deps.accounts.createAccount({
            email,
            organizationId: org.id,
            now: new Date(),
          });
        } catch (error) {
          if (error instanceof DuplicateEmailError)
            throw new UsageError('Esa dirección ya tiene cuenta.');
          if (error instanceof OrganizationTakenError)
            throw new UsageError(`La organización «${org.name}» ya tiene cuenta.`);
          throw error;
        }
        print({ id: account.id, email, organization: org.name }, [
          `Cuenta ${account.id} creada para «${org.name}». La persona entra pidiendo acceso con esa dirección.`,
        ]);
        return 0;
      }
      case 'account list': {
        const all = await deps.accounts.listAccounts();
        const orgs = new Map(
          (await deps.store.listOrganizations({ all: true })).map((o) => [o.id, o.name]),
        );
        const rows = await Promise.all(
          all.map(async (a) => ({
            id: a.id,
            organization: orgs.get(a.organizationId) ?? a.organizationId,
            createdAt: iso(a.createdAt),
            lastActiveAt: iso(a.lastActiveAt),
            history: await deps.history.count(a.id),
            ...(values['show-email'] ? { email: a.email } : {}),
          })),
        );
        print({ accounts: rows }, [
          ...rows.map(
            (r) =>
              `${r.id}  ${r.organization}  alta ${r.createdAt}  última actividad ${r.lastActiveAt}  historial ${r.history}${'email' in r ? `  ${r.email}` : ''}`,
          ),
          `Cuentas: ${rows.length}`,
        ]);
        return 0;
      }
      case 'account delete': {
        if (!target) throw new UsageError(`Falta la cuenta.\n${USAGE}`);
        const account =
          (await deps.accounts.getAccount(target)) ??
          (await deps.accounts.findAccountByEmail(normalizeEmail(target)));
        if (!account) throw new UsageError('No existe esa cuenta.');
        // Nobody is left paying without an account (009, FR-024).
        try {
          await deps.billing?.cancelForDeletion(account.organizationId);
        } catch (error) {
          if (!(error instanceof ProviderError)) throw error;
          deps.err(
            'No se pudo cancelar su suscripción de pago; la cuenta no se ha borrado. Reintenta más tarde.',
          );
          return 2;
        }
        const organizationId = await deps.accounts.deleteAccount(account.id);
        if (organizationId) await deps.store.setStatus(organizationId, 'inactive');
        print({ id: account.id, deleted: true }, [
          `Cuenta ${account.id} borrada; su organización queda desactivada y sus claves dejan de funcionar en menos de un minuto.`,
        ]);
        return 0;
      }
      case 'batch list': {
        const org = values.org === undefined ? undefined : await organization(values.org);
        const batches = await deps.batches.summaries(org?.id);
        const rows = batches.map((b) => ({
          id: b.id,
          organizationId: b.organizationId,
          tool: b.tool,
          status: b.status,
          total: b.itemCount,
          done: b.doneCount,
          error: b.errorCount,
          createdAt: iso(b.createdAt),
          expiresAt: iso(b.expiresAt),
        }));
        print({ batches: rows }, [
          ...rows.map(
            (r) =>
              `${r.id}  ${r.organizationId}  ${r.tool}  ${r.status}  ${r.done}+${r.error}/${r.total}  ${r.createdAt}  borrado ${r.expiresAt}`,
          ),
          `Lotes: ${rows.length}`,
        ]);
        return 0;
      }
      default:
        throw new UsageError(USAGE);
    }
  } catch (error) {
    if (error instanceof UsageError) {
      deps.err(error.message);
      return 1;
    }
    if (error instanceof DuplicateNameError) {
      deps.err('Ya existe una organización con ese nombre.');
      return 1;
    }
    deps.err('La base de datos no responde.');
    return 2;
  }
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('Falta DATABASE_URL.');
    process.exitCode = 2;
    return;
  }
  const [
    { createDb },
    { createPgKeyStore },
    { createPgUsageStore },
    { PLAN_LIST },
    { createPgBatchStore },
    { createPgAccountStore },
    { createPgHistoryStore },
    { createPgSubscriptionStore },
    { createBillingService },
    { createStripeProvider },
    { createLogger },
  ] = await Promise.all([
    import('../db/client.ts'),
    import('../db/key-store.ts'),
    import('../db/usage-store.ts'),
    import('../quota/plans.ts'),
    import('../db/batch-store.ts'),
    import('../db/account-store.ts'),
    import('../db/history-store.ts'),
    import('../db/subscription-store.ts'),
    import('../billing/service.ts'),
    import('../billing/stripe.ts'),
    import('../privacy/logger.ts'),
  ]);
  const db = createDb(url);
  const env = process.env;
  const keyStore = createPgKeyStore(db.kysely);
  // The same configuration as the API (research R7): without it, payments are off here too.
  const stripe =
    env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET && env.STRIPE_PRICE_ORGANIZATION
      ? createStripeProvider({
          secretKey: env.STRIPE_SECRET_KEY,
          priceId: env.STRIPE_PRICE_ORGANIZATION,
        })
      : null;
  const billing = createBillingService({
    store: createPgSubscriptionStore(db.kysely),
    provider: stripe,
    keys: keyStore,
    now: Date.now,
    webOrigin: env.WEB_ORIGIN ?? 'http://localhost:4321',
    logger: createLogger((line) => process.stderr.write(`${line}\n`)),
  });
  try {
    process.exitCode = await runCli(process.argv.slice(2), {
      store: keyStore,
      usage: createPgUsageStore(db.kysely),
      batches: createPgBatchStore(db.kysely),
      accounts: createPgAccountStore(db.kysely),
      history: createPgHistoryStore(db.kysely),
      billing,
      plans: PLAN_LIST,
      out: (line) => process.stdout.write(`${line}\n`),
      err: (line) => console.error(line),
    });
  } finally {
    await db.close();
  }
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (invokedDirectly) await main();
