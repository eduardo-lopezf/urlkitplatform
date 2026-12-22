<script setup lang="ts">
/**
 * History island (007): the saved analyses, newest first, 50 at a time, and one entry opened in
 * `#e=<id>` (the id stays in the fragment, like the sign-in link of the 006). An entry is shown
 * with its tool's own result component, loaded for that tool only (research R3), as it was saved:
 * reading never runs the tool (FR-011). Every value from the server is escaped text (FR-014).
 * The list can be filtered by tool, domain and dates (kept for the tab in sessionStorage, so they
 * survive opening an entry), downloaded whole and deleted, one entry or all after an inline
 * confirmation. A report (008) of what the filters show downloads as a document or a CSV, after
 * the inline notice that it holds the full URLs. Without a session, or with one that is no longer valid, it goes to the sign-in
 * page; signing out in another tab does too.
 */
import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  type Component,
} from 'vue';
import type { StorableToolId } from '@urlkit/core';
import ErrorMessage from '@urlkit/ui/components/ErrorMessage.vue';
import type { HistoryEntrySummarySchema, HistoryListSchema, z } from '@urlkit/contracts';
import type { TextKey } from '@urlkit/i18n/runtime';
import {
  accountFetch,
  accountFile,
  forgetSession,
  onSessionChange,
  sessionToken,
} from '../lib/account-session.ts';
import { LOCALE, toApiLang, useText, type Lang } from '../lib/i18n.ts';
import { toolHref } from '../lib/share.ts';

type Summary = z.infer<typeof HistoryEntrySummarySchema>;
type Page = z.infer<typeof HistoryListSchema>;
/** `HistoryEntry`: a summary with the tool's input and its 200 response, unions by tool. */
type Entry = Summary & { input: Record<string, unknown>; result: Record<string, unknown> };

/** Each tool's result component, imported only when an entry of that tool is opened. */
const RESULTS: Record<StorableToolId, Component> = {
  clean: defineAsyncComponent(() => import('../results/CleanResult.vue')),
  parse: defineAsyncComponent(() => import('../results/ParseResult.vue')),
  inspect: defineAsyncComponent(() => import('../results/InspectResult.vue')),
  diff: defineAsyncComponent(() => import('../results/DiffResult.vue')),
  explain: defineAsyncComponent(() => import('../results/ExplainResult.vue')),
  headers: defineAsyncComponent(() => import('../results/HeadersResult.vue')),
  metadata: defineAsyncComponent(() => import('../results/MetadataResult.vue')),
  tls: defineAsyncComponent(() => import('../results/TlsResult.vue')),
  dns: defineAsyncComponent(() => import('../results/DnsResult.vue')),
  security: defineAsyncComponent(() => import('../results/SecurityResult.vue')),
  reputation: defineAsyncComponent(() => import('../results/ReputationResult.vue')),
};

const props = defineProps<{ lang: Lang }>();
const { text } = useText(props.lang);

const items = ref<Summary[]>([]);
const total = ref(0);
const max = ref(0);
const next = ref<string | undefined>(undefined);
const loaded = ref(false);
const busy = ref(false);
const problem = ref<TextKey | null>(null);
const entry = ref<Entry | null>(null);
const opening = ref(false);
let stop: (() => void) | undefined;

const TOOLS = Object.keys(RESULTS) as StorableToolId[];
const FILTERS_KEY = 'urlkit.history.filters';
type Filters = { tool: StorableToolId | ''; domain: string; from: string; to: string };
const empty = (): Filters => ({ tool: '', domain: '', from: '', to: '' });
/** The filters being typed, and the ones the list shows. */
const form = reactive<Filters>(empty());
const applied = ref<Filters>(empty());
const filtered = computed(() => Object.values(applied.value).some(Boolean));

/** A convenience for this tab only; without sessionStorage the filters are simply not kept. */
function readFilters(): Filters {
  try {
    return { ...empty(), ...(JSON.parse(sessionStorage.getItem(FILTERS_KEY) ?? '{}') as Filters) };
  } catch {
    return empty();
  }
}
function keepFilters(filters: Filters) {
  try {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify(filters));
  } catch {
    // Not kept; the list works the same.
  }
}

/** The report panel (008): open or not, its format, and why it was refused. */
const reporting = ref(false);
const reportFormat = ref<'html' | 'csv'>('html');
const reportProblem = ref<{ key: TextKey; params?: Record<string, number> } | null>(null);

/** Which entry asks «¿Borrar?», and whether the whole history does. */
const confirmingId = ref<string | null>(null);
const confirmingAll = ref(false);

const signInHref = `/${props.lang}/account/sign-in/`;
const toSignIn = () => window.location.assign(signInHref);
const date = (iso: string) =>
  new Date(iso).toLocaleString(LOCALE[props.lang], { dateStyle: 'medium', timeStyle: 'short' });

/** The entry id of the fragment, `#e=<id>`; null when the fragment is something else. */
function entryIdOf(hash: string): string | null {
  const match = /^#e=([0-9a-f-]{36})$/i.exec(hash);
  return match?.[1] ?? null;
}

/** Shared handling of a refused request: no session goes to sign-in. */
function refused(res: { kind: 'error'; status: number } | { kind: 'network' }) {
  if (res.kind === 'error' && res.status === 401) {
    forgetSession();
    toSignIn();
  } else
    problem.value =
      res.kind === 'network' ? 'ui.history.error.network' : 'ui.history.error.unavailable';
}

async function load(cursor?: string) {
  if (!sessionToken()) return toSignIn();
  busy.value = true;
  const query = new URLSearchParams({ limit: '50', ...(cursor ? { cursor } : {}) });
  for (const [name, value] of Object.entries(applied.value)) if (value) query.set(name, value);
  const res = await accountFetch<Page>(`/history?${query}`);
  busy.value = false;
  if (res.kind !== 'ok') return refused(res);
  items.value = cursor ? [...items.value, ...res.value.items] : res.value.items;
  total.value = res.value.total;
  max.value = res.value.max;
  next.value = res.value.nextCursor;
  loaded.value = true;
}

async function open(id: string) {
  if (!sessionToken()) return toSignIn();
  problem.value = null;
  opening.value = true;
  const res = await accountFetch<Entry>(`/history/${encodeURIComponent(id)}`);
  opening.value = false;
  if (res.kind === 'ok') entry.value = res.value;
  else if (res.kind === 'error' && res.status === 404) problem.value = 'ui.history.error.notFound';
  else refused(res);
}

/**
 * No fragment is the list («Volver al historial»). `#e=<id>` needs nothing here: Base.astro reloads
 * the page on a fragment that names no element, and onMounted opens the entry. Anchors inside a
 * result (#security-not-checked) name an element and change nothing.
 */
function follow() {
  if (location.hash !== '') return;
  entry.value = null;
  problem.value = null;
  if (!loaded.value) void load();
}

function applyFilters() {
  applied.value = { ...form, domain: form.domain.trim() };
  keepFilters(applied.value);
  void load();
}
function clearFilters() {
  Object.assign(form, empty());
  applyFilters();
}

async function remove(id: string) {
  if (busy.value) return;
  busy.value = true;
  const res = await accountFetch(`/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
  busy.value = false;
  confirmingId.value = null;
  if (res.kind === 'ok' || (res.kind === 'error' && res.status === 404)) {
    if (entry.value?.id === id) {
      entry.value = null;
      history.replaceState(null, '', location.pathname);
    }
    await load();
  } else refused(res);
}

async function removeAll() {
  if (busy.value) return;
  busy.value = true;
  const res = await accountFetch('/history', { method: 'DELETE', body: { confirm: 'delete-all' } });
  busy.value = false;
  confirmingAll.value = false;
  if (res.kind === 'ok') await load();
  else refused(res);
}

/** The whole history as one JSON file: it needs the session, so it cannot be a plain link. */
async function download() {
  if (busy.value) return;
  busy.value = true;
  const res = await accountFetch<unknown>('/history/export');
  busy.value = false;
  if (res.kind !== 'ok') return refused(res);
  const file = new Blob([JSON.stringify(res.value, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = `urlkit-history-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** The report of what the list shows, with its filters (008, research R10); never stored. */
async function downloadReport() {
  if (busy.value) return;
  busy.value = true;
  reportProblem.value = null;
  const query = new URLSearchParams({ format: reportFormat.value, lang: toApiLang(props.lang) });
  for (const [name, value] of Object.entries(applied.value)) if (value) query.set(name, value);
  const res = await accountFile(`/history/report?${query}`);
  busy.value = false;
  if (res.kind === 'ok') {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(res.blob);
    link.download = `urlkit-history-report-${new Date().toISOString().slice(0, 10)}.${reportFormat.value}`;
    link.click();
    URL.revokeObjectURL(link.href);
    reporting.value = false;
    return;
  }
  if (res.kind === 'error' && res.status === 401) return refused(res);
  const code = res.kind === 'error' ? res.code : '';
  reportProblem.value =
    code === 'report.too-many-entries'
      ? {
          key: 'ui.history.report.error.tooMany',
          params: { max: res.kind === 'error' ? (res.params.max ?? 0) : 0 },
        }
      : code === 'report.empty'
        ? { key: 'ui.history.report.none' }
        : code === 'report.unavailable'
          ? { key: 'ui.history.report.error.plan' }
          : code === 'quota.exceeded'
            ? { key: 'ui.history.report.error.limit' }
            : {
                key:
                  res.kind === 'network'
                    ? 'ui.history.error.network'
                    : 'ui.history.error.unavailable',
              };
}

/** What the person sent to the tool, one line per field. */
const inputRows = computed(() =>
  Object.entries(entry.value?.input ?? {}).map(([name, value]) => [
    name,
    typeof value === 'string' ? value : JSON.stringify(value),
  ]),
);
/** The catalog version the result declares, if its tool uses the catalog. */
const catalogVersion = computed(() => {
  const result = entry.value?.result as { catalogVersion?: string } | undefined;
  return result?.catalogVersion ?? null;
});
const resultProps = computed(() => {
  const e = entry.value;
  if (!e) return {};
  const base = { result: e.result, lang: props.lang };
  return e.tool === 'clean' ? { ...base, keep: (e.input as { keep?: string[] }).keep ?? [] } : base;
});

onMounted(() => {
  stop = onSessionChange((token) => {
    if (!token) toSignIn();
  });
  window.addEventListener('hashchange', follow);
  applied.value = readFilters();
  Object.assign(form, applied.value);
  const id = entryIdOf(location.hash);
  if (id) void open(id);
  else void load();
});
onBeforeUnmount(() => {
  stop?.();
  window.removeEventListener('hashchange', follow);
});
</script>

<template>
  <div class="uk-stack">
    <p v-if="!entry">
      <a :href="`/${lang}/account/`">{{ text('ui.history.back') }}</a>
    </p>
    <p v-else>
      <a href="#">{{ text('ui.history.backToList') }}</a>
    </p>
    <p v-if="(!loaded && !entry && !problem) || opening" role="status" class="uk-muted">
      {{ text('ui.history.loading') }}
    </p>
    <ErrorMessage v-if="problem" :message="text(problem)" />

    <template v-if="entry">
      <section class="uk-card uk-stack" aria-labelledby="history-entry">
        <h2 id="history-entry" class="uk-label">{{ text(`ui.tool.${entry.tool}.name`) }}</h2>
        <dl class="facts entry-facts">
          <dt>{{ text('ui.history.entry.saved') }}</dt>
          <dd>{{ date(entry.savedAt) }}</dd>
          <template v-for="[name, value] in inputRows" :key="name">
            <dt>
              {{ text('ui.history.entry.input') }} · <code>{{ name }}</code>
            </dt>
            <dd class="mono value">{{ value }}</dd>
          </template>
          <template v-if="catalogVersion">
            <dt>{{ text('ui.history.entry.version') }}</dt>
            <dd class="mono">{{ catalogVersion }}</dd>
          </template>
        </dl>
        <p class="uk-row">
          <a class="uk-button" :href="toolHref(lang, entry.tool, entry.input)">{{
            text('ui.history.again')
          }}</a>
          <span class="uk-muted">{{ text('ui.history.again.note') }}</span>
        </p>
        <div v-if="confirmingId === entry.id" class="uk-row" role="group">
          <span>{{ text('ui.history.delete.question') }}</span>
          <button type="button" class="uk-button" :disabled="busy" @click="remove(entry.id)">
            {{ text('ui.history.delete.confirm') }}
          </button>
          <button type="button" class="uk-button" @click="confirmingId = null">
            {{ text('ui.history.cancel') }}
          </button>
        </div>
        <p v-else>
          <button type="button" class="uk-button" @click="confirmingId = entry.id">
            {{ text('ui.history.delete.entry') }}
          </button>
        </p>
      </section>
      <component :is="RESULTS[entry.tool]" v-bind="resultProps" />
    </template>

    <template v-else-if="loaded">
      <p class="uk-muted">{{ text('ui.history.count', { total, max }) }}</p>

      <form v-if="total > 0 || filtered" class="uk-card filters" @submit.prevent="applyFilters">
        <fieldset class="uk-stack">
          <legend class="uk-label">{{ text('ui.history.filter.legend') }}</legend>
          <div class="fields">
            <label>
              {{ text('ui.history.filter.tool') }}
              <select v-model="form.tool" class="uk-field">
                <option value="">{{ text('ui.history.filter.all') }}</option>
                <option v-for="tool in TOOLS" :key="tool" :value="tool">
                  {{ text(`ui.tool.${tool}.name`) }}
                </option>
              </select>
            </label>
            <label>
              {{ text('ui.history.filter.domain') }}
              <input
                v-model="form.domain"
                class="uk-field"
                spellcheck="false"
                aria-describedby="history-domain-hint"
              />
            </label>
            <label>
              {{ text('ui.history.filter.from') }}
              <input v-model="form.from" class="uk-field" type="date" />
            </label>
            <label>
              {{ text('ui.history.filter.to') }}
              <input v-model="form.to" class="uk-field" type="date" />
            </label>
          </div>
          <p id="history-domain-hint" class="uk-muted">
            {{ text('ui.history.filter.domainHint') }}
          </p>
          <div class="uk-row">
            <button type="submit" class="uk-button" data-variant="primary" :disabled="busy">
              {{ text('ui.history.filter.apply') }}
            </button>
            <button type="button" class="uk-button" :disabled="busy" @click="clearFilters">
              {{ text('ui.history.filter.clear') }}
            </button>
          </div>
        </fieldset>
      </form>

      <p v-if="total === 0">{{ text('ui.history.empty') }}</p>
      <p v-else-if="items.length === 0" role="status">{{ text('ui.history.filter.none') }}</p>
      <ol v-else class="entries">
        <li v-for="item in items" :key="item.id" class="uk-card">
          <div class="uk-row head">
            <a :href="`#e=${item.id}`"
              ><strong>{{ text(`ui.tool.${item.tool}.name`) }}</strong></a
            >
            <span v-if="item.domain" class="tag mono">{{ item.domain }}</span>
            <span class="uk-muted">{{
              text('ui.history.savedAt', { date: date(item.savedAt) })
            }}</span>
          </div>
          <p class="mono url">{{ item.primaryUrl }}</p>
          <div v-if="confirmingId === item.id" class="uk-row" role="group">
            <span>{{ text('ui.history.delete.question') }}</span>
            <button type="button" class="uk-button" :disabled="busy" @click="remove(item.id)">
              {{ text('ui.history.delete.confirm') }}
            </button>
            <button type="button" class="uk-button" @click="confirmingId = null">
              {{ text('ui.history.cancel') }}
            </button>
          </div>
          <p v-else class="actions">
            <button type="button" class="uk-button" @click="confirmingId = item.id">
              {{ text('ui.history.delete') }}
            </button>
          </p>
        </li>
      </ol>
      <button v-if="next" type="button" class="uk-button" :disabled="busy" @click="load(next)">
        {{ text('ui.history.more') }}
      </button>

      <section v-if="total > 0" class="uk-card uk-stack" aria-labelledby="history-report">
        <h2 id="history-report" class="uk-label">{{ text('ui.history.report.title') }}</h2>
        <p class="uk-muted">{{ text('ui.history.report.note') }}</p>
        <form v-if="reporting" class="uk-stack" @submit.prevent="downloadReport">
          <fieldset class="uk-stack report-format">
            <legend class="uk-label">{{ text('ui.history.report.format') }}</legend>
            <label class="choice">
              <input v-model="reportFormat" type="radio" name="report-format" value="html" />
              {{ text('ui.history.report.html') }}
            </label>
            <label class="choice">
              <input v-model="reportFormat" type="radio" name="report-format" value="csv" />
              {{ text('ui.history.report.csv') }}
            </label>
          </fieldset>
          <p role="note">{{ text('ui.history.report.notice') }}</p>
          <div class="uk-row">
            <button type="submit" class="uk-button" data-variant="primary" :disabled="busy">
              {{ text('ui.history.report.download') }}
            </button>
            <button type="button" class="uk-button" @click="reporting = false">
              {{ text('ui.history.cancel') }}
            </button>
          </div>
        </form>
        <p v-else>
          <button
            type="button"
            class="uk-button"
            :disabled="items.length === 0"
            :aria-describedby="items.length === 0 ? 'history-report-none' : undefined"
            @click="((reporting = true), (reportProblem = null))"
          >
            {{ text('ui.history.report.button') }}
          </button>
        </p>
        <p v-if="items.length === 0" id="history-report-none" class="uk-muted">
          {{ text('ui.history.report.none') }}
        </p>
        <p v-if="reportProblem" role="alert">
          {{ text(reportProblem.key, reportProblem.params) }}
        </p>
      </section>

      <section v-if="total > 0" class="uk-card uk-stack" aria-labelledby="history-manage">
        <h2 id="history-manage" class="uk-label">{{ text('ui.history.download') }}</h2>
        <p class="uk-muted">{{ text('ui.history.download.note') }}</p>
        <p>
          <button type="button" class="uk-button" :disabled="busy" @click="download">
            {{ text('ui.history.download') }}
          </button>
        </p>
        <div v-if="confirmingAll" class="uk-stack" role="group">
          <p>{{ text('ui.history.deleteAll.question', { total }) }}</p>
          <div class="uk-row">
            <button type="button" class="uk-button" :disabled="busy" @click="removeAll">
              {{ text('ui.history.deleteAll.confirm') }}
            </button>
            <button type="button" class="uk-button" @click="confirmingAll = false">
              {{ text('ui.history.cancel') }}
            </button>
          </div>
        </div>
        <p v-else>
          <button type="button" class="uk-button" @click="confirmingAll = true">
            {{ text('ui.history.deleteAll') }}
          </button>
        </p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.entries {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.head {
  justify-content: flex-start;
}
.tag {
  padding: 0 var(--space-2);
  border-radius: var(--radius-sm);
  background: var(--color-accent-soft);
  font-size: var(--text-xs);
}
.url {
  margin: var(--space-2) 0 0;
  word-break: break-all;
}
.value {
  word-break: break-all;
}
.choice {
  display: flex;
  gap: var(--space-1);
  align-items: baseline;
}
.filters fieldset,
.report-format {
  margin: 0;
  padding: 0;
  border: 0;
}
.fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
  gap: var(--space-2) var(--space-3);
}
.fields label {
  display: grid;
  gap: var(--space-1);
  font-size: var(--text-sm);
  font-weight: 600;
}
.actions {
  margin: var(--space-2) 0 0;
}
.facts {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: var(--space-1) var(--space-3);
  margin: 0;
}
.facts dt {
  font-size: var(--text-sm);
  font-weight: 600;
}
.facts dd {
  margin: 0;
}
@media (max-width: 30rem) {
  .facts {
    grid-template-columns: 1fr;
  }
}
</style>
