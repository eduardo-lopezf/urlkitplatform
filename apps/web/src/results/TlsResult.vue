<script setup lang="ts">
/**
 * The result of TLS (007/T013, research R3): trust, connection, chain and transparency, shown by its
 * island and by a history entry with the same markup. An invalid certificate is shown in full,
 * with its problems: it is the result, not an error.
 */
import { computed } from 'vue';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import type { ServerTools } from '../lib/api.ts';
import { useText, type Lang } from '../lib/i18n.ts';

type Analysis = ServerTools['tls']['response'];
type Cert = Analysis['chain'][number];

const props = defineProps<{ result: Analysis; lang: Lang }>();
const emit = defineEmits<{ track: [outcome: 'copied'] }>();
const { text } = useText(props.lang);

const hostName = computed(() => {
  const h = props.result.host;
  return h ? ('ip' in h ? h.ip : h.ascii) : '';
});

const role = (cert: Cert, index: number, total: number) =>
  index === 0
    ? 'leaf'
    : index === total - 1 && cert.subject === cert.issuer
      ? 'root'
      : 'intermediate';
const day = (iso: string) => iso.slice(0, 10);
</script>

<template>
  <ErrorMessage v-if="result.blocked" :message="text(result.blocked)" />
  <ErrorMessage v-else-if="result.error" :message="text(result.error)" />

  <section
    v-if="result.trust"
    class="uk-card summary"
    :data-trust="result.trust"
    aria-labelledby="tls-summary"
  >
    <h2 id="tls-summary" class="uk-label">{{ hostName }}:{{ result.port }}</h2>
    <p role="status">{{ text(`ui.tls.${result.trust}`) }}</p>
    <h3 class="uk-label">{{ text('ui.tls.problems') }}</h3>
    <ul v-if="result.problems.length" class="problems">
      <li v-for="problem in result.problems" :key="problem.code">{{ text(problem) }}</li>
    </ul>
    <p v-else class="uk-muted">{{ text('ui.tls.noProblems') }}</p>
  </section>

  <section v-if="result.trust" aria-labelledby="tls-connection">
    <h2 id="tls-connection" class="uk-label">{{ text('ui.tls.connection') }}</h2>
    <dl class="facts">
      <dt>{{ text('ui.tls.protocol') }}</dt>
      <dd class="mono">{{ result.protocol ?? '—' }}</dd>
      <dt>{{ text('ui.tls.cipher') }}</dt>
      <dd class="mono">{{ result.cipher ?? '—' }}</dd>
      <dt>{{ text('ui.tls.alpn') }}</dt>
      <dd class="mono">{{ result.alpn ?? '—' }}</dd>
      <dt>{{ text('ui.tls.sni') }}</dt>
      <dd :class="{ mono: result.sniSent }">
        {{ result.sniSent ? hostName : text('ui.tls.sniNo') }}
      </dd>
    </dl>
  </section>

  <section v-if="result.chain.length" aria-labelledby="tls-chain" class="uk-stack">
    <h2 id="tls-chain" class="uk-label">{{ text('ui.tls.chain') }}</h2>
    <ol class="chain">
      <li v-for="(cert, i) in result.chain" :key="cert.fingerprint256" class="uk-card">
        <p class="uk-muted">{{ text(`ui.tls.role.${role(cert, i, result.chain.length)}`) }}</p>
        <h3 class="mono subject">{{ cert.subject }}</h3>
        <dl class="facts">
          <dt>{{ text('ui.tls.issuer') }}</dt>
          <dd class="mono">{{ cert.issuer }}</dd>
          <template v-if="cert.subjectAltNames.length">
            <dt>{{ text('ui.tls.names') }}</dt>
            <dd class="mono">{{ cert.subjectAltNames.join(', ') }}</dd>
          </template>
          <dt>{{ text('ui.tls.validity') }}</dt>
          <dd>
            {{ text('ui.tls.validRange', { from: day(cert.validFrom), to: day(cert.validTo) }) }}
            <span class="days" :data-expired="cert.daysRemaining < 0">{{
              text('ui.tls.days', { days: cert.daysRemaining })
            }}</span>
          </dd>
          <dt>{{ text('ui.tls.signature') }}</dt>
          <dd class="mono">{{ cert.signatureAlgorithm }}</dd>
          <dt>{{ text('ui.tls.serial') }}</dt>
          <dd class="mono">{{ cert.serialNumber }}</dd>
          <dt>{{ text('ui.tls.fingerprint') }}</dt>
          <dd class="mono fingerprint">
            {{ cert.fingerprint256 }}
            <CopyButton
              :value="cert.fingerprint256"
              :label="text('ui.tls.copyFingerprint')"
              :copied-label="text('ui.tls.copied')"
              @copied="emit('track', 'copied')"
            />
          </dd>
        </dl>
      </li>
    </ol>
  </section>

  <section v-if="result.trust" aria-labelledby="tls-ct">
    <h2 id="tls-ct" class="uk-label">{{ text('ui.tls.transparency') }}</h2>
    <p>
      {{
        text(`ui.tls.transparency.${result.transparency.status}`, {
          count: result.transparency.count,
        })
      }}
    </p>
    <p class="uk-muted">{{ text('ui.tls.transparencyNote') }}</p>
  </section>
</template>

<style scoped>
.summary[data-trust='untrusted'] {
  border-left: 4px solid var(--color-danger);
}
.summary[data-trust='trusted'] {
  border-left: 4px solid var(--color-accent);
}
.summary p {
  margin: 0 0 var(--space-3);
}
.problems {
  margin: 0;
  padding-left: var(--space-5);
}
.facts {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: var(--space-1) var(--space-3);
  margin: 0;
}
.facts dt {
  font-size: var(--text-sm);
  font-weight: 600;
}
.facts dd {
  margin: 0;
  word-break: break-all;
}
.chain {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.chain p {
  margin: 0;
}
.subject {
  margin: var(--space-1) 0 var(--space-2);
  font-size: var(--text-base);
  word-break: break-all;
}
.days {
  display: block;
}
.days[data-expired='true'] {
  color: var(--color-danger);
  font-weight: 600;
}
.fingerprint {
  display: grid;
  gap: var(--space-1);
  justify-items: start;
}
@media (max-width: 30rem) {
  .facts {
    grid-template-columns: 1fr;
  }
}
</style>
