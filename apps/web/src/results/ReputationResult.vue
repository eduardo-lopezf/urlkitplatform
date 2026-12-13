<script setup lang="ts">
/**
 * The result of URL Reputation (010/T025, T030; research R11): for each hop, what each list says,
 * with the final destination highlighted, and the lists consulted right next to it with the
 * reminder that «not listed» is not «safe» (FR-004). Shown by its island and by a history entry.
 * Every URL is plain text, never a link, not even an http(s) one (FR-051): a listed URL is
 * presumably malicious, and InertLink would make it clickable.
 */
import { computed } from 'vue';
import type { ServerTools } from '../lib/api.ts';
import { LOCALE, useText, type Lang } from '../lib/i18n.ts';

type Check = ServerTools['reputation']['response'];
type HopSource = Check['hops'][number]['sources'][number];

const props = defineProps<{ result: Check; lang: Lang }>();
const { text } = useText(props.lang);

const sourceById = computed(() => new Map(props.result.sources.map((s) => [s.sourceId, s])));
const nameOf = (id: string) => sourceById.value.get(id)?.name ?? id;
const date = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat(LOCALE[props.lang], {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(iso))
    : '';
const isFinal = (i: number) => i === props.result.hops.length - 1;

function detail(s: HopSource): string | null {
  if (s.state !== 'listed') return null;
  const where =
    s.match === 'url'
      ? text('ui.reputation.match.url')
      : text('ui.reputation.match.domain', { domain: s.matchedDomain });
  return `${where} · ${text('ui.reputation.category', { category: text(`reputation.category.${s.category}`) })}`;
}
</script>

<template>
  <p v-if="result.finalUrl" class="final">
    <span class="uk-label">{{ text('ui.reputation.final') }}</span>
    <span class="mono url">{{ result.finalUrl }}</span>
  </p>

  <p v-if="result.summary" class="summary">{{ text(result.summary) }}</p>
  <ul v-if="result.findings.length > 0" class="findings">
    <li
      v-for="(finding, i) in result.findings"
      :key="`${finding.code}-${i}`"
      :data-severity="finding.severity"
    >
      {{ text(finding) }}
    </li>
  </ul>

  <section class="uk-card scope" aria-labelledby="reputation-sources">
    <h2 id="reputation-sources" class="uk-label">{{ text('ui.reputation.sources') }}</h2>
    <ul>
      <li v-for="s in result.sources" :key="s.sourceId">
        <strong>{{ s.name }}</strong>
        <span class="uk-muted"> · {{ text('ui.reputation.license', { license: s.license }) }}</span>
        <span v-if="s.state === 'loaded'" class="uk-muted">
          · {{ text('ui.reputation.dataAsOf', { date: date(s.dataAsOf) }) }}
          <span v-if="s.stale" class="stale">({{ text('ui.reputation.stale') }})</span>
        </span>
        <span v-else class="uk-muted"> · {{ text('ui.reputation.state.not-consulted') }}</span>
      </li>
    </ul>
    <p class="uk-muted">{{ text('ui.reputation.scopeNote') }}</p>
  </section>

  <section aria-labelledby="reputation-hops" class="uk-stack">
    <h2 id="reputation-hops" class="uk-label">{{ text('ui.reputation.hops') }}</h2>
    <p v-if="result.chain.state === 'incomplete'" class="uk-muted">
      {{ text('ui.reputation.chainStopped') }}
      <span v-if="result.chain.reason">{{ text(result.chain.reason) }}</span>
    </p>
    <div v-for="(hop, i) in result.hops" :key="i" class="hop" :data-final="isFinal(i)">
      <h3>
        {{ isFinal(i) ? text('ui.reputation.finalHop') : text('ui.reputation.hop', { n: i + 1 }) }}
      </h3>
      <span class="mono url">{{ hop.url }}</span>
      <ul>
        <li v-for="s in hop.sources" :key="s.sourceId" :data-state="s.state">
          <strong>{{ nameOf(s.sourceId) }}:</strong>
          {{ text(`ui.reputation.state.${s.state}`) }}
          <span v-if="detail(s)" class="uk-muted"> · {{ detail(s) }}</span>
          <span v-if="s.state === 'not-applicable'" class="uk-muted"> · {{ text(s.reason) }}</span>
          <a
            v-if="s.state === 'listed' && sourceById.get(s.sourceId)?.removal"
            class="removal"
            :href="sourceById.get(s.sourceId)?.removal ?? undefined"
            rel="noopener noreferrer"
            target="_blank"
            >{{ text('ui.reputation.removal') }}</a
          >
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.final,
.summary {
  margin: 0;
}
.url {
  display: block;
  word-break: break-all;
}
.findings {
  margin: 0;
  padding-left: var(--space-5);
}
.findings li[data-severity='high'] {
  font-weight: 600;
}
.scope ul,
.hop ul {
  margin: 0;
  padding-left: var(--space-5);
}
.scope p {
  margin: var(--space-2) 0 0;
}
.hop {
  padding-left: var(--space-3);
  border-left: 4px solid var(--color-border);
}
.hop[data-final='true'] {
  border-left-color: var(--color-accent, var(--color-border));
}
.hop h3 {
  margin: 0 0 var(--space-1);
  font-size: var(--text-base);
}
li[data-state='listed'] {
  color: var(--color-danger);
}
.removal {
  display: block;
  font-size: var(--text-sm);
}
.stale {
  color: var(--color-caution);
}
</style>
