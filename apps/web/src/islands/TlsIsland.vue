<script setup lang="ts">
/**
 * TLS island (002/T061). Calls POST /v1/tls only when the visitor presses "Analizar". An invalid
 * certificate is shown in full, with its problems: it is the result, not an error.
 */
import { computed, onMounted, ref } from 'vue';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import SendTo from '@urlkit/ui/components/SendTo.vue';
import UrlInput from '@urlkit/ui/components/UrlInput.vue';
import TlsResult from '../results/TlsResult.vue';
import SaveToHistory from '../components/SaveToHistory.vue';
import { callTool, type ServerTools, type ToolOutcome } from '../lib/api.ts';
import { useText, type Lang } from '../lib/i18n.ts';
import { track } from '../lib/metrics.ts';
import { readFragment, sendTargets, shareLink, shareWarning } from '../lib/share.ts';

type Analysis = ServerTools['tls']['response'];

const props = defineProps<{ lang: Lang }>();
const { text, part } = useText(props.lang);

const target = ref('');
const loading = ref(false);
/** The input the shown result came from, which the history saves (007). */
const ran = ref<{ target: string } | null>(null);
const outcome = ref<ToolOutcome<Analysis> | null>(null);

onMounted(() => {
  const shared = readFragment<{ target: string }>('tls');
  if (shared) target.value = shared.target;
});

async function run() {
  if (!target.value.trim() || loading.value) return;
  loading.value = true;
  outcome.value = null;
  ran.value = { target: target.value.trim() };
  outcome.value = await callTool('tls', ran.value);
  loading.value = false;
  track('tls', outcome.value.kind === 'ok' ? 'success' : 'error');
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
const hostName = computed(() => {
  const h = result.value?.host;
  return h ? ('ip' in h ? h.ip : h.ascii) : '';
});
/** The https URL the other tools receive through "Enviar a". */
const siteUrl = computed(() => {
  const r = result.value;
  if (!r || !hostName.value) return '';
  return `https://${hostName.value}${r.port === 443 ? '' : `:${r.port}`}/`;
});
const targets = computed(() =>
  siteUrl.value ? sendTargets(props.lang, 'tls', siteUrl.value) : [],
);
const link = computed(() =>
  target.value.trim() ? shareLink(props.lang, 'tls', { target: target.value.trim() }) : '',
);
</script>

<template>
  <div class="uk-stack">
    <form class="uk-stack" @submit.prevent="run">
      <UrlInput
        id="tls-input"
        v-model="target"
        :label="text('ui.tls.input')"
        :paste-label="text('ui.input.paste')"
        :clear-label="text('ui.input.clear')"
        catch-paste
        :hint="text('ui.tls.hint')"
        autofocus
      />
      <div class="uk-row">
        <button
          type="submit"
          class="uk-button"
          data-variant="primary"
          :disabled="loading || !target.trim()"
        >
          {{ text('ui.tls.button') }}
        </button>
        <span v-if="loading" role="status" class="uk-muted">{{ text('ui.tls.loading') }}</span>
      </div>
    </form>

    <div v-if="outcome?.kind === 'quota'" class="notice" role="alert">
      <p>{{ text('ui.tls.quota', { minutes }) }}</p>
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
      <TlsResult :result="result" :lang="lang" @track="(outcome) => track('tls', outcome)" />
      <SaveToHistory v-if="ran" tool="tls" :input="ran" :result="result" :lang="lang" />

      <p v-if="remaining !== null" class="uk-muted">
        {{ text('ui.tls.remaining', { remaining }) }}
      </p>
      <SendTo
        v-if="targets.length && !result.blocked"
        :label="text('ui.sendTo')"
        :targets="targets"
        @send="track('tls', 'sent-to')"
      />
    </template>

    <div v-if="target.trim()" class="uk-row">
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
