<script setup lang="ts">
/**
 * The result of HTTP Headers (007/T013, research R3): final response, security checks, cookies and
 * every header in order, shown by its island and by a history entry with the same markup. Every
 * value is escaped text; cookie values never reach the page (the API omits them).
 */
import { computed } from 'vue';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import InertLink from '@urlkit/ui/components/InertLink.vue';
import type { ServerTools } from '../lib/api.ts';
import { useText, type Lang } from '../lib/i18n.ts';
import { toolHref } from '../lib/share.ts';
import { PUBLISHED_TOOLS } from '../lib/tools.ts';

type Analysis = ServerTools['headers']['response'];

const props = defineProps<{ result: Analysis; lang: Lang }>();
const emit = defineEmits<{ track: [outcome: 'copied' | 'sent-to'] }>();
const { text } = useText(props.lang);

const headerText = computed(() =>
  props.result.headers.map((h) => `${h.name}: ${h.value}`).join('\n'),
);

/** `strict-transport-security` → `Strict-Transport-Security`. */
const display = (header: string) =>
  header
    .split('-')
    .map((w) => (w === 'x' ? 'X' : w.charAt(0).toUpperCase() + w.slice(1)))
    .join('-');
</script>

<template>
  <section class="uk-card" aria-labelledby="headers-final">
    <h2 id="headers-final" class="uk-label">{{ text('ui.headers.final') }}</h2>
    <p v-if="result.status !== null" class="status">
      <span class="tag">{{ text('ui.headers.status', { status: result.status }) }}</span>
    </p>
    <p v-if="result.finalUrl" class="mono url">
      <InertLink :href="result.finalUrl" :text="result.finalUrl" />
    </p>
    <p v-else role="status">{{ text(`ui.inspect.stop.${result.stopReason}`) }}</p>
    <ErrorMessage v-if="result.error" :message="text(result.error)" />
    <p v-if="result.error?.code === 'inspect.tls' && PUBLISHED_TOOLS.includes('tls')">
      <a
        class="uk-button"
        :href="toolHref(lang, 'tls', { target: result.input })"
        @click="emit('track', 'sent-to')"
        >{{ text('ui.headers.toTls') }}</a
      >
    </p>
    <p v-if="result.hops > 0" class="uk-row">
      <span class="uk-muted">{{ text('ui.headers.hops', { count: result.hops }) }}</span>
      <a
        class="uk-button"
        :href="toolHref(lang, 'inspect', { url: result.input })"
        @click="emit('track', 'sent-to')"
        >{{ text('ui.headers.viewChain') }}</a
      >
    </p>
  </section>

  <p v-if="result.headers.length === 0" class="uk-muted">{{ text('ui.headers.noResponse') }}</p>

  <section v-if="result.security.length" aria-labelledby="headers-security" class="uk-stack">
    <h2 id="headers-security" class="uk-label">{{ text('ui.headers.security') }}</h2>
    <table>
      <thead>
        <tr>
          <th scope="col">{{ text('ui.headers.header') }}</th>
          <th scope="col">{{ text('ui.headers.state') }}</th>
          <th scope="col">{{ text('ui.headers.detail') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="check in result.security" :key="check.header" :data-state="check.state">
          <th scope="row" class="mono">{{ display(check.header) }}</th>
          <td>
            <span class="state">{{ text(`ui.headers.state.${check.state}`) }}</span>
          </td>
          <td>
            <ul v-if="check.findings.length" class="findings">
              <li v-for="finding in check.findings" :key="finding.code">{{ text(finding) }}</li>
            </ul>
            <span v-else-if="check.state === 'not-applicable'" class="uk-muted">{{
              text('ui.headers.na')
            }}</span>
            <span v-else class="uk-muted">{{ text('ui.headers.ok') }}</span>
          </td>
        </tr>
      </tbody>
    </table>
  </section>

  <section v-if="result.cookies.length" aria-labelledby="headers-cookies" class="uk-stack">
    <h2 id="headers-cookies" class="uk-label">{{ text('ui.headers.cookies') }}</h2>
    <p class="uk-muted">{{ text('ui.headers.cookieNote') }}</p>
    <table>
      <thead>
        <tr>
          <th scope="col">{{ text('ui.headers.cookie') }}</th>
          <th scope="col">Secure</th>
          <th scope="col">HttpOnly</th>
          <th scope="col">SameSite</th>
          <th scope="col">{{ text('ui.headers.detail') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(cookie, i) in result.cookies" :key="`${i}-${cookie.name}`">
          <td class="mono">{{ cookie.name }}</td>
          <td>{{ text(cookie.secure ? 'ui.headers.yes' : 'ui.headers.no') }}</td>
          <td>{{ text(cookie.httpOnly ? 'ui.headers.yes' : 'ui.headers.no') }}</td>
          <td>{{ cookie.sameSite ?? '—' }}</td>
          <td>
            <ul v-if="cookie.findings.length" class="findings">
              <li v-for="finding in cookie.findings" :key="finding.code">
                {{ text(finding) }}
              </li>
            </ul>
            <span v-else class="uk-muted">{{ text('ui.headers.ok') }}</span>
          </td>
        </tr>
      </tbody>
    </table>
  </section>

  <section v-if="result.headers.length" aria-labelledby="headers-list" class="uk-stack">
    <div class="uk-row between">
      <h2 id="headers-list" class="uk-label">{{ text('ui.headers.list') }}</h2>
      <CopyButton
        :value="headerText"
        :label="text('ui.headers.copy')"
        :copied-label="text('ui.headers.copied')"
        @copied="emit('track', 'copied')"
      />
    </div>
    <table>
      <thead>
        <tr>
          <th scope="col">{{ text('ui.headers.name') }}</th>
          <th scope="col">{{ text('ui.headers.value') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(h, i) in result.headers" :key="`${i}-${h.name}`">
          <td class="mono">{{ h.name }}</td>
          <td class="mono value">{{ h.value }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.status {
  margin: 0 0 var(--space-2);
}
.tag {
  padding: 0 var(--space-2);
  border-radius: var(--radius-sm);
  background: var(--color-accent-soft);
  font-size: var(--text-xs);
  font-weight: 600;
}
.url {
  margin: 0;
  word-break: break-all;
}
.between {
  justify-content: space-between;
}
table {
  width: 100%;
  border-collapse: collapse;
}
th {
  text-align: left;
  font-size: var(--text-sm);
}
th,
td {
  padding: var(--space-1) var(--space-2);
  vertical-align: top;
  border-bottom: 1px solid var(--color-border);
}
.value {
  word-break: break-all;
}
.findings {
  margin: 0;
  padding-left: var(--space-4);
  font-size: var(--text-sm);
}
tr[data-state='missing'] .state,
tr[data-state='misconfigured'] .state {
  color: var(--color-caution);
  font-weight: 600;
}
@media (max-width: 30rem) {
  thead {
    display: none;
  }
  tr {
    display: grid;
    grid-template-columns: 1fr;
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--color-border);
  }
  th,
  td {
    border-bottom: 0;
    padding: 0 var(--space-1);
  }
}
</style>
