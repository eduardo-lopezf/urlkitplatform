<script setup lang="ts">
/**
 * The result of URL Diff (007/T013, research R3): the differences by component and parameter,
 * shown by its island and by a history entry with the same markup.
 */
import type { Difference, UrlComparison } from '@urlkit/core';
import { useText, type Lang } from '../lib/i18n.ts';

const props = defineProps<{ result: UrlComparison; lang: Lang }>();
const { text } = useText(props.lang);

const subject = (d: Difference) =>
  d.param
    ? d.param
    : d.component === 'query'
      ? text('ui.diff.order')
      : text(`ui.diff.component.${d.component}`);
const label = (d: Difference) =>
  d.param ? text('ui.diff.component.query') : text(`ui.diff.component.${d.component}`);
const show = (value: string | undefined) =>
  value === undefined || value === '' ? text('ui.diff.empty') : value;
</script>

<template>
  <p v-if="result.equivalent" class="state" role="status">{{ text('ui.diff.equivalent') }}</p>
  <section v-else aria-labelledby="diff-list">
    <h2 id="diff-list" class="uk-label" role="status">
      {{ text('ui.diff.different', { count: result.differences.length }) }}
    </h2>
    <ul class="diffs">
      <li v-for="(d, i) in result.differences" :key="i" class="uk-card" :data-change="d.change">
        <div class="uk-row">
          <span class="tag">{{ text(`ui.diff.change.${d.change}`) }}</span>
          <span class="uk-muted">{{ label(d) }}</span>
          <code>{{ subject(d) }}</code>
        </div>
        <div class="sides">
          <del v-if="d.change !== 'added'" class="mono">{{ show(d.before) }}</del>
          <ins v-if="d.change !== 'removed'" class="mono">{{ show(d.after) }}</ins>
        </div>
      </li>
    </ul>
  </section>

  <details v-if="result.cosmetic.length">
    <summary>{{ text('ui.diff.cosmetic', { count: result.cosmetic.length }) }}</summary>
    <ul>
      <li v-for="(d, i) in result.cosmetic" :key="i">
        {{ label(d) }} <code>{{ subject(d) }}</code
        >: <span class="mono">{{ show(d.before) }}</span> →
        <span class="mono">{{ show(d.after) }}</span>
      </li>
    </ul>
  </details>
</template>

<style scoped>
.diffs {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.tag {
  padding: 0 var(--space-2);
  border-radius: var(--radius-sm);
  background: var(--color-accent-soft);
  font-size: var(--text-xs);
  font-weight: 600;
}
.sides {
  display: grid;
  gap: var(--space-1);
  margin-top: var(--space-2);
}
del,
ins {
  display: block;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-sm);
  text-decoration: none;
  word-break: break-all;
}
del {
  background: var(--color-danger-soft);
}
del::before {
  content: '− ';
}
ins {
  background: var(--color-success-soft);
}
ins::before {
  content: '+ ';
}
.state {
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius);
  background: var(--color-success-soft);
}
</style>
