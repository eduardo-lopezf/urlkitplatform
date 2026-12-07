<script setup lang="ts">
/**
 * Smart Cleaner island (T053). Runs the core in the browser: the URL never leaves the device
 * (FR-006). The catalog is injected from packages/rules; the mode is remembered in localStorage.
 */
import { computed, onMounted, ref, watch } from 'vue';
import { clean, type CleanInput } from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import SendTo from '@urlkit/ui/components/SendTo.vue';
import ToggleSwitch from '@urlkit/ui/components/ToggleSwitch.vue';
import UrlInput from '@urlkit/ui/components/UrlInput.vue';
import CleanResult from '../results/CleanResult.vue';
import SaveToHistory from '../components/SaveToHistory.vue';
import { useText, type Lang } from '../lib/i18n.ts';
import { runTracker, track } from '../lib/metrics.ts';
import { readFragment, sendTargets, shareLink, shareWarning } from '../lib/share.ts';
import { readPref, writePref } from '../lib/storage.ts';

const props = defineProps<{ lang: Lang }>();
const { text, part } = useText(props.lang);
const MODE_KEY = 'urlkit.clean.mode';

const url = ref('');
const max = ref(false);
const keep = ref<string[]>([]);

/** True while the page fills itself in: that is not the visitor choosing. */
let restoring = false;

onMounted(() => {
  restoring = true;
  max.value = readPref(MODE_KEY) === 'max';
  const shared = readFragment<Required<CleanInput>>('clean');
  if (shared) {
    url.value = shared.url;
    max.value = shared.mode === 'max';
    keep.value = shared.keep;
  }
  restoring = false;
});

// Synchronous, so they see `restoring`: a shared link keeps its list and does not change the
// visitor's remembered mode.
watch(max, (value) => restoring || writePref(MODE_KEY, value ? 'max' : 'safe'), {
  flush: 'sync',
});
watch(url, () => restoring || (keep.value = []), { flush: 'sync' });

const mode = computed(() => (max.value ? 'max' : 'safe'));
const result = computed(() =>
  url.value.trim() ? clean({ url: url.value, mode: mode.value, keep: keep.value, catalog }) : null,
);
const ok = computed(() => (result.value?.ok ? result.value.value : null));
const error = computed(() => (result.value && !result.value.ok ? result.value.error : null));

const tracker = runTracker('clean');
watch(result, (r) => r && tracker(url.value, r.ok));

function toggleKeep(name: string, checked: boolean) {
  keep.value = checked ? [...keep.value, name] : keep.value.filter((k) => k !== name);
}
const link = computed(() =>
  ok.value
    ? shareLink(props.lang, 'clean', { url: url.value, mode: mode.value, keep: keep.value })
    : '',
);
const targets = computed(() => (ok.value ? sendTargets(props.lang, 'clean', ok.value.output) : []));
</script>

<template>
  <div class="uk-stack">
    <UrlInput
      id="clean-input"
      v-model="url"
      :label="text('ui.input.url')"
      :paste-label="text('ui.input.paste')"
      :clear-label="text('ui.input.clear')"
      catch-paste
      :hint="text('ui.local')"
      autofocus
    />

    <ToggleSwitch
      id="clean-max"
      v-model="max"
      :label="text('ui.clean.mode.max')"
      :description="text('ui.clean.mode.maxDescription')"
    />

    <ErrorMessage
      v-if="error"
      :message="text(error.message)"
      :part="part(error.part)"
      :part-label="text('ui.error.part')"
    />

    <template v-if="ok">
      <CleanResult
        :result="ok"
        :lang="lang"
        :keep="keep"
        interactive
        @track="(outcome) => track('clean', outcome)"
        @toggle-keep="toggleKeep"
        @apply-max="max = true"
      />
      <SaveToHistory tool="clean" :input="{ url, mode, keep }" :result="ok" :lang="lang" />

      <SendTo :label="text('ui.sendTo')" :targets="targets" @send="track('clean', 'sent-to')" />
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
