<script setup lang="ts">
/**
 * The result of Smart Cleaner (007/T013, research R3): shown by its island and by a history entry,
 * with the same markup. `interactive` adds the controls that change the input (keep a parameter,
 * apply the max preview); a saved entry is shown without them.
 */
import type { CleanResult, RemovedItem } from '@urlkit/core';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import ResultBox from '@urlkit/ui/components/ResultBox.vue';
import { useText, type Lang } from '../lib/i18n.ts';
import { toolHref } from '../lib/share.ts';

const props = withDefaults(
  defineProps<{ result: CleanResult; lang: Lang; keep?: string[]; interactive?: boolean }>(),
  { keep: () => [], interactive: false },
);
const emit = defineEmits<{
  track: [outcome: 'copied'];
  'toggle-keep': [name: string, checked: boolean];
  'apply-max': [];
}>();
const { text } = useText(props.lang);

const kindLabel = (item: RemovedItem) => text(`ui.clean.kind.${item.kind}`);
const keepable = (item: RemovedItem) => props.interactive && item.kind === 'param';
</script>

<template>
  <ResultBox id="clean-output" :label="text('ui.clean.result')" :value="result.output">
    <CopyButton
      :value="result.output"
      :label="text('ui.copy')"
      :copied-label="text('ui.copied')"
      variant="primary"
      @copied="emit('track', 'copied')"
    />
    <a
      class="uk-button"
      :href="toolHref(lang, 'inspect', { url: result.output })"
      :title="text('ui.clean.expandHint')"
      >{{ text('ui.clean.expand') }}</a
    >
  </ResultBox>

  <p v-if="result.notice" class="state notice" role="status">{{ text(result.notice) }}</p>
  <p v-else-if="!result.changed" class="state" role="status">
    {{ text('ui.clean.alreadyClean') }}
  </p>
  <p v-if="result.unwrapped.length" class="uk-muted">{{ text('ui.clean.unwrapped') }}</p>
  <p v-if="keep.length" class="uk-muted">
    {{ text('ui.clean.kept', { names: keep.join(', ') }) }}
  </p>

  <section
    v-if="result.removed.length || (interactive && keep.length)"
    aria-labelledby="clean-removed"
  >
    <h2 id="clean-removed" class="uk-label">{{ text('ui.clean.removed') }}</h2>
    <ul class="removed">
      <li
        v-for="(item, i) in result.removed"
        :key="`${item.ruleId}-${item.name}-${i}`"
        class="uk-card"
      >
        <div class="head">
          <span class="tag">{{ kindLabel(item) }}</span>
          <code
            >{{ item.name
            }}<template v-if="item.value !== undefined && item.kind === 'param'"
              >={{ item.value }}</template
            ></code
          >
          <span v-if="item.location === 'fragment'" class="tag">{{
            text('ui.clean.location.fragment')
          }}</span>
          <span v-if="item.platform" class="uk-muted">· {{ item.platform }}</span>
        </div>
        <p>{{ text(item.reason) }}</p>
        <label v-if="keepable(item)" class="keep">
          <input
            type="checkbox"
            :checked="false"
            @change="emit('toggle-keep', item.name, ($event.target as HTMLInputElement).checked)"
          />
          {{ text('ui.clean.keep', { name: item.name }) }}
        </label>
      </li>
      <template v-if="interactive">
        <li v-for="name in keep" :key="`kept-${name}`" class="uk-card">
          <label class="keep">
            <input
              type="checkbox"
              checked
              @change="emit('toggle-keep', name, ($event.target as HTMLInputElement).checked)"
            />
            {{ text('ui.clean.keep', { name }) }}
          </label>
        </li>
      </template>
    </ul>
  </section>

  <section v-if="result.maxPreview" class="uk-card preview" aria-labelledby="clean-preview">
    <h2 id="clean-preview" class="uk-label">{{ text('ui.clean.preview') }}</h2>
    <output class="mono">{{ result.maxPreview.output }}</output>
    <ul class="uk-muted">
      <li v-for="(item, i) in result.maxPreview.extra" :key="`x-${i}`">
        {{ kindLabel(item) }} <code>{{ item.name }}</code
        ><template v-if="item.location === 'fragment'">
          ({{ text('ui.clean.location.fragment') }})</template
        >
        — {{ text(item.reason) }}
      </li>
    </ul>
    <button v-if="interactive" type="button" class="uk-button" @click="emit('apply-max')">
      {{ text('ui.clean.previewApply') }}
    </button>
  </section>
</template>

<style scoped>
.removed {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.removed p {
  margin: var(--space-1) 0;
}
.head {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: baseline;
}
.tag {
  padding: 0 var(--space-2);
  border-radius: var(--radius-sm);
  background: var(--color-accent-soft);
  font-size: var(--text-xs);
  font-weight: 600;
}
.keep {
  display: inline-flex;
  gap: var(--space-2);
  align-items: center;
  font-size: var(--text-sm);
}
.state {
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius);
  background: var(--color-success-soft);
  color: var(--color-text);
}
.state.notice {
  background: var(--color-accent-soft);
}
.preview output {
  display: block;
  margin-bottom: var(--space-2);
  word-break: break-all;
}
</style>
