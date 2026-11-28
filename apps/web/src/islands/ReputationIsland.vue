<script setup lang="ts">
/**
 * URL Reputation island (010/T025). Calls POST /v1/reputation only when the visitor presses
 * «Comprobar». It shows what each list says about each hop and, next to it, the lists consulted
 * and that «not listed» does not mean «safe». Never a verdict (FR-004).
 */
import { computed, onMounted, ref } from 'vue';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import UrlInput from '@urlkit/ui/components/UrlInput.vue';
import ReputationResult from '../results/ReputationResult.vue';
import SaveToHistory from '../components/SaveToHistory.vue';
import { callTool, type ServerTools, type ToolOutcome } from '../lib/api.ts';
import { useText, type Lang } from '../lib/i18n.ts';
import { track } from '../lib/metrics.ts';
import { readFragment, sendTargets, shareLink, shareWarning } from '../lib/share.ts';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import SendTo from '@urlkit/ui/components/SendTo.vue';

type Check = ServerTools['reputation']['response'];

const props = defineProps<{ lang: Lang }>();
const { text, part } = useText(props.lang);

const url = ref('');
const loading = ref(false);
/** The input the shown result came from, which the history saves (007). */
const ran = ref<{ url: string } | null>(null);
const outcome = ref<ToolOutcome<Check> | null>(null);

onMounted(() => {
  const shared = readFragment<{ url: string }>('reputation');
  if (shared) url.value = shared.url;
});

async function run() {
  if (!url.value.trim() || loading.value) return;
  loading.value = true;
  outcome.value = null;
  ran.value = { url: url.value.trim() };
  outcome.value = await callTool('reputation', ran.value);
  loading.value = false;
  track('reputation', outcome.value.kind === 'ok' ? 'success' : 'error');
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
/** «Enviar a» the input: what the person checked is what the other tools should look at (FR-042). */
const targets = computed(() =>
  result.value ? sendTargets(props.lang, 'reputation', result.value.input) : [],
);
const link = computed(() =>
  url.value.trim() ? shareLink(props.lang, 'reputation', { url: url.value.trim() }) : '',
);
</script>

<template>
  <div class="uk-stack">
    <form class="uk-stack" @submit.prevent="run">
      <UrlInput
        id="reputation-input"
        v-model="url"
        :label="text('ui.input.url')"
        :paste-label="text('ui.input.paste')"
        :clear-label="text('ui.input.clear')"
        catch-paste
        :hint="text('ui.reputation.hint')"
        autofocus
      />
      <div class="uk-row">
        <button
          type="submit"
          class="uk-button"
          data-variant="primary"
          :disabled="loading || !url.trim()"
        >
          {{ text('ui.reputation.button') }}
        </button>
        <span v-if="loading" role="status" class="uk-muted">{{
          text('ui.reputation.loading')
        }}</span>
      </div>
    </form>

    <div v-if="outcome?.kind === 'quota'" class="notice" role="alert">
      <p>{{ text('ui.reputation.quota', { minutes }) }}</p>
      <p class="uk-muted">{{ text('ui.inspect.quotaShared') }}</p>
    </div>
    <ErrorMessage
      v-else-if="outcome?.kind === 'invalid'"
      :message="text(outcome.error.message)"
      :part="part(outcome.error.part)"
      :part-label="text('ui.error.part')"
    />
    <ErrorMessage
      v-else-if="outcome?.kind === 'unavailable'"
      :message="
        outcome.error.message ? text(outcome.error.message) : text('ui.reputation.unavailable')
      "
    />
    <ErrorMessage v-else-if="outcome?.kind === 'network'" :message="text('ui.inspect.network')" />

    <template v-if="result">
      <ReputationResult :result="result" :lang="lang" />
      <SaveToHistory v-if="ran" tool="reputation" :input="ran" :result="result" :lang="lang" />

      <p v-if="remaining !== null" class="uk-muted">
        {{ text('ui.reputation.remaining', { remaining }) }}
      </p>
      <SendTo
        v-if="targets.length"
        :label="text('ui.sendTo')"
        :targets="targets"
        @send="track('reputation', 'sent-to')"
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
