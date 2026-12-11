<script setup lang="ts">
/**
 * Smart Check island (011/T024, T029), on its own page and embedded in the home page. Phase 1
 * runs here, in the browser, on every change: nothing of the link leaves the device (FR-010).
 * A pasted message may hold several links (extractLinks, research R3): two URLs alone are a
 * comparison for URL Diff, and more are offered to choose one.
 *
 * Phase 2 (T039) runs only when the person presses «Comprobar a dónde lleva», with the FR-021
 * warning always next to the button. Its result replaces phase 1 until the input changes; when it
 * fails, phase 1 stays and the reason is said (FR-027).
 */
import { computed, onMounted, ref, watch } from 'vue';
import { checkTool, extractLinks, type Result, type SmartCheck } from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import UrlInput from '@urlkit/ui/components/UrlInput.vue';
import CheckResult from '../results/CheckResult.vue';
import { useText, type Lang } from '../lib/i18n.ts';
import { runTracker } from '../lib/metrics.ts';
import { readFragment, toolHref } from '../lib/share.ts';
import { checkFollow } from '../lib/api.ts';
import { track } from '../lib/metrics.ts';

const props = withDefaults(defineProps<{ lang: Lang; inputId?: string; label?: string }>(), {
  inputId: 'check-input',
  label: '',
});
const { text, part } = useText(props.lang);

const input = ref('');
const chosen = ref<string | null>(null);
onMounted(() => {
  const shared = readFragment<{ url: string }>('check');
  if (shared) input.value = shared.url;
});
watch(input, () => (chosen.value = null));

const extracted = computed(() => (input.value.trim() ? extractLinks(input.value) : null));
const links = computed(() => (extracted.value?.ok ? extracted.value.value : null));
const tooLong = computed(() =>
  extracted.value && !extracted.value.ok ? extracted.value.error : null,
);

const currentLink = computed(() => {
  const l = links.value;
  if (l?.kind === 'one') return l.link;
  if (l?.kind === 'many') return l.links.find((link) => link.url === chosen.value) ?? null;
  return null;
});
const current = computed(() => currentLink.value?.url ?? null);
const result = computed(() =>
  current.value === null
    ? null
    : (checkTool.run({ url: current.value }, { catalog }) as Result<SmartCheck>),
);
const local = computed(() => (result.value?.ok ? result.value.value : null));

/** Phase 2, for the link it was asked for; any change of input or choice discards it. */
const followed = ref<{ url: string; outcome: Awaited<ReturnType<typeof checkFollow>> } | null>(
  null,
);
const following = ref(false);
watch(current, () => (followed.value = null));
const outcome = computed(() =>
  followed.value && followed.value.url === current.value ? followed.value.outcome : null,
);
const ok = computed(() =>
  outcome.value?.kind === 'ok' ? (outcome.value.value as SmartCheck) : local.value,
);
/** Only a link the server can follow gets the button. */
const canFollow = computed(
  () => local.value !== null && /^https?:/i.test(local.value.input) && ok.value?.phase === 'local',
);
const minutes = computed(() =>
  outcome.value?.kind === 'quota'
    ? Math.max(1, Math.ceil(outcome.value.retryAfterSeconds / 60))
    : 0,
);

async function follow() {
  const url = current.value;
  if (!url || following.value) return;
  following.value = true;
  const result = await checkFollow(url);
  following.value = false;
  if (current.value === url) followed.value = { url, outcome: result };
  track('check', result.kind === 'ok' ? 'success' : 'error');
}
const error = computed(
  () => tooLong.value ?? (result.value && !result.value.ok ? result.value.error : null),
);

const tracker = runTracker('check');
watch(result, (r) => r && current.value && tracker(current.value, r.ok));

const diffHref = computed(() =>
  links.value?.kind === 'pair'
    ? toolHref(props.lang, 'diff', { a: links.value.a, b: links.value.b })
    : '',
);
</script>

<template>
  <div class="uk-stack">
    <UrlInput
      :id="inputId"
      v-model="input"
      :label="label || text('ui.check.input')"
      :paste-label="text('ui.input.paste')"
      :clear-label="text('ui.input.clear')"
      catch-paste
      :hint="ok?.phase === 'full' ? '' : text('ui.check.local')"
      autofocus
    />

    <ErrorMessage
      v-if="error"
      :message="text(error.message)"
      :part="part(error.part)"
      :part-label="text('ui.error.part')"
    />

    <p v-else-if="links?.kind === 'none'" role="status">{{ text('check.no-links') }}</p>

    <section
      v-else-if="links?.kind === 'pair'"
      class="uk-card"
      aria-labelledby="check-pair"
      aria-live="polite"
    >
      <h2 id="check-pair" class="uk-label">{{ text('ui.tool.diff.name') }}</h2>
      <p>{{ text('ui.check.pair') }}</p>
      <a class="uk-button" data-variant="primary" :href="diffHref">
        {{ text('ui.home.open', { tool: text('ui.tool.diff.name') }) }}
      </a>
    </section>

    <section v-else-if="links?.kind === 'many'" class="uk-card" aria-labelledby="check-choose">
      <h2 id="check-choose" class="uk-label">{{ text('ui.check.choose') }}</h2>
      <ul class="choices">
        <li v-for="link in links.links" :key="link.url">
          <button
            type="button"
            class="uk-button choice"
            :aria-pressed="chosen === link.url"
            @click="chosen = link.url"
          >
            <span class="mono">{{ link.url }}</span>
          </button>
        </li>
      </ul>
      <p v-if="links.truncated" class="uk-muted">
        {{ text('ui.check.truncated', { count: links.links.length }) }}
      </p>
    </section>

    <template v-if="ok">
      <p v-if="links?.kind === 'many'" class="checking">
        {{ text('ui.check.checking', { url: ok.input }) }}
      </p>
      <p v-if="currentLink?.schemeAssumed" class="uk-muted">{{ text('ui.check.schemeAssumed') }}</p>
      <CheckResult :result="ok" :lang="lang">
        <template #follow>
          <section v-if="canFollow" class="follow uk-stack" aria-labelledby="check-follow">
            <p id="check-follow" class="note">{{ text('ui.check.followWarning') }}</p>
            <div class="uk-row">
              <button
                type="button"
                class="uk-button"
                data-variant="primary"
                :disabled="following"
                @click="follow"
              >
                {{ text('ui.check.follow') }}
              </button>
              <span v-if="following" role="status" class="uk-muted">
                {{ text('ui.check.followLoading') }}
              </span>
            </div>
            <p v-if="outcome?.kind === 'quota'" class="notice" role="alert">
              {{ text('ui.check.followQuota', { minutes }) }}
            </p>
            <ErrorMessage
              v-else-if="outcome?.kind === 'invalid'"
              :message="text(outcome.error.message)"
            />
            <p
              v-else-if="outcome?.kind === 'network' || outcome?.kind === 'unavailable'"
              class="notice"
              role="alert"
            >
              {{ text('ui.check.followUnavailable') }}
            </p>
          </section>
        </template>
      </CheckResult>
    </template>
  </div>
</template>

<style scoped>
.choices {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}
.choice {
  width: 100%;
  justify-content: flex-start;
  text-align: left;
  word-break: break-all;
}
.note {
  margin: 0;
}
.notice {
  margin: 0;
  padding: var(--space-3) var(--space-4);
  border-left: 4px solid var(--color-caution);
  border-radius: var(--radius);
  background: var(--color-caution-soft);
}
.checking {
  margin: 0;
  word-break: break-all;
}
</style>
