<script setup lang="ts">
/**
 * The result of Redirect Inspector (007/T013, research R3): every hop and the final URL, shown by
 * its island and by a history entry with the same markup.
 */
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import type { RedirectChain } from '../lib/api.ts';
import { useText, type Lang } from '../lib/i18n.ts';
import { toolHref } from '../lib/share.ts';

const props = defineProps<{ result: RedirectChain; lang: Lang }>();
const emit = defineEmits<{ track: [outcome: 'copied' | 'sent-to'] }>();
const { text } = useText(props.lang);
</script>

<template>
  <section aria-labelledby="inspect-chain" class="uk-stack">
    <h2 id="inspect-chain" class="uk-label">{{ text('ui.inspect.chain') }}</h2>
    <p role="status">
      {{ text(`ui.inspect.stop.${result.stopReason}`) }}
      <span class="uk-muted">{{
        text('ui.inspect.total', { count: result.hops.length, ms: result.totalMs })
      }}</span>
    </p>
    <!-- 016 FR-002: from two sites; absent in results saved before the 016 (FR-033). -->
    <p v-if="(result.domains ?? 1) >= 2" data-testid="inspect-domains">
      {{ text('ui.inspect.domains', { count: result.domains }) }}
    </p>
    <ol class="hops">
      <li v-for="hop in result.hops" :key="hop.index" class="uk-card" :data-type="hop.type">
        <div class="uk-row head">
          <strong>{{ text('ui.inspect.step', { n: hop.index + 1 }) }}</strong>
          <span v-if="hop.status !== null" class="tag">{{
            text('ui.inspect.status', { status: hop.status })
          }}</span>
          <span class="uk-muted"
            >{{
              hop.rule?.startsWith('cloaked.')
                ? text('ui.inspect.type.interstitial-rule', {
                    rule: hop.rule,
                    version: result.catalogVersion ?? '',
                  })
                : text(`ui.inspect.type.${hop.type}`)
            }}
            ·
            {{ text('ui.inspect.duration', { ms: hop.durationMs }) }}</span
          >
        </div>
        <p class="mono url">{{ hop.url }}</p>
        <!-- 017 FR-020: where the form would go, as plain text; it is never submitted. -->
        <p
          v-if="hop.type === 'form-submit' && hop.location"
          class="mono url"
          data-testid="inspect-form-action"
        >
          {{ hop.method ?? 'GET' }} → {{ hop.location }}
        </p>
        <ul v-if="hop.flags.length" class="flags">
          <li v-for="flag in hop.flags" :key="flag">{{ text(`ui.inspect.flag.${flag}`) }}</li>
        </ul>
        <p v-if="hop.error" class="error">{{ text(hop.error) }}</p>
      </li>
    </ol>
  </section>

  <section v-if="result.final" class="uk-card" aria-labelledby="inspect-final">
    <h2 id="inspect-final" class="uk-label">{{ text('ui.inspect.final') }}</h2>
    <p class="mono url">{{ result.final }}</p>
    <div class="uk-row">
      <CopyButton
        :value="result.final"
        :label="text('ui.copy')"
        :copied-label="text('ui.copied')"
        variant="primary"
        @copied="emit('track', 'copied')"
      />
      <a
        class="uk-button"
        :href="toolHref(lang, 'clean', { url: result.final })"
        @click="emit('track', 'sent-to')"
        >{{ text('ui.inspect.cleanFinal') }}</a
      >
    </div>
  </section>
</template>

<style scoped>
.hops {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.hops li[data-type='final'] {
  border-color: var(--color-accent);
}
.head {
  justify-content: flex-start;
}
.tag {
  padding: 0 var(--space-2);
  border-radius: var(--radius-sm);
  background: var(--color-accent-soft);
  font-size: var(--text-xs);
  font-weight: 600;
}
.url {
  margin: var(--space-2) 0 0;
  word-break: break-all;
}
.flags {
  margin: var(--space-2) 0 0;
  padding-left: var(--space-5);
  color: var(--color-caution);
  font-size: var(--text-sm);
}
.error {
  margin: var(--space-2) 0 0;
  color: var(--color-danger);
  font-size: var(--text-sm);
}
</style>
