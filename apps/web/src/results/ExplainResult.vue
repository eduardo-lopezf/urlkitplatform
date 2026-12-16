<script setup lang="ts">
/**
 * The result of Explain URL (007/T013, research R3): the real site first, then every part in plain
 * language and the notices, shown by its island and by a history entry with the same markup.
 * Signals are information, never a "safe/unsafe" verdict (FR-054).
 */
import { computed } from 'vue';
import { hostToUnicode, type Explanation } from '@urlkit/core';
import { useText, type Lang } from '../lib/i18n.ts';

const props = defineProps<{ result: Explanation; lang: Lang }>();
const { text } = useText(props.lang);

/**
 * A homograph or mixed-script host is shown by its ASCII form first: its Unicode form reads as
 * the site it imitates (T103 rehearsal, SC-007). Other hosts keep their Unicode form.
 */
const deceptive = computed(() =>
  props.result.signals.some((s) => s.id === 'homograph' || s.id === 'mixed-scripts'),
);

/**
 * 015 FR-011: a pass-through link whose destination cannot be read has no known real site. Its
 * notice says so; the host of the wrapper is never shown as the real site.
 */
const unreadable = computed(() => props.result.signals.some((s) => s.id === 'wrapper-unreadable'));

/** Host split so the registrable domain can be highlighted. */
const host = computed(() => {
  const registrable = props.result.url.registrableDomain;
  const full = deceptive.value ? props.result.url.host.ascii : props.result.url.host.unicode;
  const domain = registrable ? (deceptive.value ? registrable : hostToUnicode(registrable)) : null;
  if (!domain || !full.endsWith(domain)) return { before: '', domain: full };
  return { before: full.slice(0, full.length - domain.length), domain };
});

/**
 * The value shown for a part. With a deceptive host, the host, its registrable domain and its
 * subdomain are shown in ASCII, as on the card: next to "El sitio real", the Unicode form read as
 * the site it imitates (simulated pre-test, 2026-11-17).
 */
function partValue(p: { component: string; value: string }): string {
  const u = props.result.url;
  if (!deceptive.value) return p.value;
  const registrable = u.registrableDomain;
  if (p.component === 'host') return u.host.ascii;
  if (p.component === 'registrable-domain') return registrable ?? p.value;
  if (p.component === 'subdomain' && registrable && u.host.ascii.endsWith(`.${registrable}`))
    return u.host.ascii.slice(0, -(registrable.length + 1));
  return p.value;
}
</script>

<template>
  <section
    v-if="host && result.url.host.kind !== 'none' && !unreadable"
    class="uk-card site"
    aria-labelledby="explain-site"
  >
    <h2 id="explain-site" class="uk-label">{{ text('ui.explain.realSite') }}</h2>
    <p class="mono host">
      <span class="uk-muted">{{ host.before }}</span
      ><mark>{{ host.domain }}</mark>
    </p>
    <p v-if="deceptive" class="uk-muted mono">
      {{ text('ui.explain.looksLike', { host: result.url.host.unicode }) }}
    </p>
    <p v-else-if="result.url.host.ascii !== result.url.host.unicode" class="uk-muted mono">
      {{ result.url.host.ascii }}
    </p>
  </section>

  <section aria-labelledby="explain-signals" class="uk-stack">
    <h2 id="explain-signals" class="uk-label">{{ text('ui.explain.signals') }}</h2>
    <p class="uk-muted">{{ text('ui.explain.disclaimer') }}</p>
    <ul v-if="result.signals.length" class="signals">
      <li v-for="s in result.signals" :key="s.id" :data-severity="s.severity">
        <strong>{{ text(`ui.explain.severity.${s.severity}`) }}</strong>
        <span>{{ text(s.message) }}</span>
      </li>
    </ul>
    <p v-else role="status">{{ text('ui.explain.noSignals') }}</p>
  </section>

  <section aria-labelledby="explain-parts">
    <h2 id="explain-parts" class="uk-label">{{ text('ui.explain.parts') }}</h2>
    <dl class="parts">
      <template v-for="(p, i) in result.parts" :key="i">
        <dt>
          {{ text(`ui.explain.component.${p.component}` as never) }}
          <code>{{ partValue(p) }}</code>
        </dt>
        <dd>{{ text(p.message) }}</dd>
      </template>
    </dl>
  </section>
</template>

<style scoped>
.host {
  margin: 0;
  font-size: var(--text-lg);
  word-break: break-all;
}
mark {
  padding: 0 var(--space-1);
  border-radius: var(--radius-sm);
  background: var(--color-mark);
  color: var(--color-text);
  font-weight: 700;
}
.site p + p {
  margin: var(--space-1) 0 0;
}
.signals {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.signals li {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-3) var(--space-4);
  border-left: 4px solid var(--color-accent);
  border-radius: var(--radius);
  background: var(--color-accent-soft);
}
.signals li[data-severity='caution'] {
  border-left-color: var(--color-caution);
  background: var(--color-caution-soft);
}
.parts {
  margin: 0;
}
.parts dt {
  margin-top: var(--space-3);
  font-weight: 600;
  font-size: var(--text-sm);
}
.parts dt code {
  font-weight: 400;
  word-break: break-all;
}
.parts dd {
  margin: var(--space-1) 0 0;
}
</style>
