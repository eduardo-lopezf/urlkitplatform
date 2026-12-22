<script setup lang="ts">
/**
 * «Guardar en el historial» under a tool's result (007, research R2). Pressing it opens the notice
 * in line, with «Confirmar» and «Cancelar»: two actions, no modal (FR-041, SC-001). Only on
 * «Confirmar» is the save module loaded, the session read and the entry sent; before that this
 * component touches neither (FR-002). The local tools also say that the URL will leave the browser
 * (FR-003). A result gets one id, so a double click or a retry saves it once (research R6).
 */
import { ref, watch } from 'vue';
import type { ToolId } from '@urlkit/core';
import type { TextKey } from '@urlkit/i18n/runtime';
import { useText, type Lang } from '../lib/i18n.ts';

const LOCAL_TOOLS: ToolId[] = ['clean', 'parse', 'diff', 'explain'];

const props = defineProps<{ tool: ToolId; input: unknown; result: unknown; lang: Lang }>();
const { text } = useText(props.lang);

type State = 'idle' | 'confirm' | 'saving' | 'saved' | 'no-session' | 'error';
const state = ref<State>('idle');
const problem = ref<{ key: TextKey; params?: Record<string, number> } | null>(null);
let id: string | null = null;

// Another result is another entry.
watch(
  () => props.result,
  () => {
    state.value = 'idle';
    problem.value = null;
    id = null;
  },
);

/** The web's wording of each refusal (contracts/api-history.md). */
function explain(code: string, params: Record<string, number>, retryAfter: number) {
  if (code === 'history.full') return { key: 'ui.history.error.full' as const, params };
  if (code === 'history.entry-too-large')
    return { key: 'ui.history.error.tooLarge' as const, params };
  if (code === 'account.organization-inactive')
    return { key: 'ui.history.error.inactive' as const };
  if (code === 'history.unavailable') return { key: 'ui.history.error.plan' as const };
  if (code === 'quota.exceeded')
    return {
      key: 'ui.history.error.quota' as const,
      params: { minutes: Math.max(1, Math.ceil(retryAfter / 60)) },
    };
  return { key: 'ui.history.error.unavailable' as const };
}

async function confirm() {
  if (state.value === 'saving') return;
  state.value = 'saving';
  id ??= crypto.randomUUID();
  let outcome: Awaited<ReturnType<typeof import('../lib/history-save.ts').saveToHistory>>;
  try {
    const { saveToHistory } = await import('../lib/history-save.ts');
    outcome = await saveToHistory({
      id,
      tool: props.tool,
      input: props.input,
      result: props.result,
    });
  } catch {
    // The module did not load (no connection, or a page older than the site's last version).
    outcome = { kind: 'network' };
  }
  if (outcome.kind === 'saved') state.value = 'saved';
  else if (outcome.kind === 'no-session') state.value = 'no-session';
  else {
    problem.value =
      outcome.kind === 'network'
        ? { key: 'ui.history.error.network' }
        : explain(outcome.code, outcome.params, outcome.retryAfter);
    state.value = 'error';
  }
}
</script>

<template>
  <div class="save">
    <button v-if="state === 'idle'" type="button" class="uk-button" @click="state = 'confirm'">
      {{ text('ui.history.save.button') }}
    </button>
    <div
      v-else-if="state === 'confirm' || state === 'saving'"
      class="uk-card notice"
      role="group"
      :aria-label="text('ui.history.save.button')"
    >
      <p>{{ text('ui.history.save.notice') }}</p>
      <p v-if="LOCAL_TOOLS.includes(tool)">{{ text('ui.history.save.local') }}</p>
      <div class="uk-row">
        <button
          type="button"
          class="uk-button"
          data-variant="primary"
          :disabled="state === 'saving'"
          @click="confirm"
        >
          {{
            state === 'saving' ? text('ui.history.save.saving') : text('ui.history.save.confirm')
          }}
        </button>
        <button
          type="button"
          class="uk-button"
          :disabled="state === 'saving'"
          @click="state = 'idle'"
        >
          {{ text('ui.history.save.cancel') }}
        </button>
      </div>
    </div>
    <p v-if="state === 'saved'" role="status">
      {{ text('ui.history.save.saved') }}
      <a :href="`/${lang}/account/history/`">{{ text('ui.history.save.open') }}</a>
    </p>
    <p v-else-if="state === 'no-session'" role="status">
      {{ text('ui.history.save.signIn') }}
      <a :href="`/${lang}/account/sign-in/`" target="_blank" rel="noopener">{{
        text('ui.history.save.signInLink')
      }}</a>
    </p>
    <div v-else-if="state === 'error' && problem" role="alert" class="uk-row">
      <span>{{ text(problem.key, problem.params) }}</span>
      <button type="button" class="uk-button" @click="state = 'confirm'">
        {{ text('ui.history.save.retry') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.notice p {
  margin: 0 0 var(--space-2);
}
.save p {
  margin: 0;
}
</style>
