/**
 * Deleting unused accounts (006, FR-042, research R10). An account is used when it signs in or one
 * of its keys is used (`usage_daily`). Thirty days before 24 months without use it gets a warning;
 * at 24 months, with no use since the warning, it is deleted like FR-040. The API runs it at
 * start-up and daily; running it twice changes nothing.
 */
import type { UsageStore } from '../usage/record.ts';
import type { Mailer } from './mail/mailer.ts';
import { inactivityMail } from './mail/templates.ts';
import type { AccountService } from './service.ts';
import type { AccountStore } from './store.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
export const INACTIVITY_INTERVAL_MS = DAY_MS;

export function deletionDate(lastActive: Date): Date {
  const date = new Date(lastActive);
  date.setUTCMonth(date.getUTCMonth() + 24);
  return date;
}

export const warningDate = (lastActive: Date) =>
  new Date(deletionDate(lastActive).getTime() - 30 * DAY_MS);

export async function runInactivity({
  store,
  usage,
  mailer,
  service,
  now,
  webOrigin,
}: {
  store: AccountStore;
  usage: UsageStore | null;
  mailer: Mailer;
  service: Pick<AccountService, 'remove'>;
  now: Date;
  webOrigin: string;
}) {
  let warned = 0;
  let deleted = 0;
  for (const account of await store.listAccounts()) {
    // The last day a key of the organization was used, read as the end of that day.
    const rows = usage ? await usage.read(account.organizationId) : [];
    const lastKeyDay = rows.at(-1)?.day;
    const keyUse = lastKeyDay ? new Date(`${lastKeyDay}T23:59:59.999Z`) : undefined;
    const lastActive = keyUse && keyUse > account.lastActiveAt ? keyUse : account.lastActiveAt;
    // A warning only counts if nothing happened after it.
    const warnedAt =
      account.deletionWarnedAt && account.deletionWarnedAt >= lastActive
        ? account.deletionWarnedAt
        : null;
    if (warnedAt && now >= deletionDate(lastActive)) {
      // A subscription that cannot be cancelled now keeps the account until the next run (009).
      try {
        await service.remove(account);
        deleted += 1;
      } catch {
        // Not counted: the result keeps its shape (006), and the next daily run tries again.
      }
    } else if (!warnedAt && now >= warningDate(lastActive)) {
      // A warning that cannot be sent does not stop the deletion: it is a courtesy.
      await mailer
        .send(
          inactivityMail(
            account.email,
            deletionDate(lastActive),
            `${webOrigin}/es/account/sign-in`,
          ),
        )
        .catch(() => undefined);
      await store.markWarned(account.id, now);
      warned += 1;
    }
  }
  return { warned, deleted };
}
