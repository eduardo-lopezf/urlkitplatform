<script setup lang="ts">
/** URL Diff island (T082): two inputs, options and differences by component and param. */
import { computed, onMounted, ref, watch } from 'vue';
import { DEFAULT_DIFF_OPTIONS, diff, type DiffInput, type DiffOptions } from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import ToggleSwitch from '@urlkit/ui/components/ToggleSwitch.vue';
import UrlInput from '@urlkit/ui/components/UrlInput.vue';
import DiffResult from '../results/DiffResult.vue';
import SaveToHistory from '../components/SaveToHistory.vue';
import { useText, type Lang } from '../lib/i18n.ts';
import { runTracker, track } from '../lib/metrics.ts';
import { readFragment, shareLink, shareWarning } from '../lib/share.ts';

const props = defineProps<{ lang: Lang }>();
const { text, part } = useText(props.lang);

const a = ref('');
const b = ref('');
const options = ref<DiffOptions>({ ...DEFAULT_DIFF_OPTIONS });

onMounted(() => {
  const shared = readFragment<DiffInput>('diff');
  if (!shared) return;
  a.value = shared.a;
  b.value = shared.b;
  options.value = { ...DEFAULT_DIFF_OPTIONS, ...shared.options };
});

const result = computed(() =>
  a.value.trim() && b.value.trim()
    ? diff({ a: a.value, b: b.value, options: options.value, catalog })
    : null,
);
const ok = computed(() => (result.value?.ok ? result.value.value : null));
const error = computed(() => (result.value && !result.value.ok ? result.value.error : null));

const tracker = runTracker('diff');
watch(result, (r) => r && tracker(`${a.value}\n${b.value}`, r.ok));

const link = computed(() =>
  ok.value ? shareLink(props.lang, 'diff', { a: a.value, b: b.value, options: options.value }) : '',
);
</script>

<template>
  <div class="uk-stack">
    <UrlInput
      id="diff-a"
      v-model="a"
      :paste-label="text('ui.input.paste')"
      :clear-label="text('ui.input.clear')"
      :label="text('ui.diff.a')"
      autofocus
    />
    <UrlInput
      id="diff-b"
      v-model="b"
      :paste-label="text('ui.input.paste')"
      :clear-label="text('ui.input.clear')"
      :label="text('ui.diff.b')"
      :hint="text('ui.local')"
    />

    <fieldset class="uk-card uk-stack">
      <legend class="uk-label">{{ text('ui.diff.options') }}</legend>
      <ToggleSwitch
        id="diff-order"
        v-model="options.ignoreParamOrder"
        :label="text('ui.diff.ignoreParamOrder')"
      />
      <ToggleSwitch
        id="diff-tracking"
        v-model="options.ignoreTracking"
        :label="text('ui.diff.ignoreTracking')"
      />
      <ToggleSwitch
        id="diff-normalize"
        v-model="options.normalize"
        :label="text('ui.diff.normalize')"
        :description="text('ui.diff.normalizeDescription')"
      />
    </fieldset>

    <ErrorMessage
      v-if="error"
      :message="text(error.message)"
      :part="part(error.part)"
      :part-label="text('ui.error.part')"
    />

    <template v-if="ok">
      <DiffResult :result="ok" :lang="lang" />
      <SaveToHistory tool="diff" :input="{ a, b, options }" :result="ok" :lang="lang" />

      <div class="uk-row">
        <CopyButton
          :value="link"
          :label="text('ui.copyLink')"
          :copied-label="text('ui.copyLink.copied')"
          :description="shareWarning(lang)"
          @copied="track('diff', 'copied')"
        />
        <span class="uk-muted">{{ shareWarning(lang) }}</span>
      </div>
    </template>
  </div>
</template>

<style scoped>
fieldset {
  margin: 0;
}
</style>
