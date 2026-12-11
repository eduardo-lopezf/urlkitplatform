<script setup lang="ts">
/**
 * Home (T054, 011/T025): Smart Check at the top, then the two tool grids (FR-062). Smart Check
 * replaces the old suggestion card: it says first what it sees in the link, and then which tool
 * gives the detail, with the link already filled in. Two URLs still lead to URL Diff.
 */
import ToolIcon from '@urlkit/ui/components/ToolIcon.vue';
import CheckIsland from './CheckIsland.vue';
import { useText, type Lang } from '../lib/i18n.ts';
import { toolHref } from '../lib/share.ts';
import { ANALYSIS_TOOLS, MVP_TOOLS } from '../lib/tools.ts';

const props = defineProps<{ lang: Lang }>();
const { text } = useText(props.lang);
</script>

<template>
  <div class="uk-stack">
    <CheckIsland :lang="lang" input-id="home-input" />

    <section aria-labelledby="home-tools">
      <h2 id="home-tools" class="uk-label">{{ text('ui.home.tools') }}</h2>
      <ul class="tools">
        <li v-for="id in MVP_TOOLS" :key="id">
          <a :href="toolHref(props.lang, id)">
            <ToolIcon :tool="id" />
            <strong>{{ text(`ui.tool.${id}.name`) }}</strong>
            <span class="tip" role="tooltip">{{ text(`ui.tool.${id}.summary`) }}</span>
          </a>
        </li>
      </ul>
    </section>

    <section v-if="ANALYSIS_TOOLS.length > 0" aria-labelledby="home-analysis">
      <h2 id="home-analysis" class="uk-label">{{ text('ui.home.analysis') }}</h2>
      <ul class="tools">
        <li v-for="id in ANALYSIS_TOOLS" :key="id">
          <!-- Network tools never receive the input from home: they need an explicit action. -->
          <a :href="toolHref(props.lang, id)">
            <ToolIcon :tool="id" />
            <strong>{{ text(`ui.tool.${id}.name`) }}</strong>
            <span class="tip" role="tooltip">{{ text(`ui.tool.${id}.summary`) }}</span>
          </a>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.tools {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.tools a {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  color: var(--color-text);
  text-decoration: none;
}
.tools a :deep(.uk-icon) {
  margin-bottom: var(--space-1);
}
.tools a {
  position: relative;
}
/* The summary stays in the DOM (screen readers read it) and shows as a tooltip on hover/focus. */
.tip {
  position: absolute;
  left: var(--space-4);
  bottom: calc(100% + var(--space-1));
  z-index: 1;
  max-width: 18rem;
  padding: var(--space-1) var(--space-2);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  color: var(--color-text);
  font-size: 0.875em;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: opacity 120ms;
}
.tools a:hover .tip,
.tools a:focus-visible .tip {
  opacity: 1;
  visibility: visible;
}
.tools a:hover {
  background: var(--color-surface);
}
</style>
