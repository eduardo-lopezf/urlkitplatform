<script setup lang="ts">
/**
 * Metadata island (002/T047). Calls POST /v1/metadata only when the visitor presses "Analizar".
 * Image, icon and canonical URLs are shown as text through InertLink: no <img> and no <link> is
 * ever created for them, so the third party never learns the visitor's IP (FR-009).
 */
import { computed, onMounted, ref } from 'vue';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import SendTo from '@urlkit/ui/components/SendTo.vue';
import UrlInput from '@urlkit/ui/components/UrlInput.vue';
import MetadataResult from '../results/MetadataResult.vue';
import SaveToHistory from '../components/SaveToHistory.vue';
import { callTool, type ServerTools, type ToolOutcome } from '../lib/api.ts';
import { useText, type Lang } from '../lib/i18n.ts';
import { track } from '../lib/metrics.ts';
import { readFragment, sendTargets, shareLink, shareWarning } from '../lib/share.ts';

type Metadata = ServerTools['metadata']['response'];

const props = defineProps<{ lang: Lang }>();
const { text, part } = useText(props.lang);

const url = ref('');
const loading = ref(false);
/** The input the shown result came from, which the history saves (007). */
const ran = ref<{ url: string } | null>(null);
const outcome = ref<ToolOutcome<Metadata> | null>(null);

onMounted(() => {
  const shared = readFragment<{ url: string }>('metadata');
  if (shared) url.value = shared.url;
});

async function run() {
  if (!url.value.trim() || loading.value) return;
  loading.value = true;
  outcome.value = null;
  ran.value = { url: url.value.trim() };
  outcome.value = await callTool('metadata', ran.value);
  loading.value = false;
  track('metadata', outcome.value.kind === 'ok' ? 'success' : 'error');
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
  url.value.trim() ? shareLink(props.lang, 'metadata', { url: url.value.trim() }) : '',
);
const targets = computed(() =>
  result.value?.finalUrl ? sendTargets(props.lang, 'metadata', result.value.finalUrl) : [],
);
</script>

<template>
  <div class="uk-stack">
    <form class="uk-stack" @submit.prevent="run">
      <UrlInput
        id="metadata-input"
        v-model="url"
        :label="text('ui.input.url')"
        :paste-label="text('ui.input.paste')"
        :clear-label="text('ui.input.clear')"
        catch-paste
        :hint="text('ui.metadata.hint')"
        autofocus
      />
      <div class="uk-row">
        <button
          type="submit"
          class="uk-button"
          data-variant="primary"
          :disabled="loading || !url.trim()"
        >
          {{ text('ui.metadata.button') }}
        </button>
        <span v-if="loading" role="status" class="uk-muted">{{ text('ui.metadata.loading') }}</span>
      </div>
    </form>

    <div v-if="outcome?.kind === 'quota'" class="notice" role="alert">
      <p>{{ text('ui.metadata.quota', { minutes }) }}</p>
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
      <MetadataResult
        :result="result"
        :lang="lang"
        @track="(outcome) => track('metadata', outcome)"
      />
      <SaveToHistory v-if="ran" tool="metadata" :input="ran" :result="result" :lang="lang" />

      <p v-if="remaining !== null" class="uk-muted">
        {{ text('ui.metadata.remaining', { remaining }) }}
      </p>
      <SendTo
        v-if="targets.length"
        :label="text('ui.sendTo')"
        :targets="targets"
        @send="track('metadata', 'sent-to')"
      />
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
