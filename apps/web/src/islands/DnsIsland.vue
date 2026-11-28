<script setup lang="ts">
/**
 * DNS island (002/T073). Calls POST /v1/dns only when the visitor presses "Consultar". Record
 * data is shown as escaped text; long TXT records wrap instead of widening the page.
 */
import { computed, onMounted, ref } from 'vue';
import type { DnsScope } from '@urlkit/core';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import SendTo from '@urlkit/ui/components/SendTo.vue';
import UrlInput from '@urlkit/ui/components/UrlInput.vue';
import DnsResult from '../results/DnsResult.vue';
import SaveToHistory from '../components/SaveToHistory.vue';
import { callTool, type ServerTools, type ToolOutcome } from '../lib/api.ts';
import { useText, type Lang } from '../lib/i18n.ts';
import { track } from '../lib/metrics.ts';
import { readFragment, sendTargets, shareLink, shareWarning, toolHref } from '../lib/share.ts';

type Lookup = ServerTools['dns']['response'];

const props = defineProps<{ lang: Lang }>();
const { text, part } = useText(props.lang);

const target = ref('');
const scope = ref<DnsScope>('host');
const loading = ref(false);
/** The input the shown result came from, which the history saves (007). */
const ran = ref<{ target: string; scope: DnsScope } | null>(null);
const outcome = ref<ToolOutcome<Lookup> | null>(null);

onMounted(() => {
  const shared = readFragment<{ target: string; scope: DnsScope }>('dns');
  if (shared) {
    target.value = shared.target;
    scope.value = shared.scope;
  }
});

async function run() {
  if (!target.value.trim() || loading.value) return;
  loading.value = true;
  outcome.value = null;
  const input = { target: target.value.trim(), scope: scope.value };
  // The fragment follows the input, so the page can be shared as it is (never sent anywhere).
  history.replaceState(null, '', toolHref(props.lang, 'dns', input));
  ran.value = input;
  outcome.value = await callTool('dns', input);
  loading.value = false;
  track('dns', outcome.value.kind === 'ok' ? 'success' : 'error');
}

function lookUpAlternative(kind: DnsScope) {
  scope.value = kind;
  void run();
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
const targets = computed(() =>
  result.value && result.value.outcome === 'exists'
    ? sendTargets(props.lang, 'dns', `https://${result.value.name.ascii}/`)
    : [],
);
const link = computed(() =>
  target.value.trim()
    ? shareLink(props.lang, 'dns', { target: target.value.trim(), scope: scope.value })
    : '',
);
</script>

<template>
  <div class="uk-stack">
    <form class="uk-stack" @submit.prevent="run">
      <UrlInput
        id="dns-input"
        v-model="target"
        :label="text('ui.dns.input')"
        :paste-label="text('ui.input.paste')"
        :clear-label="text('ui.input.clear')"
        catch-paste
        :hint="text('ui.dns.hint')"
        autofocus
      />
      <div class="uk-row">
        <button
          type="submit"
          class="uk-button"
          data-variant="primary"
          :disabled="loading || !target.trim()"
        >
          {{ text('ui.dns.button') }}
        </button>
        <span v-if="loading" class="uk-muted">{{ text('ui.dns.loading') }}</span>
      </div>
    </form>

    <div v-if="outcome?.kind === 'quota'" class="notice" role="alert">
      <p>{{ text('ui.dns.quota', { minutes }) }}</p>
      <p class="uk-muted">{{ text('ui.inspect.quotaShared') }}</p>
    </div>
    <ErrorMessage
      v-else-if="outcome?.kind === 'invalid' || outcome?.kind === 'unavailable'"
      :message="text(outcome.error.message)"
      :part="outcome.kind === 'invalid' ? part(outcome.error.part) : undefined"
      :part-label="text('ui.error.part')"
    />
    <ErrorMessage v-else-if="outcome?.kind === 'network'" :message="text('ui.inspect.network')" />

    <template v-if="result">
      <DnsResult
        :result="result"
        :lang="lang"
        :busy="loading"
        interactive
        @track="(outcome) => track('dns', outcome)"
        @alternative="lookUpAlternative"
      />
      <SaveToHistory v-if="ran" tool="dns" :input="ran" :result="result" :lang="lang" />

      <p v-if="remaining !== null" class="uk-muted">
        {{ text('ui.dns.remaining', { remaining }) }}
      </p>
      <SendTo
        v-if="targets.length"
        :label="text('ui.sendTo')"
        :targets="targets"
        @send="track('dns', 'sent-to')"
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
