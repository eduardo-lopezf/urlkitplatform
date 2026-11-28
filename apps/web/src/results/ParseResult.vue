<script setup lang="ts">
/**
 * The result of URL Parser (007/T013, research R3): every component and the query table, shown by
 * its island and by a history entry with the same markup. `interactive` makes the fields editable;
 * each edit is emitted as a function of the core for the island to apply (FR-021).
 */
import { computed, ref } from 'vue';
import {
  addParam,
  moveParam,
  removeParam,
  setComponent,
  setParam,
  type EditableComponent,
  type ParsedUrl,
  type Result,
  type ToolError,
} from '@urlkit/core';
import CopyButton from '@urlkit/ui/components/CopyButton.vue';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import ResultBox from '@urlkit/ui/components/ResultBox.vue';
import { useText, type Lang } from '../lib/i18n.ts';

const props = withDefaults(
  defineProps<{
    result: ParsedUrl;
    lang: Lang;
    interactive?: boolean;
    editError?: ToolError | null;
  }>(),
  { interactive: false, editError: null },
);
const emit = defineEmits<{
  track: [outcome: 'copied'];
  apply: [edit: (current: ParsedUrl) => Result<ParsedUrl>];
}>();
const { text, part } = useText(props.lang);

const showPassword = ref(false);

function apply(edit: (current: ParsedUrl) => Result<ParsedUrl>) {
  if (props.interactive) emit('apply', edit);
}
const valueOf = (event: Event) => (event.target as HTMLInputElement).value;
const edit = (component: EditableComponent) => (event: Event) =>
  apply((p) => setComponent(p, component, valueOf(event)));

const fields = computed(() => {
  const p = props.result;
  return [
    { key: 'scheme', label: text('ui.parse.scheme'), value: p.scheme, edit: 'scheme' as const },
    {
      key: 'username',
      label: text('ui.parse.username'),
      value: p.username,
      edit: 'username' as const,
    },
    {
      key: 'hostUnicode',
      label: text('ui.parse.hostUnicode'),
      value: p.host.unicode,
      edit: 'host' as const,
    },
    { key: 'hostAscii', label: text('ui.parse.hostAscii'), value: p.host.ascii },
    {
      key: 'registrable',
      label: text('ui.parse.registrableDomain'),
      value: p.registrableDomain ?? text('ui.parse.none'),
    },
    {
      key: 'subdomain',
      label: text('ui.parse.subdomain'),
      value: p.subdomain ?? text('ui.parse.none'),
    },
    {
      key: 'port',
      label: text('ui.parse.port'),
      value: p.port.isDefault ? '' : String(p.port.value),
      placeholder:
        p.port.value === null ? '' : text('ui.parse.defaultPort', { port: p.port.value }),
      edit: 'port' as const,
    },
    { key: 'path', label: text('ui.parse.path'), value: p.path.raw, edit: 'path' as const },
    { key: 'pathDecoded', label: text('ui.parse.pathDecoded'), value: p.path.decoded },
    {
      key: 'fragment',
      label: text('ui.parse.fragment'),
      value: p.fragment ?? '',
      edit: 'fragment' as const,
    },
  ];
});
</script>

<template>
  <ResultBox id="parse-output" :label="text('ui.parse.rebuilt')" :value="result.href">
    <CopyButton
      :value="result.href"
      :label="text('ui.copy')"
      :copied-label="text('ui.copied')"
      variant="primary"
      @copied="emit('track', 'copied')"
    />
  </ResultBox>

  <ErrorMessage
    v-if="editError"
    :message="text(editError.message)"
    :part="part(editError.part)"
    :part-label="text('ui.error.part')"
  />

  <section v-if="result.warnings.length" class="uk-card" aria-labelledby="parse-warnings">
    <h2 id="parse-warnings" class="uk-label">{{ text('ui.parse.warnings') }}</h2>
    <ul>
      <li v-for="w in result.warnings" :key="w.code">{{ text(w) }}</li>
    </ul>
  </section>

  <section aria-labelledby="parse-components">
    <h2 id="parse-components" class="uk-label">{{ text('ui.parse.components') }}</h2>
    <dl class="grid">
      <template v-for="f in fields" :key="f.key">
        <dt>
          <label :for="`pf-${f.key}`">{{ f.label }}</label>
        </dt>
        <dd>
          <input
            :id="`pf-${f.key}`"
            class="uk-field"
            :value="f.value"
            :placeholder="f.placeholder"
            :readonly="!interactive || !f.edit"
            spellcheck="false"
            @change="interactive && f.edit && edit(f.edit)($event)"
          />
        </dd>
      </template>
      <dt>
        <label for="pf-password">{{ text('ui.parse.password') }}</label>
      </dt>
      <dd class="uk-row">
        <input
          id="pf-password"
          class="uk-field grow"
          :type="showPassword ? 'text' : 'password'"
          :value="result.password"
          autocomplete="off"
          @change="edit('password')($event)"
        />
        <button
          type="button"
          class="uk-button"
          :aria-pressed="showPassword"
          @click="showPassword = !showPassword"
        >
          {{ showPassword ? text('ui.parse.hide') : text('ui.parse.show') }}
        </button>
      </dd>
      <dt>{{ text('ui.parse.segments') }}</dt>
      <dd>
        <ol v-if="result.path.segments.length" class="segments">
          <li v-for="(s, i) in result.path.segments" :key="i">
            <code>{{ s }}</code>
          </li>
        </ol>
        <span v-else class="uk-muted">{{ text('ui.parse.none') }}</span>
      </dd>
    </dl>
  </section>

  <section aria-labelledby="parse-query">
    <h2 id="parse-query" class="uk-label">{{ text('ui.parse.query') }}</h2>
    <table v-if="result.query.length">
      <thead>
        <tr>
          <th scope="col">{{ text('ui.parse.name') }}</th>
          <th scope="col">{{ text('ui.parse.value') }}</th>
          <th v-if="interactive" scope="col"><span class="uk-visually-hidden">—</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(q, i) in result.query" :key="`${i}-${q.rawName}`">
          <td>
            <input
              class="uk-field"
              :value="q.name"
              :aria-label="`${text('ui.parse.name')} ${i + 1}`"
              spellcheck="false"
              @change="apply((p) => setParam(p, i, { name: valueOf($event) }))"
            />
          </td>
          <td>
            <input
              class="uk-field"
              :value="q.value ?? ''"
              :placeholder="q.value === null ? text('ui.parse.noValue') : ''"
              :aria-label="`${text('ui.parse.value')} ${q.name}`"
              spellcheck="false"
              @change="apply((p) => setParam(p, i, { value: valueOf($event) }))"
            />
            <small v-if="!q.encodingValid" class="warn">{{
              text('ui.parse.invalidEncoding')
            }}</small>
          </td>
          <td v-if="interactive" class="actions">
            <button
              type="button"
              class="uk-button"
              :disabled="i === 0"
              :aria-label="text('ui.parse.up', { name: q.name })"
              @click="apply((p) => moveParam(p, i, i - 1))"
            >
              ↑
            </button>
            <button
              type="button"
              class="uk-button"
              :disabled="i === result.query.length - 1"
              :aria-label="text('ui.parse.down', { name: q.name })"
              @click="apply((p) => moveParam(p, i, i + 1))"
            >
              ↓
            </button>
            <button
              type="button"
              class="uk-button"
              :aria-label="text('ui.parse.remove', { name: q.name })"
              @click="apply((p) => removeParam(p, i))"
            >
              ✕
            </button>
          </td>
        </tr>
      </tbody>
    </table>
    <button
      v-if="interactive"
      type="button"
      class="uk-button add"
      @click="apply((p) => addParam(p, 'param', ''))"
    >
      {{ text('ui.parse.add') }}
    </button>
  </section>
</template>

<style scoped>
.grid {
  display: grid;
  grid-template-columns: minmax(8rem, max-content) 1fr;
  gap: var(--space-2) var(--space-3);
  align-items: center;
  margin: 0;
}
dt {
  font-size: var(--text-sm);
  font-weight: 600;
}
dd {
  margin: 0;
  min-width: 0;
}
.grow {
  flex: 1;
  min-width: 0;
}
.segments {
  margin: 0;
  padding-left: var(--space-5);
}
table {
  width: 100%;
  border-collapse: collapse;
}
th {
  text-align: left;
  font-size: var(--text-sm);
}
td {
  padding: var(--space-1);
  vertical-align: top;
}
.actions {
  white-space: nowrap;
}
.actions .uk-button {
  min-width: 2.5rem;
  justify-content: center;
}
.warn {
  color: var(--color-caution);
}
.add {
  margin-top: var(--space-2);
}
input[readonly] {
  background: var(--color-surface);
}
@media (max-width: 30rem) {
  .grid {
    grid-template-columns: 1fr;
  }
  thead {
    display: none;
  }
  tr {
    display: grid;
    grid-template-columns: 1fr;
    margin-bottom: var(--space-3);
  }
}
</style>
