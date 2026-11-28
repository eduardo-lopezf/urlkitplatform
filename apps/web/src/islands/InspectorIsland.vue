<script setup lang="ts">
/**
 * Redirect Inspector island (T075). The only tool that calls the API (FR-006). It never runs on
 * its own: opening a shared link only fills the input; the visitor must press "Inspeccionar".
 */
import { computed, onMounted, ref } from 'vue';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import SendTo from '@urlkit/ui/components/SendTo.vue';
import UrlInput from '@urlkit/ui/components/UrlInput.vue';
import InspectResult from '../results/InspectResult.vue';
import SaveToHistory from '../components/SaveToHistory.vue';
import { inspect, type InspectOutcome } from '../lib/api.ts';
import { useText, type Lang } from '../lib/i18n.ts';
import { track } from '../lib/metrics.ts';
import { readFragment, sendTargets, shareLink, shareWarning } from '../lib/share.ts';

const props = defineProps<{ lang: Lang }>();
const { text, part } = useText(props.lang);

const url = ref('');
const loading = ref(false);
/** The input the shown result came from, which the history saves (007). */
const ran = ref<{ url: string } | null>(null);
const outcome = ref<InspectOutcome | null>(null);

onMounted(() => {
  const shared = readFragment<{ url: string }>('inspect');
  if (shared) url.value = shared.url;
});

async function run() {
  if (!url.value.trim() || loading.value) return;
  loading.value = true;
  outcome.value = null;
  ran.value = { url: url.value.trim() };
  outcome.value = await inspect(ran.value.url);
  loading.value = false;
}

const chain = computed(() => (outcome.value?.kind === 'ok' ? outcome.value.chain : null));
const finalUrl = computed(() => chain.value?.final ?? null);
const minutes = computed(() =>
  outcome.value?.kind === 'quota'
    ? Math.max(1, Math.ceil(outcome.value.retryAfterSeconds / 60))
    : 0,
);
const remaining = computed(() =>
  outcome.value?.kind === 'ok' ? outcome.value.rate.remaining : null,
);
const link = computed(() =>
  url.value.trim() ? shareLink(props.lang, 'inspect', { url: url.value.trim() }) : '',
);
const targets = computed(() =>
  finalUrl.value ? sendTargets(props.lang, 'inspect', finalUrl.value) : [],
);
</script>

<template>
  <div class="uk-stack">
    <form class="uk-stack" @submit.prevent="run">
      <UrlInput
        id="inspect-input"
        v-model="url"
        :label="text('ui.input.url')"
        :paste-label="text('ui.input.paste')"
        :clear-label="text('ui.input.clear')"
        catch-paste
        :hint="text('ui.inspect.hint')"
        autofocus
      />
      <div class="uk-row">
        <button
          type="submit"
          class="uk-button"
          data-variant="primary"
          :disabled="loading || !url.trim()"
        >
          {{ text('ui.inspect.button') }}
        </button>
        <span v-if="loading" role="status" class="uk-muted">{{ text('ui.inspect.loading') }}</span>
      </div>
    </form>

    <div v-if="outcome?.kind === 'quota'" class="notice" role="alert">
      <p>{{ text('ui.inspect.quota', { minutes }) }}</p>
      <p class="uk-muted">{{ text('ui.inspect.quotaShared') }}</p>
    </div>
    <ErrorMessage
      v-else-if="outcome?.kind === 'invalid'"
      :message="text(outcome.error.message)"
      :part="part(outcome.error.part)"
      :part-label="text('ui.error.part')"
    />
    <ErrorMessage v-else-if="outcome?.kind === 'network'" :message="text('ui.inspect.network')" />

    <template v-if="chain">
      <InspectResult :result="chain" :lang="lang" @track="(outcome) => track('inspect', outcome)" />
      <SaveToHistory v-if="ran" tool="inspect" :input="ran" :result="chain" :lang="lang" />

      <p v-if="remaining !== null" class="uk-muted">
        {{ text('ui.inspect.remaining', { remaining }) }}
      </p>
      <SendTo
        v-if="finalUrl"
        :label="text('ui.sendTo')"
        :targets="targets"
        @send="track('inspect', 'sent-to')"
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
