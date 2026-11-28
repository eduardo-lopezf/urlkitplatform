<script setup lang="ts">
/**
 * Security Analysis island (002/T087). Calls POST /v1/security only when the visitor presses
 * "Analizar". It lists findings under severity headings, each linked to the tool that explains
 * it, and always shows what was not checked. It never shows a score or a verdict (FR-064).
 */
import { computed, nextTick, onMounted, ref } from 'vue';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import UrlInput from '@urlkit/ui/components/UrlInput.vue';
import SecurityResult from '../results/SecurityResult.vue';
import SaveToHistory from '../components/SaveToHistory.vue';
import { callTool, type ServerTools, type ToolOutcome } from '../lib/api.ts';
import { useText, type Lang } from '../lib/i18n.ts';
import { track } from '../lib/metrics.ts';
import { readFragment, shareLink, shareWarning } from '../lib/share.ts';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';

type Review = ServerTools['security']['response'];

const props = defineProps<{ lang: Lang }>();
const { text, part } = useText(props.lang);

const url = ref('');
const loading = ref(false);
/** The input the shown result came from, which the history saves (007). */
const ran = ref<{ url: string } | null>(null);
const outcome = ref<ToolOutcome<Review> | null>(null);

onMounted(() => {
  const shared = readFragment<{ url: string }>('security');
  if (shared) url.value = shared.url;
});

async function run() {
  if (!url.value.trim() || loading.value) return;
  loading.value = true;
  outcome.value = null;
  ran.value = { url: url.value.trim() };
  outcome.value = await callTool('security', ran.value);
  loading.value = false;
  track('security', outcome.value.kind === 'ok' ? 'success' : 'error');
  if (outcome.value.kind === 'ok') {
    // The most serious group must be on screen with the summary above it: on a phone they started
    // below the fold, and people who do not scroll took the summary for the main problem
    // (simulated pre-test, 2026-11-17). "nearest" does not move a page where it is already visible.
    await nextTick();
    document
      .querySelector('#security-findings + .group, #security-findings ~ p')
      ?.scrollIntoView({ block: 'nearest' });
  }
}

const result = computed(() => (outcome.value?.kind === 'ok' ? outcome.value.value : null));
const minutes = computed(() =>
  outcome.value?.kind === 'quota'
    ? Math.max(1, Math.ceil(outcome.value.retryAfterSeconds / 60))
    : 0,
);
const remaining = computed(() =>
  outcome.value?.kind === 'ok' ? outcome.value.rate.remaining : null,
);
const link = computed(() =>
  url.value.trim() ? shareLink(props.lang, 'security', { url: url.value.trim() }) : '',
);
</script>

<template>
  <div class="uk-stack">
    <form class="uk-stack" @submit.prevent="run">
      <UrlInput
        id="security-input"
        v-model="url"
        :label="text('ui.input.url')"
        :paste-label="text('ui.input.paste')"
        :clear-label="text('ui.input.clear')"
        catch-paste
        :hint="text('ui.security.hint')"
        autofocus
      />
      <div class="uk-row">
        <button
          type="submit"
          class="uk-button"
          data-variant="primary"
          :disabled="loading || !url.trim()"
        >
          {{ text('ui.security.button') }}
        </button>
        <span v-if="loading" role="status" class="uk-muted">{{ text('ui.security.loading') }}</span>
      </div>
    </form>

    <div v-if="outcome?.kind === 'quota'" class="notice" role="alert">
      <p>{{ text('ui.security.quota', { minutes }) }}</p>
      <p class="uk-muted">{{ text('ui.inspect.quotaShared') }}</p>
    </div>
    <ErrorMessage
      v-else-if="outcome?.kind === 'invalid'"
      :message="text(outcome.error.message)"
      :part="part(outcome.error.part)"
      :part-label="text('ui.error.part')"
    />
    <ErrorMessage
      v-else-if="outcome?.kind === 'network' || outcome?.kind === 'unavailable'"
      :message="text('ui.inspect.network')"
    />

    <template v-if="result">
      <SecurityResult
        :result="result"
        :lang="lang"
        @track="(outcome) => track('security', outcome)"
      />
      <SaveToHistory v-if="ran" tool="security" :input="ran" :result="result" :lang="lang" />

      <p v-if="remaining !== null" class="uk-muted">
        {{ text('ui.security.remaining', { remaining }) }}
      </p>
    </template>

    <div v-if="url.trim()" class="uk-row">
      <CopyButton
        :value="link"
        :label="text('ui.copyLink')"
        :copied-label="text('ui.copyLink.copied')"
        :description="shareWarning(lang)"
      />
      <span class="uk-muted">{{ shareWarning(lang) }}</span>
    </div>
  </div>
</template>

<style scoped>
.notice {
  padding: var(--space-3) var(--space-4);
  border-left: 4px solid var(--color-caution);
  border-radius: var(--radius);
  background: var(--color-caution-soft);
}
.notice p {
  margin: 0;
}
.notice p + p {
  margin-top: var(--space-2);
}
</style>
