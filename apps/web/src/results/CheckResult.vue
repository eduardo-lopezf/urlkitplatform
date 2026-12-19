<script setup lang="ts">
/**
 * The result of Smart Check (011/T023, T029, T042): the level as text, icon and colour (FR-071),
 * the real site against what the link pretends to be, the reasons in plain language, the short
 * list, the version without tracking and the tools that give the detail. Phase 2 (T039) adds where
 * the link goes (FR-022) and the lists consulted and not consulted (FR-025). The `follow` slot,
 * right under the level, is where the island puts the «Comprobar el enlace» button.
 *
 * Every URL is plain text, never `InertLink` or `<a>` (FR-050): the checked link may be malicious,
 * and nothing here opens it. The only links go to this site's own tools, with the link in the
 * fragment, which the browser never sends, and the removal page of a list that reports the link
 * (011 Edge Cases, as URL Reputation shows it), which is the list's own site, never the link.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { SmartCheck, ToolId } from '@urlkit/core';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import { LOCALE, useText, type Lang } from '../lib/i18n.ts';
import { track } from '../lib/metrics.ts';
import { toolHref, toolInput } from '../lib/share.ts';
import { PUBLISHED_TOOLS } from '../lib/tools.ts';

const props = defineProps<{ result: SmartCheck; lang: Lang }>();
const { text } = useText(props.lang);

/**
 * FR-027a and 013 FR-025: the chain stopped before the destination, and why, as the key of its
 * title. The address where it stopped is shown in both cases.
 */
const STOPPED: Record<
  string,
  'down' | 'challenge' | 'computed-redirect' | 'cookie-loop' | 'form-submit'
> = {
  'chain-unresolvable': 'down',
  'chain-network': 'down',
  'chain-timeout': 'down',
  'chain-challenge': 'challenge',
  'chain-computed-redirect': 'computed-redirect',
  // 016 FR-011: the site asks for cookies, so the destination was not seen.
  'chain-cookie-loop': 'cookie-loop',
  // 017 FR-021: the page submits a form on load, which is never submitted.
  'chain-form-submit': 'form-submit',
};
const stopped = computed(() =>
  props.result.destination !== null && props.result.destination.final === null
    ? (props.result.reasons.map((c) => STOPPED[c.id]).find(Boolean) ?? null)
    : null,
);
const down = computed(() => stopped.value !== null);
/** FR-044 and FR-027a: two titles that say more than the level, without changing it. */
const title = computed(() => {
  const r = props.result;
  if (stopped.value) return text(`ui.check.title.${stopped.value}`);
  const shortener = [...r.reasons, ...r.info].some(
    (c) => c.id === 'shortener' && c.where === 'link',
  );
  if (r.phase === 'local' && r.level === 'pending')
    return text(shortener ? 'ui.check.title.shortener' : 'ui.check.title.pending');
  return text(`check.level.${r.level}` as never);
});
/**
 * FR-045: when the chain arrived, «Comprobar seguridad» opens Security Analysis with the final
 * address; with no signals, Smart Cleaner on the final address when it carries tracking, and
 * Redirect Inspector on the received link when there were redirects. Each opens its page with the input filled in, and runs nothing (FR-042).
 */
const nextSteps = computed(() => {
  const r = props.result;
  const final = r.destination?.final;
  if (!final) return [];
  const steps: Array<{ tool: ToolId; label: string; href: string; primary: boolean }> = [
    {
      tool: 'security',
      label: text('ui.check.checkSecurity'),
      href: toolHref(props.lang, 'security', toolInput('security', final)),
      primary: true,
    },
  ];
  if (r.level === 'no-signals') {
    if (r.destination?.cleaned)
      steps.push({
        tool: 'clean',
        label: text('ui.tool.clean.name'),
        href: toolHref(props.lang, 'clean', toolInput('clean', final)),
        primary: false,
      });
    if ((r.destination?.hops ?? 0) > 0)
      steps.push({
        tool: 'inspect',
        label: text('ui.tool.inspect.name'),
        href: toolHref(props.lang, 'inspect', toolInput('inspect', r.input)),
        primary: false,
      });
  }
  return steps.filter((s) => PUBLISHED_TOOLS.includes(s.tool));
});
const recommendations = computed(() =>
  props.result.recommendations
    .filter((r) => PUBLISHED_TOOLS.includes(r.tool))
    .filter((r) => !nextSteps.value.some((s) => s.tool === r.tool))
    .map((r) => ({
      ...r,
      href: toolHref(props.lang, r.tool, toolInput(r.tool, props.result.input)),
    })),
);
/** FR-025: the lists consulted and the ones that were not, by name. */
const lists = computed(() => {
  const reputation = props.result.reputation;
  if (!reputation) return null;
  const name = (id: string) => reputation.sources.find((s) => s.sourceId === id)?.name ?? id;
  return {
    consulted: reputation.scope.consulted.map(name),
    notConsulted: reputation.scope.notConsulted.map((n) => name(n.sourceId)),
  };
});
/** US3 scenario 1: which list reports which hop, with its category and the date of its data. */
const listings = computed(() => {
  const reputation = props.result.reputation;
  if (!reputation) return [];
  const sources = new Map(reputation.sources.map((s) => [s.sourceId, s]));
  return reputation.hops.flatMap((hop, i) =>
    hop.sources.flatMap((h) => {
      if (h.state !== 'listed') return [];
      const source = sources.get(h.sourceId);
      return [
        {
          key: `${i}-${h.sourceId}`,
          url: hop.url,
          name: source?.name ?? h.sourceId,
          where:
            h.match === 'url'
              ? text('ui.reputation.match.url')
              : text('ui.reputation.match.domain', { domain: h.matchedDomain }),
          category: text('ui.reputation.category', {
            category: text(`reputation.category.${h.category}` as never),
          }),
          date: source?.dataAsOf
            ? text('ui.reputation.dataAsOf', {
                date: new Intl.DateTimeFormat(LOCALE[props.lang], { dateStyle: 'medium' }).format(
                  new Date(source.dataAsOf),
                ),
              })
            : '',
          stale: source?.stale === true,
          removal: source?.removal ?? null,
        },
      ];
    }),
  );
});
/** FR-015 (research R11): what is in the pasted link, and what is in the destination it carries. */
const split = (conditions: SmartCheck['reasons']) => ({
  link: conditions.filter((c) => c.where === 'link'),
  destination: conditions.filter((c) => c.where === 'destination'),
});
const reasons = computed(() => split(props.result.reasons));
const info = computed(() => split(props.result.info));
const STATE_MARK = { ok: '✓', warn: '!', problem: '✕', 'not-checked': '–' } as const;

/*
 * The level and the real site are painted first, and the rest one frame later (SC-001): what the
 * person looks for first appears without waiting for the list, the advice and the
 * recommendations, which double the work of the first paint. Two frames, so the first one is
 * painted before the rest is added.
 */
const detail = ref(false);
let frame = 0;
watch(
  () => props.result,
  () => {
    detail.value = false;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => (detail.value = true));
    });
  },
  { immediate: true },
);
onBeforeUnmount(() => cancelAnimationFrame(frame));
</script>

<template>
  <section class="level uk-card" :data-level="result.level" aria-live="polite">
    <svg
      class="level-icon"
      viewBox="0 0 24 24"
      width="32"
      height="32"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <template v-if="result.level === 'red'">
        <circle cx="12" cy="12" r="9" />
        <path d="M8.5 8.5l7 7M15.5 8.5l-7 7" />
      </template>
      <template v-else-if="result.level === 'yellow'">
        <path d="M12 3l9.5 17h-19z" />
        <path d="M12 10v4M12 17v.5" />
      </template>
      <template v-else-if="result.level === 'no-signals'">
        <circle cx="12" cy="12" r="9" />
        <path d="M8 12l3 3 5-6" />
      </template>
      <template v-else>
        <circle cx="12" cy="12" r="9" />
        <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14M12 17v.5" />
      </template>
    </svg>
    <div class="level-text">
      <h2 class="level-title">{{ title }}</h2>
      <p class="domain">
        <span class="uk-label">{{ text('ui.check.realDomain') }}</span>
        <strong v-if="result.realDomain" class="mono">{{ result.realDomain }}</strong>
        <span v-else>{{ text('ui.check.noDomain') }}</span>
      </p>
      <p v-if="result.wrapped && result.realDomain" class="via">
        {{ text('ui.check.viaWrapper', { platform: result.wrapped.platform }) }}
      </p>
      <p v-if="result.apparentDomain" class="domain">
        <span class="uk-label">{{ text('ui.check.apparentDomain') }}</span>
        <span class="mono">{{ result.apparentDomain }}</span>
      </p>
      <p v-if="result.destination" class="domain goes-to">
        <strong v-if="result.destination.finalDomain">
          {{ text('ui.check.goesTo', { domain: result.destination.finalDomain }) }}
        </strong>
        <strong v-else-if="down && result.destination.hops > 0 && result.destination.lastDomain">
          {{ text('ui.check.wentTo', { domain: result.destination.lastDomain }) }}
        </strong>
        <span v-else>{{ text('ui.check.goesToNone') }}</span>
      </p>
    </div>
  </section>

  <slot name="follow" />

  <template v-if="detail">
    <section v-if="result.reasons.length > 0" aria-labelledby="check-reasons">
      <h2 id="check-reasons" class="uk-label">{{ text('ui.check.reasons') }}</h2>
      <ul v-if="reasons.link.length > 0" class="list">
        <li v-for="r in reasons.link" :key="`${r.where}:${r.id}`" :data-effect="r.effect">
          {{ text(r.reason) }}
        </li>
      </ul>
      <section v-if="reasons.destination.length > 0" aria-labelledby="check-reasons-destination">
        <h3 id="check-reasons-destination" class="uk-label">
          {{ text('ui.check.inDestination') }}
        </h3>
        <ul class="list">
          <li v-for="r in reasons.destination" :key="`${r.where}:${r.id}`" :data-effect="r.effect">
            {{ text(r.reason) }}
          </li>
        </ul>
      </section>
    </section>

    <section v-if="result.wrapped" class="uk-card" aria-labelledby="check-wrapped">
      <h2 id="check-wrapped" class="uk-label">{{ text('ui.check.wrapped') }}</h2>
      <p class="note">{{ text('ui.check.wrappedVia', { platform: result.wrapped.platform }) }}</p>
      <span class="mono url" data-testid="check-wrapped">{{ result.wrapped.destination }}</span>
    </section>

    <section
      v-if="result.destination"
      class="uk-card"
      aria-labelledby="check-destination"
      data-testid="check-destination"
    >
      <h2 id="check-destination" class="uk-label">{{ text('ui.check.destination') }}</h2>
      <template v-if="result.destination.final">
        <p class="note">{{ text('ui.check.finalUrl') }}</p>
        <span class="mono url" data-testid="check-final">{{ result.destination.final }}</span>
      </template>
      <template v-else-if="result.destination.last !== result.input">
        <p class="note">{{ text('ui.check.lastUrl') }}</p>
        <span class="mono url" data-testid="check-last">{{ result.destination.last }}</span>
      </template>
      <p v-if="result.destination.hops > 0" class="note">
        {{
          text(result.destination.final ? 'ui.check.hops' : 'ui.check.hopsStopped', {
            count: result.destination.hops,
          })
        }}
      </p>
      <!-- 016 FR-003: context only, from two sites; absent in results saved before the 016. -->
      <p v-if="(result.destination.domains ?? 1) >= 2" class="note" data-testid="check-domains">
        {{ text('ui.check.domains', { count: result.destination.domains }) }}
      </p>
      <!-- 017 FR-021: the domain the form would send to, as plain text (011 FR-050). -->
      <p v-if="result.destination.formDomain" class="note" data-testid="check-form-domain">
        {{ text('ui.check.formDomain', { domain: result.destination.formDomain }) }}
      </p>
      <p class="note" data-testid="check-lists">
        <template v-if="lists && lists.consulted.length > 0">
          {{ text('ui.check.lists', { lists: lists.consulted.join(', ') }) }}
        </template>
        <template v-else>{{ text('ui.check.listsNone') }}</template>
        <template v-if="lists && lists.notConsulted.length > 0">
          {{ ' ' + text('ui.check.listsNotConsulted', { lists: lists.notConsulted.join(', ') }) }}
        </template>
      </p>
      <ul v-if="listings.length > 0" class="listings" data-testid="check-listings">
        <li v-for="l in listings" :key="l.key">
          <strong>{{ l.name }}:</strong>
          {{ l.where }} · {{ l.category }}<template v-if="l.date"> · {{ l.date }}</template>
          <span v-if="l.stale"> ({{ text('ui.reputation.stale') }})</span>
          <span class="mono url">{{ l.url }}</span>
          <a v-if="l.removal" :href="l.removal" rel="noopener noreferrer" target="_blank">{{
            text('ui.reputation.removal')
          }}</a>
        </li>
      </ul>
    </section>

    <section v-if="nextSteps.length > 0" aria-labelledby="check-next">
      <h2 id="check-next" class="uk-label">{{ text('ui.check.next') }}</h2>
      <div class="uk-row">
        <a
          v-for="s in nextSteps"
          :key="s.tool"
          :href="s.href"
          class="uk-button"
          :data-variant="s.primary ? 'primary' : undefined"
          @click="track('check', 'sent-to')"
          >{{ s.label }}</a
        >
      </div>
    </section>

    <section aria-labelledby="check-items">
      <h2 id="check-items" class="uk-label">{{ text('ui.check.items') }}</h2>
      <ul class="items">
        <li v-for="item in result.items" :key="item.id" :data-state="item.state">
          <span class="mark" aria-hidden="true">{{ STATE_MARK[item.state] }}</span>
          <span class="uk-visually-hidden"
            >{{ text(`ui.check.state.${item.state}` as never) }}:</span
          >
          {{ text(item.message) }}
        </li>
      </ul>
    </section>

    <section v-if="result.tracking" class="uk-card" aria-labelledby="check-cleaned">
      <h2 id="check-cleaned" class="uk-label">{{ text('ui.check.cleaned') }}</h2>
      <span class="mono url" data-testid="check-cleaned">{{ result.tracking.cleaned }}</span>
      <div class="uk-row">
        <CopyButton
          :value="result.tracking.cleaned"
          :label="text('ui.copy')"
          :copied-label="text('ui.copyLink.copied')"
          @copied="track('check', 'copied')"
        />
      </div>
    </section>

    <section v-if="result.info.length > 0" aria-labelledby="check-info">
      <h2 id="check-info" class="uk-label">{{ text('ui.check.info') }}</h2>
      <ul v-if="info.link.length > 0" class="list">
        <li v-for="r in info.link" :key="`${r.where}:${r.id}`">{{ text(r.reason) }}</li>
      </ul>
      <section v-if="info.destination.length > 0" aria-labelledby="check-info-destination">
        <h3 id="check-info-destination" class="uk-label">{{ text('ui.check.inDestination') }}</h3>
        <ul class="list">
          <li v-for="r in info.destination" :key="`${r.where}:${r.id}`">{{ text(r.reason) }}</li>
        </ul>
      </section>
    </section>

    <section v-if="result.advice.length > 0" aria-labelledby="check-advice">
      <h2 id="check-advice" class="uk-label">{{ text('ui.check.advice') }}</h2>
      <ul class="list">
        <li v-for="a in result.advice" :key="a.code">{{ text(a) }}</li>
      </ul>
    </section>

    <p v-if="result.disclaimer" class="disclaimer">{{ text(result.disclaimer) }}</p>

    <section v-if="recommendations.length > 0" aria-labelledby="check-recommendations">
      <h2 id="check-recommendations" class="uk-label">{{ text('ui.check.recommendations') }}</h2>
      <ul class="recommendations">
        <li v-for="r in recommendations" :key="r.tool">
          <a :href="r.href" @click="track('check', 'sent-to')">
            <strong>{{ text(`ui.tool.${r.tool}.name`) }}</strong>
          </a>
          <span>{{ text(r.reason) }}</span>
        </li>
      </ul>
    </section>
  </template>
</template>

<style scoped>
.level {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
  border-left: 6px solid var(--level-color);
  background: var(--level-soft);
  --level-color: var(--color-border);
  --level-soft: var(--color-surface);
}
.level[data-level='red'] {
  --level-color: var(--color-danger);
  --level-soft: var(--color-danger-soft);
}
.level[data-level='yellow'] {
  --level-color: var(--color-caution);
  --level-soft: var(--color-caution-soft);
}
.level[data-level='no-signals'] {
  --level-color: var(--color-success);
  --level-soft: var(--color-success-soft);
}
.level-icon {
  flex: none;
  color: var(--level-color);
}
.level[data-level='pending'] .level-icon,
.level[data-level='incomplete'] .level-icon {
  color: var(--color-muted);
}
.level-text {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
}
.level-title {
  margin: 0;
  font-size: var(--text-xl, 1.25rem);
}
.domain {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: baseline;
  margin: 0;
  word-break: break-all;
}
.via {
  margin: 0;
  color: var(--color-muted);
}
.url {
  display: block;
  word-break: break-all;
}
.note {
  margin: 0;
}
.list,
.recommendations {
  margin: 0;
  padding-left: var(--space-5);
}
.list li[data-effect='red'] {
  font-weight: 600;
}
.listings {
  margin: var(--space-2) 0 0;
  padding-left: 1.25rem;
}
.listings li {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin-bottom: var(--space-2);
}
.items {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}
.items li {
  display: flex;
  gap: var(--space-2);
}
.mark {
  flex: none;
  width: 1.25rem;
  font-weight: 700;
  text-align: center;
}
.items li[data-state='problem'] .mark {
  color: var(--color-danger);
}
.items li[data-state='warn'] .mark {
  color: var(--color-caution);
}
.items li[data-state='ok'] .mark {
  color: var(--color-success);
}
.items li[data-state='not-checked'] {
  color: var(--color-muted);
}
.recommendations li {
  display: grid;
  gap: 0;
}
.disclaimer {
  margin: 0;
  font-weight: 600;
}
</style>
