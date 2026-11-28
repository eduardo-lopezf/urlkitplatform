<script setup lang="ts">
/**
 * Explain URL island (T091): the real site first, then every part in plain language and the
 * notices. Signals are information, never a "safe/unsafe" verdict (FR-054).
 */
import { computed, onMounted, ref, watch } from 'vue';
import { explain } from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import SendTo from '@urlkit/ui/components/SendTo.vue';
import UrlInput from '@urlkit/ui/components/UrlInput.vue';
import ExplainResult from '../results/ExplainResult.vue';
import SaveToHistory from '../components/SaveToHistory.vue';
import { useText, type Lang } from '../lib/i18n.ts';
import { runTracker, track } from '../lib/metrics.ts';
import { readFragment, sendTargets, shareLink, shareWarning } from '../lib/share.ts';

const props = defineProps<{ lang: Lang }>();
const { text, part } = useText(props.lang);

const url = ref('');
onMounted(() => {
  const shared = readFragment<{ url: string }>('explain');
  if (shared) url.value = shared.url;
});

const result = computed(() => (url.value.trim() ? explain({ url: url.value, catalog }) : null));
const ok = computed(() => (result.value?.ok ? result.value.value : null));
const error = computed(() => (result.value && !result.value.ok ? result.value.error : null));

const tracker = runTracker('explain');
watch(result, (r) => r && tracker(url.value, r.ok));

const link = computed(() => (ok.value ? shareLink(props.lang, 'explain', { url: url.value }) : ''));
const targets = computed(() =>
  ok.value ? sendTargets(props.lang, 'explain', ok.value.url.href) : [],
);
</script>

<template>
  <div class="uk-stack">
    <UrlInput
      id="explain-input"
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

    <template v-if="ok">
      <ExplainResult :result="ok" :lang="lang" />
      <SaveToHistory tool="explain" :input="{ url }" :result="ok" :lang="lang" />

      <SendTo :label="text('ui.sendTo')" :targets="targets" @send="track('explain', 'sent-to')" />
      <div class="uk-row">
        <CopyButton
          :value="link"
          :label="text('ui.copyLink')"
          :copied-label="text('ui.copyLink.copied')"
          :description="shareWarning(lang)"
          @copied="track('explain', 'copied')"
        />
        <span class="uk-muted">{{ shareWarning(lang) }}</span>
      </div>
    </template>
  </div>
</template>
