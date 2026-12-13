<script setup lang="ts">
/**
 * The result of Security Analysis (007/T013, research R3): findings under severity headings, each
 * linked to the tool that explains it, and always what was not checked, shown by its island and by
 * a history entry with the same markup. Never a score or a verdict (FR-064).
 */
import { computed } from 'vue';
import type { ToolId } from '@urlkit/core';
import InertLink from '@urlkit/ui/components/InertLink.vue';
import type { ServerTools } from '../lib/api.ts';
import { LOCALE, useText, type Lang } from '../lib/i18n.ts';
import { toolHref, toolInput } from '../lib/share.ts';
import { PUBLISHED_TOOLS } from '../lib/tools.ts';

type Review = ServerTools['security']['response'];
type Severity = Review['findings'][number]['severity'];

const SEVERITIES: Severity[] = ['high', 'medium', 'low', 'info'];
const PARTS = ['explain', 'redirects', 'headers', 'tls', 'dns', 'reputation'] as const;

const props = defineProps<{ result: Review; lang: Lang }>();
const emit = defineEmits<{ track: [outcome: 'sent-to'] }>();
const { text } = useText(props.lang);

const groups = computed(() =>
  SEVERITIES.map((severity) => ({
    severity,
    findings: props.result.findings.filter((f) => f.severity === severity),
  })).filter((g) => g.findings.length > 0),
);

/** "la reputación del sitio y el contenido de la página": what was not checked, in one line (T088a). */
const notCheckedList = computed(() =>
  new Intl.ListFormat(LOCALE[props.lang], { type: 'conjunction' }).format(
    props.result.scope.notChecked.map((item) => text(`ui.security.notCheckedShort.${item}`)),
  ),
);

/** Link to the tool that explains a finding: the input, or the destination for TLS and DNS. */
function detail(tool: ToolId): string | null {
  const r = props.result;
  if (!PUBLISHED_TOOLS.includes(tool)) return null;
  const subject = tool === 'tls' || tool === 'dns' ? (r.finalUrl ?? r.input) : r.input;
  return toolHref(props.lang, tool, toolInput(tool, subject));
}
</script>

<template>
  <p v-if="result.finalUrl" class="final">
    <span class="uk-label">{{ text('ui.security.final') }}</span>
    <span class="mono url"><InertLink :href="result.finalUrl" :text="result.finalUrl" /></span>
  </p>

  <p class="not-checked-summary">
    {{ text('ui.security.notCheckedSummary', { items: notCheckedList }) }}
    <a href="#security-not-checked">{{ text('ui.security.notCheckedDetails') }}</a>
  </p>

  <section aria-labelledby="security-findings" class="uk-stack">
    <h2 id="security-findings" class="uk-label">{{ text('ui.security.findings') }}</h2>
    <p v-if="groups.length === 0">{{ text('ui.security.none') }}</p>
    <div
      v-for="group in groups"
      :key="group.severity"
      class="group"
      :data-severity="group.severity"
    >
      <h3>{{ text(`ui.security.severity.${group.severity}`) }}</h3>
      <ul>
        <li v-for="(finding, i) in group.findings" :key="`${finding.code}-${i}`">
          <span>{{ text(finding) }}</span>
          <a
            v-if="detail(finding.tool)"
            class="detail"
            :href="detail(finding.tool) ?? undefined"
            @click="emit('track', 'sent-to')"
            >{{ text('ui.security.detail', { tool: text(`ui.tool.${finding.tool}.name`) }) }}</a
          >
        </li>
      </ul>
    </div>
  </section>

  <section class="uk-card not-checked" aria-labelledby="security-not-checked">
    <h2 id="security-not-checked" class="uk-label">{{ text('ui.security.notChecked') }}</h2>
    <ul>
      <li v-for="item in result.scope.notChecked" :key="item">
        {{ text(`security.not-checked.${item}`) }}
      </li>
    </ul>
    <p class="uk-muted">{{ text('ui.security.notCheckedNote') }}</p>
  </section>

  <section aria-labelledby="security-parts">
    <h2 id="security-parts" class="uk-label">{{ text('ui.security.parts') }}</h2>
    <dl class="parts">
      <template v-for="name in PARTS" :key="name">
        <dt>{{ text(`ui.security.part.${name}`) }}</dt>
        <!-- Stopped by the certificate problem the review found: say so as its consequence,
             not as an incomplete check (pre-test of 2026-11-17, 002/T088c). -->
        <dd
          v-if="result.parts[name].reason?.code === 'inspect.tls'"
          :data-state="result.parts[name].state"
        >
          {{ text('ui.security.state.stoppedByCertificate') }}
        </dd>
        <dd v-else :data-state="result.parts[name].state">
          {{ text(`ui.security.state.${result.parts[name].state}`) }}
          <span v-if="result.parts[name].reason" class="uk-muted reason">{{
            text(result.parts[name].reason!)
          }}</span>
        </dd>
      </template>
    </dl>
  </section>
</template>

<style scoped>
.final {
  margin: 0;
}
.url {
  display: block;
  word-break: break-all;
}
.group {
  padding-left: var(--space-3);
  border-left: 4px solid var(--color-border);
  /* Room below it when run() scrolls it into view, so it is not cut at the screen's edge. */
  scroll-margin-bottom: var(--space-4);
}
.group[data-severity='high'] {
  border-left-color: var(--color-danger);
}
.group[data-severity='medium'] {
  border-left-color: var(--color-caution);
}
.group h3 {
  margin: 0 0 var(--space-1);
  font-size: var(--text-base);
}
.group ul,
.not-checked ul {
  margin: 0;
  padding-left: var(--space-5);
}
.group li + li {
  margin-top: var(--space-2);
}
.detail {
  display: block;
  font-size: var(--text-sm);
}
.not-checked-summary {
  margin: 0;
}
.not-checked p {
  margin: var(--space-2) 0 0;
}
.parts {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: var(--space-1) var(--space-3);
  margin: 0;
}
.parts dt {
  font-size: var(--text-sm);
  font-weight: 600;
}
.parts dd {
  margin: 0;
}
.reason {
  display: block;
}
@media (max-width: 30rem) {
  .parts {
    grid-template-columns: 1fr;
  }
}
</style>
