<script setup lang="ts">
/**
 * Account island (006): the address, the organization, its plan and what is left of each limit;
 * the keys (US2); the usage, the address change and the deletion (US3). Without a session, or with
 * one that is no longer valid, it goes to the sign-in page; signing out in another tab does too.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import type { AccountKeySchema, AccountSchema, CreatedKeySchema, z } from '@urlkit/contracts';
import {
  accountFetch,
  forgetSession,
  onSessionChange,
  saveSession,
  sessionToken,
} from '../lib/account-session.ts';
import { LIMIT_ROWS } from '../lib/api-limits.ts';
import { API_URL } from '../lib/config.ts';
import { useText, type Lang } from '../lib/i18n.ts';
import type { TextKey } from '@urlkit/i18n';

type Account = z.infer<typeof AccountSchema>;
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

const keyProblem = ref<TextKey | null>(null);
const confirming = ref<string | null>(null);

type UsageRow = { day: string; keyId: string; bucket: string; count: number };
const usage = ref<{ rows: UsageRow[]; total: number } | null>(null);

const newEmail = ref('');
const emailChallenge = ref('');
const emailCode = ref('');
const emailProblem = ref<{ key: TextKey; params?: Record<string, number> } | null>(null);
const emailDone = ref(false);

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

const day = (iso: string) => new Date(iso).toLocaleDateString(props.lang);

const signInHref = `/${props.lang}/account/sign-in`;
const toSignIn = () => window.location.assign(signInHref);

/** The tools of a bucket, as the API page names them; the batch operations have their own text. */
const toolsOf = (bucket: string) =>
  bucket === 'batches'
    ? text('ui.account.limits.batches')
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
    await Promise.all([loadKeys(), loadUsage()]);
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

async function createKey() {
  if (busy.value) return;
  busy.value = true;
  keyProblem.value = null;
  const res = await accountFetch<CreatedKey>('/keys', { method: 'POST' });
  busy.value = false;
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
  await accountFetch(`/keys/${encodeURIComponent(id)}/revoke`, { method: 'POST' });
  busy.value = false;
  confirming.value = null;
  if (fresh.value?.id === id) fresh.value = null;
  await loadKeys();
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
    body: { email: newEmail.value.trim(), lang: props.lang },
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

      <section class="uk-card uk-stack" aria-labelledby="account-keys">
        <h2 id="account-keys" class="uk-label">{{ text('ui.account.keys') }}</h2>
        <p class="uk-muted">
          {{ text('ui.account.keys.howto') }}
          <a :href="`/${props.lang}/api`">{{ text('ui.account.keys.docs') }}</a>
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
