<script setup lang="ts">
/**
 * Sign-in island (006, research R2): ask for access with an address, then type the 6-digit code,
 * or confirm the link of the mail. The link carries its token in the fragment (#t=…), which never
 * reaches a server; it is read once, removed from the address bar, and sent only when the person
 * presses "Entrar", so a mail filter that opens the link spends nothing (FR-002).
 */
import { computed, onMounted, ref } from 'vue';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import { accountFetch, saveSession, sessionToken } from '../lib/account-session.ts';
import { toApiLang, useText, type Lang } from '../lib/i18n.ts';
import type { TextKey } from '@urlkit/i18n/runtime';

const props = defineProps<{ lang: Lang }>();
const { text } = useText(props.lang);

type Step = 'email' | 'code' | 'link';
const step = ref<Step>('email');
const email = ref('');
const code = ref('');
const link = ref('');
const challengeId = ref('');
const busy = ref(false);
const problem = ref<{ key: TextKey; params?: Record<string, number | string> } | null>(null);

const accountHref = computed(() => `/${props.lang}/account/`);

onMounted(() => {
  const token = /^#t=([A-Za-z0-9_-]+)$/.exec(window.location.hash)?.[1];
  if (token) {
    link.value = token;
    step.value = 'link';
    history.replaceState(null, '', window.location.pathname);
    return;
  }
  if (sessionToken()) window.location.assign(accountHref.value);
});

function explain(
  code: string,
  params: Record<string, number>,
  retryAfter: number,
): { key: TextKey; params?: Record<string, number> } {
  if (code === 'account.code-invalid') return { key: 'ui.account.error.codeInvalid', params };
  if (code === 'account.challenge-expired') return { key: 'ui.account.error.expired' };
  if (code === 'mail.unavailable') return { key: 'ui.account.error.mail' };
  if (code === 'quota.exceeded')
    return {
      key: 'ui.account.error.quota',
      params: { minutes: Math.max(1, Math.ceil(retryAfter / 60)) },
    };
  if (code === 'request.invalid') return { key: 'ui.account.error.email' };
  return { key: 'ui.account.error.unavailable' };
}

async function ask() {
  if (busy.value || !email.value.trim()) return;
  busy.value = true;
  problem.value = null;
  const res = await accountFetch<{ challengeId: string }>('/sign-in', {
    method: 'POST',
    body: { email: email.value.trim(), lang: toApiLang(props.lang) },
  });
  busy.value = false;
  if (res.kind === 'network') problem.value = { key: 'ui.account.error.network' };
  else if (res.kind === 'error') problem.value = explain(res.code, res.params, res.retryAfter);
  else {
    challengeId.value = res.value.challengeId;
    code.value = '';
    step.value = 'code';
  }
}

async function verify(body: { challengeId: string; code: string } | { link: string }) {
  if (busy.value) return;
  busy.value = true;
  problem.value = null;
  const res = await accountFetch<{ session: string }>('/verify', { method: 'POST', body });
  busy.value = false;
  if (res.kind === 'network') problem.value = { key: 'ui.account.error.network' };
  else if (res.kind === 'error') problem.value = explain(res.code, res.params, res.retryAfter);
  else {
    saveSession(res.value.session);
    window.location.assign(accountHref.value);
  }
}

function restart() {
  step.value = 'email';
  problem.value = null;
  link.value = '';
}
</script>

<template>
  <div class="uk-stack">
    <form v-if="step === 'email'" class="uk-stack" @submit.prevent="ask">
      <div class="field">
        <label for="account-email">{{ text('ui.account.email') }}</label>
        <input
          id="account-email"
          v-model="email"
          type="email"
          autocomplete="email"
          inputmode="email"
          required
        />
      </div>
      <div class="uk-row">
        <button
          type="submit"
          class="uk-button"
          data-variant="primary"
          :disabled="busy || !email.trim()"
        >
          {{ text('ui.account.signin.send') }}
        </button>
        <span v-if="busy" role="status" class="uk-muted">{{
          text('ui.account.signin.sending')
        }}</span>
      </div>
    </form>

    <form
      v-else-if="step === 'code'"
      class="uk-stack"
      @submit.prevent="verify({ challengeId, code })"
    >
      <p role="status">{{ text('ui.account.code.sent', { email: email.trim() }) }}</p>
      <div class="field">
        <label for="account-code">{{ text('ui.account.code') }}</label>
        <input
          id="account-code"
          v-model="code"
          inputmode="numeric"
          autocomplete="one-time-code"
          pattern="\d{6}"
          maxlength="6"
          required
        />
      </div>
      <div class="uk-row">
        <button
          type="submit"
          class="uk-button"
          data-variant="primary"
          :disabled="busy || code.length !== 6"
        >
          {{ text('ui.account.enter') }}
        </button>
        <button type="button" class="uk-button" @click="restart">
          {{ text('ui.account.code.other') }}
        </button>
      </div>
    </form>

    <section v-else class="uk-card uk-stack" aria-labelledby="account-link">
      <h2 id="account-link" class="uk-label">{{ text('ui.account.link.title') }}</h2>
      <p>{{ text('ui.account.link.text') }}</p>
      <div class="uk-row">
        <button
          type="button"
          class="uk-button"
          data-variant="primary"
          :disabled="busy"
          @click="verify({ link })"
        >
          {{ text('ui.account.enter') }}
        </button>
        <button type="button" class="uk-button" @click="restart">
          {{ text('ui.account.code.other') }}
        </button>
      </div>
    </section>

    <ErrorMessage v-if="problem" :message="text(problem.key, problem.params)" />
    <p class="uk-muted">{{ text('ui.account.privacy') }}</p>
  </div>
</template>

<style scoped>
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
</style>
