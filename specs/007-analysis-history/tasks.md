---

description: "Task list for URLkit v3, part 5 (personal history)"
---

# Tasks: Versión 3 de URLkit, quinta parte — historial personal

**Input**: Design documents from `/specs/007-analysis-history/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUIDOS. El Principio VI exige pruebas primero, pruebas de contrato e integración
contra los servicios reales, y pruebas de extremo a extremo de los flujos principales de la interfaz.
Escribe cada prueba, comprueba que falla y solo entonces implementa.

**Organization**: las tareas se agrupan por historia de usuario, para poder implementar y probar
cada una por separado.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (ficheros distintos, sin dependencias pendientes)
- **[Story]**: historia de usuario a la que pertenece (US1–US3)
- Cada descripción incluye la ruta exacta del fichero

## Path Conventions

Es el monorepo de las features 001–006 (ver [plan.md](./plan.md), "Source Code"). Las rutas son
relativas a la raíz del repositorio. Los identificadores de tarea son de esta feature: `T001` aquí
no es el de otra; cuando se cita otra se escribe "006/T*nnn*".

Los identificadores son definitivos. Si más adelante hace falta una tarea nueva, lleva sufijo de
letra (`T012a`) y no se renumera nada (`CLAUDE.md`).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: precisar la 006, medir el tamaño de entrada y abrir el único camino a la sesión

- [X] T001 Update `specs/006-user-accounts/spec.md`, **before any code**, editing only these sentences (007 plan, «Cambios en la 006»): FR-052 becomes «Las páginas de las herramientas MUST NOT enviar ni recibir cookies ni identificadores, con sesión o sin ella, salvo la petición de guardar en el historial que la persona acaba de confirmar (007, FR-002), que lleva la sesión solo a la cuenta»; SC-003 gains «salvo esa petición». Add a line to its Clarifications: «2026-11-24: FR-052 y SC-003 precisados por la 007». Do not touch anything else
- [X] T002 [P] Measure the largest result of the 002 reference sets (research R5): run `node apps/api/scripts/reference-check.ts` (or a one-off script in the scratchpad, not in the repository) against `pnpm dev` for Security Analysis, HTTP Headers and Metadata, record the byte length of the largest `{ input, result }` serialized as JSON. Write the figure and the verdict in a new `specs/007-analysis-history/validation/entry-size.md`: if it is above 128 KB (half of `maxEntryBytes` 262 144), raise `maxEntryBytes` in T006 and say so there before continuing
  - Done as: the largest entry is 11 003 B (HTTP Headers, `https://en.wikipedia.org/wiki/URL`), 4 % of 262 144: `maxEntryBytes` stays. Detail in `validation/entry-size.md`.
- [X] T003 [P] Change `.dependency-cruiser.cjs` (research R2): rule `account-session-only-in-account-islands` also admits `apps/web/src/lib/history-save.ts` as an importer; new rule `history-save-only-in-save-button`: `apps/web/src/lib/history-save.ts` may only be imported by `apps/web/src/components/SaveToHistory.vue`. Add seeded violations in `tooling/boundaries/fixtures/` (a tool island importing `history-save.ts`, and one importing `account-session.ts`) checked by `tooling/boundaries/boundaries.test.ts`. Run `pnpm boundaries`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: tabla, almacén, planes, contrato y resultados extraídos

**⚠️ CRITICAL**: ninguna historia puede empezar hasta terminar esta fase

- [X] T004 Extend `apps/api/tests/integration/db.test.ts`: migrating up creates `history_entries` with exactly the columns of [data-model.md](./data-model.md): `id uuid` primary key; `account_id uuid` not null, foreign key to `accounts.id` with `ON DELETE CASCADE`; `tool text` not null and limited to the ten `ToolId` values; `domain text` nullable; `primary_url text` not null; `input jsonb` not null; `result jsonb` not null; `size_bytes integer` not null and > 0; `saved_at timestamptz` not null. Indexes `(account_id, saved_at desc, id)`, `(account_id, domain)` and `(account_id, tool)`. Migrating down drops it and leaves the 0001–0003 tables intact
  - Done as: `input` and `result` are `json`, not `jsonb`, so the key order of the tool's response is kept, like `batch_items.result` (005); data-model.md and research R4 corrected. `saved_at` defaults to `now()`; the service sets it.
- [X] T005 Write `apps/api/src/db/migrations/0004-history.ts` with `up` and `down`, register it in `apps/api/src/db/migrate.ts` and add the table to `apps/api/src/db/schema.ts` (makes T004 pass)
- [X] T006 [P] Extend `apps/api/tests/unit/plans.test.ts` and then `apps/api/src/quota/plans.json`, `plans.schema.json`, `plans.ts` and `types.ts` (research R5, data-model.md «Planes»): optional section `history` with `maxEntries` and `maxEntryBytes`, both positive integers; `trial` 1 000 and 262 144; `organization` 10 000 and 262 144; `anonymous` without it, and a plan without it has no history, with no fallback to `anonymous`. New bucket `history-save`: 60 per hour in `trial`, 300 in `organization`. `historyLimitsFor(plan)` returns the section or `null`. Update the `$comment` of `plans.json`
- [X] T007 [P] Add `TOOL_RESULTS` to `packages/contracts/src/v1/batches.ts`, next to `TOOL_REQUESTS`, mapping each tool to the 200 schema of its endpoint (`CleanResultSchema`, `ParsedUrlSchema`, `RedirectChainSchema`, `UrlComparisonSchema`, `ExplanationSchema`, `HeadersAnalysisSchema`, `PageMetadataSchema`, `TlsAnalysisSchema`, `DnsLookupSchema`, `SecurityReviewSchema`), with a test in `packages/contracts/tests/` that each entry is the schema the route of that tool declares for 200. The batch contract does not change
- [X] T008 Write `packages/contracts/src/v1/history.ts` with `HistorySaveRequest` (`{ id: uuid, tool, input, result }`, `input` and `result` discriminated by `tool` through `TOOL_REQUESTS` and `TOOL_RESULTS`), `HistoryEntrySchema`, `HistoryEntrySummarySchema`, `HistoryListQuery` (`tool`, `domain`, `from`, `to`, `cursor`, `limit` 1–100 default 50), `HistoryListSchema` (`items`, `nextCursor?`, `total`, `max`), `HistoryExportSchema` and `HistoryDeleteAllRequest` (`{ confirm: 'delete-all' }`), exactly as [contracts/api-history.md](./contracts/api-history.md). Add the codes `history.full`, `history.entry-too-large`, `history.id-conflict`, `history.not-found` and `history.unavailable` to `packages/contracts/src/errors.ts`, and the six operations, tag `account`, security `accountSession`, to `packages/contracts/src/openapi.ts` (depends on T007)
  - Done as: `domain` accepts a URL or a domain; `confirm` of `HistoryDeleteAllRequest` is any short string, so a wrong one is `account.confirm-mismatch`, not `request.invalid`. Contract version 1.5.0; `divergence.test.ts` gains the designed operations of contracts/api-history.md.
- [X] T009 Regenerate `packages/contracts/openapi.json` and run `pnpm --filter @urlkit/sdk generate`; the SDK coverage test still asks for no method, since the tag is `account` (depends on T008)
- [X] T010 [P] Write `apps/api/tests/history-store-behaviour.ts`, the behaviour every `HistoryStore` must have, like `account-store-behaviour.ts`: insert and read back an entry unchanged; list newest first with a stable cursor over `(saved_at, id)`; filter by tool, domain and inclusive dates; `count()`; `insertWithin(max)` refuses when the account already has `max` entries; an existing `id` in the same account returns the stored entry, in another account reports a conflict; delete one, delete all (returns how many); entries of another account are never returned. Run it against `MemoryHistoryStore` in `apps/api/tests/unit/memory-history-store.test.ts`
  - Done as: the filter takes `from` (included) and `before` (excluded) dates; the service turns the inclusive days of the contract into them. The behaviour also checks that the key order of a result is kept.
- [X] T011 Write `apps/api/src/history/store.ts` with the `HistoryStore` interface and `MemoryHistoryStore` (makes T010 pass on memory)
- [X] T012 Write `apps/api/src/db/history-store.ts`, `HistoryStore` on PostgreSQL: `insertWithin(max)` locks the account row with `SELECT … FOR UPDATE`, counts and inserts in one transaction (research R5). Run the behaviour of T010 against it in `apps/api/tests/integration/history-store.test.ts`, plus: two concurrent saves with one free slot, only one succeeds (depends on T005 and T011)
- [X] T013 Extract the result markup of each tool island into `apps/web/src/results/<Tool>Result.vue` (`CleanResult`, `ParseResult`, `InspectResult`, `DiffResult`, `ExplainResult`, `HeadersResult`, `MetadataResult`, `TlsResult`, `DnsResult`, `SecurityResult`), with props `result` (the 200 shape of that tool) and `lang`, and use them from the ten islands in `apps/web/src/islands/` (research R3). The markup moves unchanged: input, options, «Copiar enlace» and «Enviar a» stay in the island when they act on the input. The ten tool e2e specs in `apps/web/tests/e2e/` pass without changes, and `pnpm size` shows no page heavier than before (SC-006)
  - Done as: the components take `interactive` (Smart Cleaner's keep and max preview, URL Parser's editing, DNS's alternative name) and emit `track` for the island to measure, so a history entry sends no metrics. The ten tool e2e specs pass unchanged (98 tests). Smart Cleaner grows from 123,55 KB to 123,87 KB (+0,32 KB, the cost of a separate component); no other page passes 123 KB.

**Checkpoint**: tabla, almacenes, planes, contrato y SDK listos; las herramientas, idénticas.

---

## Phase 3: User Story 1 - Guardar un análisis y verlo en la cuenta (Priority: P1) 🎯 MVP

**Goal**: con sesión, guardar con dos acciones el resultado de cualquiera de las diez herramientas, y
verlo en la lista del historial. Sin pulsar «Guardar», nada sale de la página.

**Independent Test**: quickstart, escenarios 1–7.

### Tests for User Story 1 ⚠️

> **Escribe estas pruebas primero y comprueba que fallan**

- [X] T014 [P] [US1] Write `apps/api/tests/unit/history/service.test.ts` for saving, with `MemoryHistoryStore`, `MemoryAccountStore` and an injected clock, in the order of data-model.md «Reglas de validación al guardar»: an inactive organization is refused (`account.organization-inactive`); a plan without `history` is `history.unavailable`; an unknown tool or an `input`/`result` that fails `TOOL_REQUESTS`/`TOOL_RESULTS` is `request.invalid`; `size_bytes` is the UTF-8 byte length of `JSON.stringify({ input, result })` and above `maxEntryBytes` is `history.entry-too-large` with `max`, never truncated; a repeated `id` in the same account returns the stored entry and creates nothing; in another account, `history.id-conflict`; with `maxEntries` reached, `history.full` with `max` and nothing deleted. `domain` is `analyzeHost(primaryUrl).registrable`, or its `ascii` host when that is `null`, or `null` when the URL does not parse; `primaryUrl` is `url`, `a` in diff and `target` in tls and dns
- [X] T015 [P] [US1] Write `apps/api/tests/contract/history-save.test.ts`, every response validated against `packages/contracts/openapi.json`: `POST /v1/account/history` (201, 200 on a repeated `id`, 400, 403 both codes, 409 both codes, 413, 429 `history-save`) and `GET /v1/account/history` (200 with `items`, `nextCursor`, `total` and `max`; 400 on a bad cursor); 401 `auth.missing` without a session and `auth.invalid` with an API key (FR-015); for each of the ten tools, the 200 response of its own endpoint saves with 201. The tool contract tests and `anonymous-unchanged.test.ts` stay unchanged
- [X] T016 [P] [US1] Extend `apps/api/tests/integration/privacy.test.ts` and `observability.test.ts` (research R9): saving entries whose URL carries a marker (`https://marca-007.example/?token=secreto`), also when validation fails and when the entry is too large, leaves neither marker in logs, traces nor the error scrubber; traces carry at most the tool and the registrable domain (FR-031, SC-005)
- [X] T017 [P] [US1] Write `apps/web/tests/e2e/history-save.spec.ts` with `/v1/account/*` mocked through `page.route`: on each of the ten tool pages, with a stored session, «Guardar en el historial» shows the inline notice (for clean, parse, diff and explain, also that the URL will leave the browser), «Confirmar» sends one `POST /v1/account/history` with `Authorization`, the right `tool`, `input` and `result`, and the page shows it saved with the result still on screen; «Cancelar» sends nothing; a double click on «Confirmar» sends one request with one `id`; without a session, «Confirmar» shows the sign-in message with a link that opens in a new tab; `history.full`, `history.entry-too-large`, `account.organization-inactive` and `503 account.unavailable` show their texts; the button passes `expectAccessible()` at desktop and 320 px, es and en
  - Done as: the six network tools answer with the responses of their own specs, copied (not imported, which would run those tests twice) into `apps/web/tests/e2e/tool-results.ts`. 34 tests, desktop and 320 px.
- [X] T018 [P] [US1] Extend `apps/web/tests/e2e/privacy.spec.ts` (SC-002): the 006 test «tool pages never send Authorization nor read the session» keeps holding for every request **until «Confirmar» is pressed**, including after pressing «Guardar» and «Cancelar»; `Storage.prototype.getItem` is never called with the session key before confirming, and `lib/history-save` is not loaded before confirming; after confirming, the only request with `Authorization` is the `POST /v1/account/history`. No page sets a cookie
  - Done as: a new test next to the 006 one, which still holds unchanged: opening the notice and cancelling reads no session and loads no `history-save` chunk; after «Confirmar» the only request with `Authorization` is `POST /v1/account/history`.

### Implementation for User Story 1

- [X] T019 [US1] Write the saving and listing part of `apps/api/src/history/service.ts`: `save()` and `list()` (makes T014 pass). The domain comes from `analyzeHost` of `@urlkit/core`; the service holds no URL rule of its own
- [X] T020 [US1] Write `apps/api/src/routes/v1/history.ts` with `POST` and `GET /v1/account/history`, each reading as validate, identify (the session, through `identifyAccount()` of `routes/v1/account.ts`, moved to `routes/v1/shared.ts` if both files need it), limit (`history-save` to save, `account` to list), invoke, measure, respond. Limit the body of the `POST` to the largest `maxEntryBytes` of all plans plus 16 KB. In `apps/api/src/app.ts`, `historyStore` in `AppDeps` (null when accounts are disabled, answering `503 account.unavailable`) and the routes registered under the CORS of `/v1/account/*` (makes T015 and T016 pass)
  - Done as: `accountAccess()` exported from `routes/v1/account.ts` (session identification, limits, 503s), shared by both route files. The route stores the raw body after validating it, so key order is kept. `GET /export` is a plain Hono route registered before `/{id}`, streamed. A body above the largest `maxEntryBytes` + 16 KB is `400 request.too-large` from the body limit. All six operations are implemented here; T027 and T035 only need their tests and the web.
- [X] T021 [P] [US1] Write `apps/web/src/lib/history-save.ts`: `saveToHistory({ id, tool, input, result })` reads the token through `account-session.ts` **only when called**, posts to `/v1/account/history` with `accountFetch` semantics (`credentials: 'omit'`, `referrerPolicy: 'no-referrer'`) and returns ok, the error code with its params, `no-session` or `network`. No top-level read of `localStorage`
- [X] T022 [US1] Write `apps/web/src/components/SaveToHistory.vue` (research R2): props `tool`, `input`, `result`, `lang`; «Guardar en el historial» opens the inline notice (texts `ui.history.save.*`, with the extra sentence for the four local tools) with «Confirmar» and «Cancelar»; on «Confirmar», generates the `id` with `crypto.randomUUID()` once per result, imports `../lib/history-save.ts` dynamically and shows saving, saved, the sign-in message (link to `/<lang>/account/sign-in` with `target="_blank"`) or the error text. No modal, no focus trap, keyboard reachable, live region for the outcome (FR-040, FR-041)
  - Done as: component in `apps/web/src/components/`; after saving, a «Ver el historial» link; a refused save offers «Volver a intentarlo» with the same id.
- [X] T023 [US1] Add `SaveToHistory` below the result of the ten islands in `apps/web/src/islands/`, passing the input the tool ran with and its 200 result; it does not render while there is no result or there is an input error (FR-005). Texts in `packages/i18n/src/{es,en}.json` (`ui.history.*`), including the web's wording of each `history.*` code (makes T017 and T018 pass)
  - Done as: the network islands keep `ran`, the input the shown result came from, so editing the field after the analysis does not change what is saved. The per-page JS grows about 4 KB (the button and the new texts of the catalog): Smart Cleaner, the heaviest, 127,9 KB of 150; the history page 52,3 KB. `history-save` is its own chunk, loaded on «Confirmar».
- [X] T024 [US1] Write `apps/web/src/pages/[lang]/account/history.astro` and `apps/web/src/islands/HistoryIsland.vue` with the list: newest first, each row with the tool name, the registrable domain, the date in the page language and `primaryUrl` as escaped text (never a link); «Cargar más» with `nextCursor`; `total` of `max`; without a session, the sign-in screen of the account pages. In `apps/web/src/islands/AccountIsland.vue`, a «Historial» link with the count. Extend `apps/web/tests/e2e/history.spec.ts` (new) with the list and `expectAccessible()` at desktop and 320 px, es and en
  - Done as: the account page shows a «Historial» section with the link and «{total} de {max} entradas guardadas» (from `GET /v1/account/history?limit=1`). `pnpm boundaries` admits `HistoryIsland.vue` among the account islands. Full e2e: 206 passed. In the first full `pnpm test` run, `admin-cli`, `db` and `usage` failed with DATABASE_URL under the load of both suites at once; they pass alone and in two later full runs.

**Checkpoint**: escenarios 1–7 del quickstart; las pruebas de las herramientas y de la 006 siguen en
verde, salvo la de privacidad que T018 precisa (SC-006).

---

## Phase 4: User Story 2 - Volver a consultar un análisis guardado (Priority: P2)

**Goal**: abrir una entrada y verla como se mostró al guardarla, en el idioma actual, y volver a
analizar sin tocarla.

**Independent Test**: quickstart, escenarios 8–11.

### Tests for User Story 2 ⚠️

- [X] T025 [P] [US2] Write `apps/api/tests/contract/history-read.test.ts`: `GET /v1/account/history/{id}` returns 200 `HistoryEntry` and 404 `history.not-found` for an unknown id and for an id of another account, with the same body; for each of the ten tools, the entry read back has `input` and `result` deep-equal to what was saved (SC-003); after replacing the injected catalog with one of another `catalogVersion`, the entry still returns the saved `catalogVersion` and result (reading never re-runs the tool, FR-011)
  - Done as: it passed on the first run, never seen red: `GET /v1/account/history/{id}` was already written with the rest of the routes in T020. It checks the result text byte for byte (key order included), and the catalog change with a second API over the same stores.
- [X] T026 [P] [US2] Extend `apps/web/tests/e2e/history.spec.ts`: opening `#e=<id>` on `/es/account/history` loads only that tool's result component and renders the same text as the tool page does for that result, with the date, the options and `catalogVersion`; the same entry on `/en/account/history` renders in English; «Volver a analizar» goes to `toolHref(lang, tool, input)` and sends no request with the URL when opening; a saved `javascript:alert(1)` and a homograph show as text, no active link (FR-014)
  - Done as: the entry is checked against the texts Security Analysis shows for the same result (its severity headings and the not-checked summary), not against a capture of the tool page. A cross-origin request with a session also has its CORS preflight, so the test counts only the GETs.

### Implementation for User Story 2

- [X] T027 [US2] Add `get()` to `apps/api/src/history/service.ts` and `GET /v1/account/history/{id}` to `apps/api/src/routes/v1/history.ts`, counting in `account` (makes T025 pass)
  - Done as: no code: `get()` and the route came with T019 and T020; T025 covers them.
- [X] T028 [US2] In `apps/web/src/islands/HistoryIsland.vue`, the open entry: read `#e=<id>` from the fragment, load the entry, import `../results/<Tool>Result.vue` dynamically for its tool only, and show it with the date, the options and the versions the result declares; «Volver a analizar» is a plain link to `toolHref(lang, tool, input)` from `apps/web/src/lib/share.ts`; back to the list keeps the filters (makes T026 pass)
  - Done as: Base.astro reloads the page on a fragment that names no element (002, pre-test of 2026-11-17), so `#e=<id>` opens the entry from onMounted after that reload; the island listens to `hashchange` only for the empty fragment («Volver al historial»). The history page measures 119,3 KB with `pnpm size`, which follows the dynamic imports of the ten result components; the tool pages, up to 130,5 KB (Smart Cleaner), with the new texts of the catalog.

**Checkpoint**: escenarios 8–11 del quickstart.

---

## Phase 5: User Story 3 - Buscar, descargar y borrar (Priority: P3)

**Goal**: filtrar, descargar todo, borrar una entrada o todas; el historial se va con la cuenta.

**Independent Test**: quickstart, escenarios 12–18 y las comprobaciones de privacidad.

### Tests for User Story 3 ⚠️

- [X] T029 [P] [US3] Extend `apps/api/tests/unit/history/service.test.ts`: the `domain` filter normalizes its input with `analyzeHost`, so `Example.COM`, `https://www.example.com/x` and `example.com` find the same entries; `from` and `to` are inclusive; `export()` yields every entry oldest first; `deleteAll()` needs `confirm: 'delete-all'` and returns how many it deleted; an inactive organization can still list, read, export and delete (FR-008)
  - Done as: passed on the first run, never seen red: filters, export and deletion were written with the service in T019.
- [X] T030 [P] [US3] Write `apps/api/tests/contract/history-manage.test.ts`: the list with each filter; `GET /v1/account/history/export` (200 `application/json`, `Content-Disposition: attachment; filename="urlkit-history-<fecha>.json"`, body valid against `HistoryExportSchema`); `DELETE /v1/account/history/{id}` (204, 404); `DELETE /v1/account/history` (200 `{ deleted }`, 400 `account.confirm-mismatch`)
  - Done as: passed on the first run too, for the same reason (the routes came with T020).
- [X] T031 [P] [US3] Write `apps/api/tests/integration/history-deletion.test.ts` (SC-004): with entries carrying a marker URL, after deleting one, all, the account (006 `DELETE /v1/account`) and the account by inactivity (006 `inactivity.ts` with an injected clock), the marker is in no column of any table of the schema; export of 1 000 entries of 200 KB does not hold them all in memory at once (it reads in pages)
  - Done as: the memory claim is checked as paging: 450 entries come back in order through pages of 200, rather than measuring memory with 200 MB of entries. The inactivity sweep needs its warning first (006, FR-042), so the test runs it on both dates.
- [X] T032 [P] [US3] Extend `apps/api/tests/integration/backup.test.ts` (research R8): `history_entries` travels in the dump and is restored; `batches` and `batch_items` still do not
  - Done as: run with `PG_TOOLS="docker compose exec -T postgres"` and `PG_TOOLS_HOST=localhost:5432`; the restored entry keeps its key order.
- [X] T033 [P] [US3] Extend `apps/api/tests/integration/admin-cli.test.ts`: `account list` shows a `history` column with each account's count and no URL, input or result (FR-030)
- [X] T034 [P] [US3] Extend `apps/web/tests/e2e/history.spec.ts`: filters by tool, domain and dates; «Descargar» downloads the export; deleting one entry and deleting all (with its confirmation, inline, not a modal) update the list; all of it passes `expectAccessible()`
  - Done as: the filters are kept in sessionStorage, for the tab only, because opening an entry reloads the page (Base.astro). Deleting one entry and the whole history are inline confirmations, no modal.

### Implementation for User Story 3

- [X] T035 [US3] Add the filters, `export()`, `delete()` and `deleteAll()` to `apps/api/src/history/service.ts`, and `GET /v1/account/history/export` (written in parts from a cursor, one `account` use), `DELETE /v1/account/history/{id}` and `DELETE /v1/account/history` to `apps/api/src/routes/v1/history.ts` (makes T029, T030 and T031 pass)
  - Done as: no code: the filters, `export()`, `delete()`, `deleteAll()` and their routes came with T019 and T020.
- [X] T036 [US3] Add the `history` column to `account list` in `apps/api/src/admin/cli.ts`, through a `count()` of the store (makes T033 pass)
  - Done as: `CliDeps` gains `history` (only `count`); the text line ends in «historial N». The JSON has `history: N`.
- [X] T037 [US3] Add the filters, «Descargar», «Borrar» per entry and «Borrar todo el historial» to `apps/web/src/islands/HistoryIsland.vue`, texts in `packages/i18n/src/{es,en}.json` (makes T034 pass)
  - Done as: the download fetches `/v1/account/history/export` with the session and saves it from a Blob, since a plain link cannot send `Authorization`. Full e2e: 222 passed. Smart Cleaner 132,1 KB and the history page 122,3 KB, with the new texts.

**Checkpoint**: escenarios 12–18 y las comprobaciones de privacidad del quickstart.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: privacidad, operación, documentación y validación

- [X] T038 [P] Update `docs/privacidad.md`, **before the history opens to the public** (FR-033):
  - a section on the history: what is stored (the tool, the URL, the options, the result and its versions, the date; never the IP or the browser), that only a confirmed «Guardar» stores anything, for how long (until deleted, with the account, or 24 months without use), who can see it (only the account; the operator only the count), how to download it and how to delete one entry or all;
  - «Qué no se guarda nunca»: the history is the second exception after batches, the one the person asks for;
  - the check «en las páginas de las herramientas no verás ninguna cabecera `Authorization`» gains «salvo al confirmar un guardado, y solo hacia `/v1/account/history`»;
  - backups now include the history, 30 days at most;
  - the row in «Qué cambiará en las próximas versiones» and the header date
  - Done as: a «Historial» section, the summary sentence at the top, «Qué no se guarda nunca», the cookies section (the save exception and the filters in `sessionStorage`), the batch section («uno de los dos casos»), «Cómo verificarlo» and the versions list. Header date 2026-11-26.
- [X] T039 [P] Update `infrastructure/README.md`, «Copias de seguridad» (research R8): the dump includes `history_entries` and their URLs, no longer «ninguna URL»; the 30-day limit also covers what was deleted from a history; recommend encrypting copies kept off the server, without imposing a tool
  - Done as: also the CLI line of `account list` (with the history count). The copies are now to be encrypted before leaving the server, with whatever tool the operator prefers.
- [X] T040 [P] Add `/es/account/history/` to `apps/web/lighthouserc.json` and check `pnpm size` per page (SC-008): no tool page above 150 KB with the button, and the history page within it
  - Done as: `pnpm size` per page: Smart Cleaner 132,1 KB (the new texts of the catalog), the history page 122,3 KB. `pnpm lhci`: no failed assertion; LCP warnings (level `warn`) on tool pages that change between runs, none on the history page; not compared with `main` (`validation/quality-gates.md`).
- [X] T041 [P] Update `apps/web/src/pages/[lang]/api.astro`: the history operations are part of the web's own API (sessions, not keys), and the `trial` and `organization` history limits
  - Done as: `HISTORY_LIMITS` in `apps/web/src/lib/api-limits.ts`, a copy of plans.json checked by `api-limits.test.ts`, like the other limits.
- [X] T042 [P] Write `specs/007-analysis-history/validation/usability.md` with the SC-007 protocol (≥ 9 of 10 participants find a saved analysis among at least 20 entries and reopen it in under 1 minute, without help), its seeded history and a rehearsal without participants, like `specs/006-user-accounts/validation/usability.md`. Add it to the group B day in `specs/002-v2-network-analysis/validation/session-day.md`
  - Done as: the seeding is a new script, `apps/api/scripts/seed-history.ts`, that uses only the public API and Mailpit. The rehearsal ran against the `selfhosted` API rebuilt with the 007 (its account deleted afterwards). In the session day the group A block grows from 35 to 40 minutes.
- [X] T043 Update `CLAUDE.md`, editing only the affected sentences: the v3 part 5 state; `history_entries` is the second table with URLs, kept until deleted and included in backups; tool pages send the session only on a confirmed save (`SaveToHistory.vue` → `history-save.ts`); «Historial» leaves the list of things that do not exist yet
- [X] T044 Run `pnpm lint`, `pnpm typecheck`, `pnpm boundaries`, `pnpm test` (with `DATABASE_URL`, `REDIS_URL`, `SMTP_URL`, `MAILPIT_URL` and `PG_TOOLS`), `pnpm test:e2e`, `pnpm build`, `pnpm size` and `pnpm lhci`, and fix any failure. Confirm `packages/core` and `packages/sdk/src/` (outside `generated/`) have no new code. Record the run in `specs/007-analysis-history/validation/quality-gates.md`
  - Done as: all green (`validation/quality-gates.md`). The `selfhosted` image was rebuilt with the 007 for `check-selfhosted.sh` and T045; recreating it once also recreated PostgreSQL without `POSTGRES_PORT=5433`, which failed to bind until it was brought up again with the right port. No data lost.
- [X] T045 Run the [quickstart.md](./quickstart.md) scenarios 1–18 and its privacy checks against `pnpm dev` with Mailpit, and time a save, a list and an open with 1 000 entries in the account (p95 under 200 ms). Record the results in `specs/007-analysis-history/validation/quickstart.md`

---
  - Done as: scenarios 1–18 and the privacy checks against the rebuilt `selfhosted` API and the dev web; those that need a changed `plans.json` or no session are covered by the e2e and contract tests, as the record says. p95 with 979 entries: list 15,0 ms, open 9,6 ms, save 15,5 ms. Test accounts deleted; `history_entries` left empty.

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies. T001 goes first: the 006 is amended before any code
- **Foundational (Phase 2)**: depends on Setup (T003 before T021, T002 before T006) and BLOCKS all
  user stories
- **US1 (Phase 3)**: depends on Foundational
- **US2 (Phase 4)**: depends on US1 (it needs saved entries and the history page)
- **US3 (Phase 5)**: depends on US1; independent of US2 except that both edit `service.ts`,
  `history.ts` and `HistoryIsland.vue`
- **Polish (Phase 6)**: depends on the stories it covers. T044–T045 come last

### Within Each User Story

- Tests first and failing → service → routes → web
- The tool contract tests, the tool e2e specs and `anonymous-unchanged.test.ts` stay green at every
  checkpoint (SC-006)

### Within Foundational

- T004 → T005 (migration); T010 → T011 → T012 (stores, T012 also after T005)
- T007 → T008 → T009 (contract, then SDK)
- T006 (plans) and T013 (results extraction), in parallel with the chains above

### Parallel Opportunities

- Setup: T002 and T003 in parallel, after T001
- Foundational: the chains above in parallel
- US1: tests T014–T018 in parallel; then T019 → T020 and, in parallel, T021 → T022 → T023; T024
  after T020
- US2: T025 and T026 in parallel
- US3: T029–T034 in parallel
- Polish: T038–T042 in parallel

## Parallel Example: User Story 1

```bash
# Todas las pruebas de la US1 a la vez (fallan hasta implementar):
T014 apps/api/tests/unit/history/service.test.ts
T015 apps/api/tests/contract/history-save.test.ts
T016 privacy.test.ts y observability.test.ts
T017 apps/web/tests/e2e/history-save.spec.ts
T018 apps/web/tests/e2e/privacy.spec.ts

# Después, en paralelo:
T019 apps/api/src/history/service.ts → T020 apps/api/src/routes/v1/history.ts
T021 apps/web/src/lib/history-save.ts → T022 SaveToHistory.vue → T023 las diez islas
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Fases 1 y 2.
2. Fase 3 (US1).
3. **Parar y validar**: escenarios 1–7 del quickstart. Se guarda y se ve la lista; abrir una entrada
   llega con la US2.

### Incremental Delivery

1. Base → US1 → validar (guardar sin que nada salga antes de confirmar).
2. US2 → validar (la entrada, como se vio).
3. US3 → validar (filtros, descarga, borrado y cascada). Solo entonces se abre el historial al
   público, después de T038 (privacidad) y T039 (copias).

### Notes

- [P] = ficheros distintos, sin dependencias pendientes.
- Ninguna tarea cambia `packages/core`: el historial no conoce el núcleo más allá de `analyzeHost`.
- Tú no commiteas (`CLAUDE.md`): al terminar cada tarea, deja el árbol listo y enumera los ficheros.
