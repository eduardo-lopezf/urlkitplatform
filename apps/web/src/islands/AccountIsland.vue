<script setup lang="ts">
/**
 * Account island (006): the address, the organization, its plan and what is left of each limit;
 * the keys (US2); the usage, the address change and the deletion (US3). Without a session, or with
 * one that is no longer valid, it goes to the sign-in page; signing out in another tab does too.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import type {
  AccountKeySchema,
  AccountSchema,
  BillingStateSchema,
  CreatedKeySchema,
  z,
} from '@urlkit/contracts';
import {
  accountFetch,
  type AccountResponse,
  forgetSession,
  onSessionChange,
  saveSession,
  sessionToken,
} from '../lib/account-session.ts';
import { LIMIT_ROWS } from '../lib/api-limits.ts';
import { API_URL } from '../lib/config.ts';
import { TERMS_EFFECTIVE } from '../lib/terms.ts';
import { LOCALE, toApiLang, useText, type Lang } from '../lib/i18n.ts';
import type { TextKey } from '@urlkit/i18n/runtime';

type Account = z.infer<typeof AccountSchema>;
type Billing = z.infer<typeof BillingStateSchema>;
type AccountKey = z.infer<typeof AccountKeySchema>;
type CreatedKey = z.infer<typeof CreatedKeySchema>;

const props = defineProps<{ lang: Lang }>();
const { text } = useText(props.lang);

const account = ref<Account | null>(null);
const problem = ref<TextKey | null>(null);
const busy = ref(false);
let stop: (() => void) | undefined;

const keys = ref<AccountKey[]>([]);
/** The full key, shown only right after creating it (FR-020). */
const fresh = ref<CreatedKey | null>(null);

/** A first request with the new key, ready to paste: the same one the API page shows. */
const example = (key: string) =>
  `curl -X POST ${API_URL}/v1/clean \\\n  -H 'content-type: application/json' \\\n  -H 'authorization: Bearer ${key}' \\\n  -d '{"url":"https://ejemplo.com/?utm_source=x&id=1"}'`;

/** The «Plan» section (009): the plan, the offer or the subscription, and why a step failed. */
const billing = ref<Billing | null>(null);
const billingNotice = ref<TextKey | null>(null);
const billingProblem = ref<TextKey | null>(null);
const shortDate = (iso: string | undefined) =>
  iso ? new Date(iso).toLocaleDateString(LOCALE[props.lang], { dateStyle: 'medium' }) : '';
const price = (cents: number, currency: string) =>
  new Intl.NumberFormat(LOCALE[props.lang], { style: 'currency', currency }).format(cents / 100);

const keyProblem = ref<TextKey | null>(null);
const confirming = ref<string | null>(null);

type UsageRow = { day: string; keyId: string; bucket: string; count: number };
const usage = ref<{ rows: UsageRow[]; total: number } | null>(null);

const newEmail = ref('');
const emailChallenge = ref('');
const emailCode = ref('');
const emailProblem = ref<{ key: TextKey; params?: Record<string, number> } | null>(null);
const emailDone = ref(false);

/** How full the history is (007), for the link to it; null until known. */
const history = ref<{ total: number; max: number } | null>(null);

const deleteConfirm = ref('');
const deleteProblem = ref<TextKey | null>(null);

/** The texts of a failed address change or deletion. */
function explain(
  code: string,
  params: Record<string, number>,
): { key: TextKey; params?: Record<string, number> } {
  if (code === 'account.code-invalid') return { key: 'ui.account.error.codeInvalid', params };
  if (code === 'account.challenge-expired') return { key: 'ui.account.error.expired' };
  if (code === 'mail.unavailable') return { key: 'ui.account.error.mail' };
  if (code === 'quota.exceeded') return { key: 'ui.account.error.quota', params: { minutes: 60 } };
  if (code === 'request.invalid') return { key: 'ui.account.error.email' };
  return { key: 'ui.account.error.unavailable' };
}

const day = (iso: string) => new Date(iso).toLocaleDateString(LOCALE[props.lang]);

const signInHref = `/${props.lang}/account/sign-in/`;
const toSignIn = () => window.location.assign(signInHref);

/** The tools of a bucket, as the API page names them; batches and reports (008) have their own text. */
const toolsOf = (bucket: string) =>
  bucket === 'batches'
    ? text('ui.account.limits.batches')
    : bucket === 'reports'
      ? text('ui.account.limits.reports')
      : (LIMIT_ROWS.find((row) => row.bucket === bucket)?.tools ?? bucket);

const windowOf = (row: Account['limits'][number]) =>
  [
    row.hour === undefined ? '' : text('ui.account.limits.hour', { count: row.hour }),
    row.day === undefined ? '' : text('ui.account.limits.day', { count: row.day }),
  ]
    .filter(Boolean)
    .join(' · ');

async function load() {
  if (!sessionToken()) return toSignIn();
  const res = await accountFetch<Account>('');
  if (res.kind === 'ok') {
    account.value = res.value;
    await Promise.all([loadKeys(), loadUsage(), loadHistory(), loadBilling()]);
  } else if (res.kind === 'error' && res.status === 401) {
    forgetSession();
    toSignIn();
  } else
    problem.value =
      res.kind === 'network' ? 'ui.account.error.network' : 'ui.account.error.unavailable';
}

async function loadKeys() {
  const res = await accountFetch<{ keys: AccountKey[] }>('/keys');
  if (res.kind === 'ok') keys.value = res.value.keys;
}

/** A session that ended meanwhile (signed out elsewhere, expired) goes back to signing in. */
function ended(res: AccountResponse<unknown>): boolean {
  if (res.kind !== 'error' || res.status !== 401) return false;
  forgetSession();
  toSignIn();
  return true;
}

async function createKey() {
  if (busy.value) return;
  busy.value = true;
  keyProblem.value = null;
  const res = await accountFetch<CreatedKey>('/keys', { method: 'POST' });
  busy.value = false;
  if (ended(res)) return;
  if (res.kind === 'ok') {
    fresh.value = res.value;
    await loadKeys();
  } else if (res.kind === 'error' && res.code === 'account.key-limit')
    keyProblem.value = 'ui.account.keys.limit';
  else if (res.kind === 'error' && res.code === 'account.organization-inactive')
    keyProblem.value = 'ui.account.inactive';
  else
    keyProblem.value =
      res.kind === 'network' ? 'ui.account.error.network' : 'ui.account.error.unavailable';
}

async function revoke(id: string) {
  if (busy.value) return;
  busy.value = true;
  keyProblem.value = null;
  const res = await accountFetch(`/keys/${encodeURIComponent(id)}/revoke`, { method: 'POST' });
  busy.value = false;
  if (ended(res)) return;
  confirming.value = null;
  if (res.kind !== 'ok') {
    // The key still works: say so instead of closing as if it had been revoked.
    keyProblem.value =
      res.kind === 'network' ? 'ui.account.error.network' : 'ui.account.error.unavailable';
    return;
  }
  if (fresh.value?.id === id) fresh.value = null;
  await loadKeys();
}

async function loadHistory() {
  const res = await accountFetch<{ total: number; max: number }>('/history?limit=1');
  if (res.kind === 'ok') history.value = { total: res.value.total, max: res.value.max };
}

/**
 * The plan and the subscription (009). Coming back from the provider's page (`?billing=done`), it
 * first asks the API to read the subscription there, so the paid plan shows even if the provider's
 * notice has not arrived; then it drops the parameter from the address.
 */
async function loadBilling() {
  const back = new URLSearchParams(window.location.search).get('billing');
  const res =
    back === 'done'
      ? await accountFetch<Billing>('/billing/sync', { method: 'POST' })
      : await accountFetch<Billing>('/billing');
  if (res.kind !== 'ok') return; // the rest of the account works without this section
  billing.value = res.value;
  if (res.value.plan !== account.value?.organization.plan) {
    // The plan changed just now: the account and its limits were read before.
    const again = await accountFetch<Account>('');
    if (again.kind === 'ok') account.value = again.value;
  }
  if (back === 'done')
    billingNotice.value =
      res.value.plan === res.value.offer?.plan || res.value.subscription
        ? 'ui.account.billing.done'
        : 'ui.account.billing.pending';
  if (back === 'cancelled') billingNotice.value = 'ui.account.billing.cancelled';
  if (back) window.history.replaceState(null, '', window.location.pathname);
}

/** Checkout or the portal: the API answers the provider's page, and the browser goes there. */
async function toProvider(path: '/billing/checkout' | '/billing/portal') {
  if (busy.value) return;
  busy.value = true;
  billingProblem.value = null;
  const res = await accountFetch<{ url: string }>(path, {
    method: 'POST',
    body: { lang: toApiLang(props.lang) },
  });
  if (res.kind === 'ok') return window.location.assign(res.value.url);
  busy.value = false;
  billingProblem.value =
    res.kind === 'error' && res.code === 'billing.organization-inactive'
      ? 'ui.account.billing.inactive'
      : res.kind === 'error' && res.code === 'quota.exceeded'
        ? 'ui.account.billing.limit'
        : 'ui.account.billing.error';
}

async function loadUsage() {
  const res = await accountFetch<{ rows: UsageRow[]; total: number }>('/usage');
  if (res.kind === 'ok') usage.value = res.value;
}

async function askEmailChange() {
  if (busy.value || !newEmail.value.trim()) return;
  busy.value = true;
  emailProblem.value = null;
  emailDone.value = false;
  const res = await accountFetch<{ challengeId: string }>('/email', {
    method: 'POST',
    body: { email: newEmail.value.trim(), lang: toApiLang(props.lang) },
  });
  busy.value = false;
  if (res.kind === 'ok') emailChallenge.value = res.value.challengeId;
  else
    emailProblem.value =
      res.kind === 'network' ? { key: 'ui.account.error.network' } : explain(res.code, res.params);
}

async function confirmEmailChange() {
  if (busy.value) return;
  busy.value = true;
  emailProblem.value = null;
  const res = await accountFetch<{ session: string; account: Account }>('/email/verify', {
    method: 'POST',
    body: { challengeId: emailChallenge.value, code: emailCode.value },
  });
  busy.value = false;
  if (res.kind === 'ok') {
    // Every session was closed; this page gets the new one.
    saveSession(res.value.session);
    account.value = res.value.account;
    emailChallenge.value = '';
    emailCode.value = '';
    newEmail.value = '';
    emailDone.value = true;
  } else
    emailProblem.value =
      res.kind === 'network' ? { key: 'ui.account.error.network' } : explain(res.code, res.params);
}

async function deleteAccount() {
  if (busy.value) return;
  busy.value = true;
  deleteProblem.value = null;
  const res = await accountFetch('', { method: 'DELETE', body: { confirm: deleteConfirm.value } });
  busy.value = false;
  if (res.kind === 'ok') {
    forgetSession();
    toSignIn();
  } else if (res.kind === 'error' && res.code === 'account.confirm-mismatch')
    deleteProblem.value = 'ui.account.delete.mismatch';
  else if (res.kind === 'error' && res.code === 'billing.unavailable')
    deleteProblem.value = 'ui.account.billing.deleteFailed';
  else
    deleteProblem.value =
      res.kind === 'network' ? 'ui.account.error.network' : 'ui.account.error.unavailable';
}

async function signOut(all: boolean) {
  if (busy.value) return;
  busy.value = true;
  await accountFetch(all ? '/sign-out-all' : '/sign-out', { method: 'POST' });
  forgetSession();
  toSignIn();
}

onMounted(() => {
  stop = onSessionChange((token) => {
    if (!token) toSignIn();
  });
  void load();
});
onBeforeUnmount(() => stop?.());
</script>

<template>
  <div class="uk-stack">
    <p v-if="!account && !problem" role="status" class="uk-muted">
      {{ text('ui.account.loading') }}
    </p>
    <ErrorMessage v-if="problem" :message="text(problem)" />

    <template v-if="account">
      <section class="uk-card uk-stack" aria-labelledby="account-who">
        <h2 id="account-who" class="uk-label">{{ text('ui.account.who') }}</h2>
        <dl class="facts">
          <dt>{{ text('ui.account.email') }}</dt>
          <dd class="mono">{{ account.email }}</dd>
          <dt>{{ text('ui.account.organization') }}</dt>
          <dd class="mono">{{ account.organization.name }}</dd>
          <dt>{{ text('ui.account.plan') }}</dt>
          <dd>{{ account.organization.plan }}</dd>
        </dl>
        <p v-if="account.organization.status === 'inactive'" class="notice" role="status">
          {{ text('ui.account.inactive') }}
        </p>
        <div class="uk-row">
          <button type="button" class="uk-button" :disabled="busy" @click="signOut(false)">
            {{ text('ui.account.signout') }}
          </button>
          <button type="button" class="uk-button" :disabled="busy" @click="signOut(true)">
            {{ text('ui.account.signoutAll') }}
          </button>
        </div>
      </section>

      <section v-if="billing" class="uk-card uk-stack" aria-labelledby="account-billing">
        <h2 id="account-billing" class="uk-label">{{ text('ui.account.billing.title') }}</h2>
        <p>{{ text('ui.account.billing.current', { plan: billing.plan }) }}</p>
        <p v-if="billingNotice" role="status" class="notice">{{ text(billingNotice) }}</p>
        <template v-if="billing.subscription">
          <p v-if="billing.subscription.status === 'active'">
            {{
              text('ui.account.billing.active', {
                date: shortDate(billing.subscription.currentPeriodEnd),
              })
            }}
          </p>
          <p v-else-if="billing.subscription.status === 'canceling'">
            {{
              text('ui.account.billing.canceling', {
                date: shortDate(billing.subscription.currentPeriodEnd),
              })
            }}
          </p>
          <p v-else-if="billing.subscription.status === 'past_due'" class="notice" role="status">
            {{
              billing.subscription.nextRetryAt
                ? text('ui.account.billing.pastDue', {
                    date: shortDate(billing.subscription.nextRetryAt),
                  })
                : text('ui.account.billing.pastDueSoon')
            }}
          </p>
          <p v-else>{{ text('ui.account.billing.incomplete') }}</p>
          <p class="uk-muted">{{ text('ui.account.billing.manageNote') }}</p>
          <p>
            <button
              type="button"
              class="uk-button"
              :disabled="busy"
              @click="toProvider('/billing/portal')"
            >
              {{ text('ui.account.billing.manage') }}
            </button>
          </p>
        </template>
        <template v-else-if="billing.offer">
          <p v-if="billing.endedAt" class="notice" role="status">
            {{
              text(
                billing.endedReason === 'payment-failed'
                  ? 'ui.account.billing.endedUnpaid'
                  : 'ui.account.billing.ended',
                { date: shortDate(billing.endedAt) },
              )
            }}
          </p>
          <p>
            {{
              text('ui.account.billing.offer', {
                plan: billing.offer.plan,
                price: price(billing.offer.monthlyPrice, billing.offer.currency),
              })
            }}
          </p>
          <p class="uk-muted">{{ text('ui.account.billing.buyNote') }}</p>
          <p v-if="TERMS_EFFECTIVE !== null">
            <a :href="`/${props.lang}/terms/`">{{ text('ui.account.billing.terms') }}</a>
          </p>
          <p v-if="!billing.organizationActive">{{ text('ui.account.billing.inactive') }}</p>
          <p v-else>
            <button
              type="button"
              class="uk-button"
              data-variant="primary"
              :disabled="busy"
              @click="toProvider('/billing/checkout')"
            >
              {{ text('ui.account.billing.buy') }}
            </button>
          </p>
        </template>
        <p v-else-if="!billing.available" class="uk-muted">{{ text('ui.account.billing.off') }}</p>
        <ErrorMessage v-if="billingProblem" :message="text(billingProblem)" />
      </section>

      <section class="uk-card uk-stack" aria-labelledby="account-history">
        <h2 id="account-history" class="uk-label">{{ text('ui.history.link') }}</h2>
        <p>
          <a :href="`/${lang}/account/history/`">{{
            history ? text('ui.history.link.count', history) : text('ui.history.title')
          }}</a>
        </p>
      </section>

      <section class="uk-card uk-stack" aria-labelledby="account-keys">
        <h2 id="account-keys" class="uk-label">{{ text('ui.account.keys') }}</h2>
        <p class="uk-muted">
          {{ text('ui.account.keys.howto') }}
          <a :href="`/${props.lang}/api/`">{{ text('ui.account.keys.docs') }}</a>
        </p>
        <div v-if="fresh" class="notice uk-stack" role="status">
          <p>{{ text('ui.account.keys.new') }}</p>
          <p class="mono key">{{ fresh.key }}</p>
          <CopyButton
            :value="fresh.key"
            :label="text('ui.account.keys.copy')"
            :copied-label="text('ui.account.keys.copied')"
            variant="primary"
          />
          <p>{{ text('ui.account.keys.try') }}</p>
          <pre class="mono" tabindex="0">{{ example(fresh.key) }}</pre>
        </div>
        <ErrorMessage
          v-if="keyProblem"
          :message="text(keyProblem, { max: account.maxActiveKeys })"
        />
        <p v-if="keys.length === 0" class="uk-muted">{{ text('ui.account.keys.none') }}</p>
        <ul v-else class="keys">
          <li v-for="key in keys" :key="key.id">
            <span class="mono">{{ key.id }}</span>
            <span class="uk-muted">{{
              key.revokedAt
                ? text('ui.account.keys.revokedOn', { date: day(key.revokedAt) })
                : text('ui.account.keys.createdOn', { date: day(key.createdAt) })
            }}</span>
            <template v-if="!key.revokedAt">
              <div
                v-if="confirming === key.id"
                class="uk-stack"
                role="alertdialog"
                :aria-label="text('ui.account.keys.revoke')"
              >
                <p>{{ text('ui.account.keys.confirm', { id: key.id }) }}</p>
                <div class="uk-row">
                  <button
                    type="button"
                    class="uk-button"
                    data-variant="primary"
                    :disabled="busy"
                    @click="revoke(key.id)"
                  >
                    {{ text('ui.account.keys.confirmYes') }}
                  </button>
                  <button type="button" class="uk-button" @click="confirming = null">
                    {{ text('ui.account.keys.cancel') }}
                  </button>
                </div>
              </div>
              <button v-else type="button" class="uk-button" @click="confirming = key.id">
                {{ text('ui.account.keys.revoke') }}
              </button>
            </template>
          </li>
        </ul>
        <div class="uk-row">
          <button
            type="button"
            class="uk-button"
            data-variant="primary"
            :disabled="busy || account.organization.status !== 'active'"
            @click="createKey"
          >
            {{ text('ui.account.keys.create') }}
          </button>
        </div>
      </section>

      <section class="uk-card uk-stack" aria-labelledby="account-limits">
        <h2 id="account-limits" class="uk-label">{{ text('ui.account.limits') }}</h2>
        <ul class="limits">
          <li v-for="row in account.limits" :key="row.bucket">
            <span class="tools">{{ toolsOf(row.bucket) }}</span>
            <span class="uk-muted">{{ windowOf(row) }}</span>
            <span>{{ text('ui.account.limits.remaining', { count: row.remaining }) }}</span>
          </li>
          <li v-if="account.batch">
            <span class="tools">{{ text('ui.account.limits.batchItems') }}</span>
            <span class="uk-muted">{{
              text('ui.account.limits.batch', {
                perBatch: account.batch.itemsPerBatch,
                perDay: account.batch.itemsPerDay,
              })
            }}</span>
            <span>{{
              text('ui.account.limits.remaining', { count: account.batch.remainingToday })
            }}</span>
          </li>
        </ul>
      </section>
      <section class="uk-card uk-stack" aria-labelledby="account-usage">
        <h2 id="account-usage" class="uk-label">{{ text('ui.account.usage') }}</h2>
        <p v-if="!usage || usage.rows.length === 0" class="uk-muted">
          {{ text('ui.account.usage.none') }}
        </p>
        <template v-else>
          <p>{{ text('ui.account.usage.total', { count: usage.total }) }}</p>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">{{ text('ui.account.usage.day') }}</th>
                  <th scope="col">{{ text('ui.account.usage.key') }}</th>
                  <th scope="col">{{ text('ui.account.usage.tools') }}</th>
                  <th scope="col">{{ text('ui.account.usage.count') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in usage.rows" :key="`${row.day}${row.keyId}${row.bucket}`">
                  <td>{{ row.day }}</td>
                  <td class="mono">{{ row.keyId }}</td>
                  <td>{{ toolsOf(row.bucket) }}</td>
                  <td>{{ row.count }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </section>

      <section class="uk-card uk-stack" aria-labelledby="account-email">
        <h2 id="account-email" class="uk-label">{{ text('ui.account.change') }}</h2>
        <p v-if="emailDone" role="status">{{ text('ui.account.change.done') }}</p>
        <form v-if="!emailChallenge" class="uk-stack" @submit.prevent="askEmailChange">
          <div class="field">
            <label for="account-new-email">{{ text('ui.account.change.new') }}</label>
            <input
              id="account-new-email"
              v-model="newEmail"
              type="email"
              autocomplete="email"
              required
            />
          </div>
          <div class="uk-row">
            <button type="submit" class="uk-button" :disabled="busy || !newEmail.trim()">
              {{ text('ui.account.signin.send') }}
            </button>
          </div>
        </form>
        <form v-else class="uk-stack" @submit.prevent="confirmEmailChange">
          <p role="status">{{ text('ui.account.code.sent', { email: newEmail.trim() }) }}</p>
          <div class="field">
            <label for="account-email-code">{{ text('ui.account.code') }}</label>
            <input
              id="account-email-code"
              v-model="emailCode"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="6"
              required
            />
          </div>
          <div class="uk-row">
            <button
              type="submit"
              class="uk-button"
              data-variant="primary"
              :disabled="busy || emailCode.length !== 6"
            >
              {{ text('ui.account.change.confirm') }}
            </button>
            <button type="button" class="uk-button" @click="emailChallenge = ''">
              {{ text('ui.account.keys.cancel') }}
            </button>
          </div>
        </form>
        <ErrorMessage v-if="emailProblem" :message="text(emailProblem.key, emailProblem.params)" />
      </section>

      <section class="uk-card uk-stack" aria-labelledby="account-delete">
        <h2 id="account-delete" class="uk-label">{{ text('ui.account.delete') }}</h2>
        <p>{{ text('ui.account.delete.what') }}</p>
        <p v-if="billing?.subscription">
          {{ text('ui.account.delete.billing') }}
        </p>
        <form class="uk-stack" @submit.prevent="deleteAccount">
          <div class="field">
            <label for="account-delete-confirm">{{ text('ui.account.delete.type') }}</label>
            <input
              id="account-delete-confirm"
              v-model="deleteConfirm"
              type="email"
              autocomplete="off"
              required
            />
          </div>
          <div class="uk-row">
            <button type="submit" class="uk-button" :disabled="busy || !deleteConfirm.trim()">
              {{ text('ui.account.delete.button') }}
            </button>
          </div>
        </form>
        <ErrorMessage v-if="deleteProblem" :message="text(deleteProblem)" />
      </section>
    </template>
  </div>
</template>

<style scoped>
.facts {
  display: grid;
  grid-template-columns: minmax(0, max-content) minmax(0, 1fr);
  gap: var(--space-2) var(--space-4);
  margin: 0;
}
.facts dt {
  color: var(--color-muted);
}
.facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.limits {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: var(--space-3);
}
.limits li {
  display: grid;
  gap: var(--space-1);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--color-border);
}
.keys {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: var(--space-3);
}
.keys li {
  display: grid;
  gap: var(--space-2);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--color-border);
}
.key {
  overflow-wrap: anywhere;
}
pre {
  margin: 0;
  overflow-x: auto;
  padding: var(--space-3);
  border-radius: var(--radius);
  background: var(--color-surface);
}
.field {
  display: grid;
  gap: var(--space-2);
}
input {
  font: inherit;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  color: var(--color-text);
  max-width: 100%;
}
.table-wrap {
  overflow-x: auto;
}
table {
  border-collapse: collapse;
  width: 100%;
}
th,
td {
  text-align: left;
  padding: var(--space-1) var(--space-2);
  border-bottom: 1px solid var(--color-border);
  overflow-wrap: anywhere;
}
.tools {
  font-weight: 600;
  overflow-wrap: anywhere;
}
</style>
