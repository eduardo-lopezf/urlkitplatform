<script setup lang="ts">
/**
 * The result of DNS (007/T013, research R3): outcome, DNSSEC and the records by type, shown by its
 * island and by a history entry with the same markup. Record data is shown as escaped text; long
 * TXT records wrap instead of widening the page. `interactive` offers looking up the alternative
 * name.
 */
import { RECORD_TYPES, type DnsScope } from '@urlkit/core';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import type { ServerTools } from '../lib/api.ts';
import { useText, type Lang } from '../lib/i18n.ts';

type Lookup = ServerTools['dns']['response'];
type Record_ = Lookup['records']['A']['records'][number];

const props = withDefaults(
  defineProps<{ result: Lookup; lang: Lang; interactive?: boolean; busy?: boolean }>(),
  { interactive: false, busy: false },
);
const emit = defineEmits<{ track: [outcome: 'copied']; alternative: [kind: DnsScope] }>();
const { text } = useText(props.lang);

/** One line per record, as `dig` would print its data. */
function show(record: Record_): string {
  const d = record.data;
  if (typeof d === 'string') return d;
  if ('priority' in d) return `${d.priority} ${d.exchange}`;
  if ('tag' in d) return `${d.flags} ${d.tag} "${d.value}"`;
  if ('mname' in d)
    return `${d.mname} ${d.rname} ${d.serial} ${d.refresh} ${d.retry} ${d.expire} ${d.minimum}`;
  return JSON.stringify(d);
}
const copyText = (records: Record_[]) =>
  records.map((r) => `${r.name} ${r.ttl} ${show(r)}`).join('\n');
</script>

<template>
  <section class="uk-card summary" :data-outcome="result.outcome" aria-labelledby="dns-name">
    <h2 id="dns-name" class="uk-label mono">
      {{ result.name.unicode
      }}<span v-if="result.name.unicode !== result.name.ascii" class="uk-muted">
        ({{ result.name.ascii }})</span
      >
    </h2>
    <p role="status">{{ text(`ui.dns.outcome.${result.outcome}`) }}</p>
    <p>{{ text(`ui.dns.dnssec.${result.dnssec}`) }}</p>
    <p class="uk-muted">
      {{ text('ui.dns.resolver', { resolver: text(`ui.dns.resolver.${result.resolver}`) }) }}
    </p>
    <button
      v-if="interactive && result.alternative"
      type="button"
      class="uk-button"
      :disabled="busy"
      @click="emit('alternative', result.alternative.kind)"
    >
      {{ text('ui.dns.also', { name: result.alternative.unicode }) }}
    </button>
  </section>

  <section v-if="result.warnings.length" aria-labelledby="dns-warnings">
    <h2 id="dns-warnings" class="uk-label">{{ text('ui.dns.warnings') }}</h2>
    <ul class="warnings">
      <li v-for="warning in result.warnings" :key="warning.code">{{ text(warning) }}</li>
    </ul>
  </section>

  <section v-if="result.outcome === 'exists'" aria-labelledby="dns-records" class="uk-stack">
    <h2 id="dns-records" class="uk-label">{{ text('ui.dns.records') }}</h2>
    <div
      v-for="type in RECORD_TYPES"
      :key="type"
      class="type"
      :data-state="result.records[type].state"
    >
      <div class="uk-row between">
        <h3 class="mono">{{ type }}</h3>
        <CopyButton
          v-if="result.records[type].records.length"
          :value="copyText(result.records[type].records)"
          :label="text('ui.dns.copyType', { type })"
          :copied-label="text('ui.dns.copied')"
          @copied="emit('track', 'copied')"
        />
      </div>
      <ul v-if="result.records[type].records.length" class="records">
        <li v-for="(record, i) in result.records[type].records" :key="i">
          <span class="mono data">{{ show(record) }}</span>
          <span class="uk-muted">{{ text('ui.dns.ttl', { ttl: record.ttl }) }}</span>
        </li>
      </ul>
      <p v-else class="uk-muted">
        {{ text(result.records[type].state === 'failed' ? 'ui.dns.failed' : 'ui.dns.empty') }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.summary p {
  margin: 0 0 var(--space-2);
}
.summary[data-outcome='nxdomain'],
.summary[data-outcome='failed'] {
  border-left: 4px solid var(--color-danger);
}
.summary[data-outcome='exists'] {
  border-left: 4px solid var(--color-accent);
}
.between {
  justify-content: space-between;
}
.type {
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--color-border);
}
.type h3 {
  margin: 0;
  font-size: var(--text-base);
}
.type p {
  margin: var(--space-1) 0 0;
}
.records {
  display: grid;
  gap: var(--space-1);
  margin: var(--space-1) 0 0;
  padding: 0;
  list-style: none;
}
.records li {
  display: grid;
  min-width: 0;
}
.data {
  overflow-wrap: anywhere;
  word-break: break-all;
}
.warnings {
  margin: 0;
  padding-left: var(--space-5);
  color: var(--color-caution);
}
</style>
