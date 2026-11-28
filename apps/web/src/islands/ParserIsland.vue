<script setup lang="ts">
/**
 * URL Parser island (T061): every component, an editable query table and the rebuilt URL.
 * Every edit goes through the core, which validates and re-encodes it (FR-021).
 */
import { computed, onMounted, ref, watch } from 'vue';
import { parseUrl, type ParsedUrl, type Result, type ToolError } from '@urlkit/core';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import SendTo from '@urlkit/ui/components/SendTo.vue';
import UrlInput from '@urlkit/ui/components/UrlInput.vue';
import ParseResult from '../results/ParseResult.vue';
import SaveToHistory from '../components/SaveToHistory.vue';
import { useText, type Lang } from '../lib/i18n.ts';
import { runTracker, track } from '../lib/metrics.ts';
import { readFragment, sendTargets, shareLink, shareWarning } from '../lib/share.ts';

const props = defineProps<{ lang: Lang }>();
const { text, part } = useText(props.lang);

const url = ref('');
const editError = ref<ToolError | null>(null);

onMounted(() => {
  const shared = readFragment<{ url: string }>('parse');
  if (shared) url.value = shared.url;
});

const result = computed(() => (url.value.trim() ? parseUrl(url.value) : null));
const parsed = computed<ParsedUrl | null>(() => (result.value?.ok ? result.value.value : null));
const error = computed(() => (result.value && !result.value.ok ? result.value.error : null));

const tracker = runTracker('parse');
watch(result, (r) => r && tracker(url.value, r.ok));
watch(url, () => (editError.value = null));

function apply(edit: (current: ParsedUrl) => Result<ParsedUrl>) {
  if (!parsed.value) return;
  const next = edit(parsed.value);
  if (next.ok) {
    editError.value = null;
    url.value = next.value.href;
  } else {
    editError.value = next.error;
  }
}

const link = computed(() =>
  parsed.value ? shareLink(props.lang, 'parse', { url: parsed.value.href }) : '',
);
const targets = computed(() =>
  parsed.value ? sendTargets(props.lang, 'parse', parsed.value.href) : [],
);
</script>

<template>
  <div class="uk-stack">
    <UrlInput
      id="parse-input"
      v-model="url"
      :label="text('ui.input.url')"
      :paste-label="text('ui.input.paste')"
      :clear-label="text('ui.input.clear')"
      catch-paste
      :hint="text('ui.local')"
      autofocus
    />
    <ErrorMessage
      v-if="error"
      :message="text(error.message)"
      :part="part(error.part)"
      :part-label="text('ui.error.part')"
    />

    <template v-if="parsed">
      <ParseResult
        :result="parsed"
        :lang="lang"
        :edit-error="editError"
        interactive
        @track="(outcome) => track('parse', outcome)"
        @apply="apply"
      />
      <SaveToHistory tool="parse" :input="{ url }" :result="parsed" :lang="lang" />

      <SendTo :label="text('ui.sendTo')" :targets="targets" @send="track('parse', 'sent-to')" />
      <div class="uk-row">
        <CopyButton
          :value="link"
          :label="text('ui.copyLink')"
          :copied-label="text('ui.copyLink.copied')"
          :description="shareWarning(lang)"
        />
        <span class="uk-muted">{{ shareWarning(lang) }}</span>
      </div>
    </template>
  </div>
</template>
