---

description: "Task list for URLkit v3, part 6 (reports)"
---

# Tasks: Versión 3 de URLkit, sexta parte — informes

**Input**: Design documents from `/specs/008-analysis-reports/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUIDOS. El Principio VI exige pruebas primero, pruebas de contrato e integración
contra los servicios reales, y pruebas de extremo a extremo de los flujos principales de la interfaz.
Escribe cada prueba, comprueba que falla y solo entonces implementa.

**Organization**: las tareas se agrupan por historia de usuario, para poder implementar y probar
cada una por separado.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (ficheros distintos, sin dependencias pendientes)
- **[Story]**: historia de usuario a la que pertenece (US1–US2)
- Cada descripción incluye la ruta exacta del fichero

## Path Conventions

Es el monorepo de las features 001–007 (ver [plan.md](./plan.md), "Source Code"). Las rutas son
relativas a la raíz del repositorio. Los identificadores de tarea son de esta feature: `T001` aquí
no es el de otra; cuando se cita otra se escribe "007/T*nnn*".

Los identificadores son definitivos. Si más adelante hace falta una tarea nueva, lleva sufijo de
letra (`T012a`) y no se renumera nada (`CLAUDE.md`).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: los vectores hostiles, como datos, antes de cualquier código

- [X] T001 Write `apps/api/tests/fixtures/report-vectors.json` (research R12, SC-005): a list of `{ id, field, value }` hostile values, each to be placed in a result field that reaches a report cell: formulas (`=HYPERLINK("http://x")`, `+1`, `-1+1`, `@SUM(A1)`, a leading tab, a leading `\r`), HTML (`<script>alert(1)</script>`, `<img src=x onerror=alert(1)>`, `"><b>x</b>`, `</td></tr></table>`), schemes (`javascript:alert(1)`, `data:text/html,<b>x</b>`), a homograph host (`xn--80ak6aa92e.com` and its Unicode form), and text with `"`, `,`, `;`, CRLF and a NUL. Add a short `$comment` saying what each group checks and that both writers must neutralize every one

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: contrato, planes, filas y resumen, y los dos escritores

**⚠️ CRITICAL**: ninguna historia puede empezar hasta terminar esta fase

- [X] T002 [P] Extend `apps/api/tests/unit/plans.test.ts` and then `apps/api/src/quota/plans.json`, `plans.schema.json`, `plans.ts` and `types.ts` (research R7, data-model.md «Plan»): optional section `report` with `maxEntries`, a positive integer; `trial` 1 000, `organization` 10 000, `anonymous` without it, and a plan without it has no reports, with no fallback. New bucket `reports`: 30 per hour in `trial`, `organization` and `anonymous` (the last only as the default). `reportLimitsFor(plan)` returns the section or `null`; `limitsOf` excludes it, like `history`. Update the `$comment` of `plans.json`. Update the tests that list buckets (`apps/api/tests/integration/quota.test.ts`, `apps/web/tests/unit/api-limits.test.ts`), as 007 did for `history-save`
- [X] T003 [P] Write `packages/contracts/src/v1/reports.ts` (contracts/api-reports.md): `ReportFormatSchema` (`html` \| `csv`), `HistoryReportQuery` (`format`, `lang` required, and the filters of `HistoryListQuery` without `cursor` and `limit`), `BatchReportQuery` (`format` required, `lang` optional), `REPORT_FORMAT_VERSION = '1.0.0'`. Add `report.empty`, `report.too-many-entries`, `report.unavailable` and `batch.not-finished` to `packages/contracts/src/errors.ts` with their statuses, and their texts in `packages/i18n/src/es.json` and `en.json`. Add the two operations to `packages/contracts/src/openapi.ts` (tags `account` and `batches`, securities `accountSession` and `apiKey`), with `text/html` and `text/csv` 200 responses, the headers `Content-Disposition`, `Cache-Control`, `URLkit-Report-Format` and `RateLimit-*`, and every error of the contract; bump the contract version (MINOR), regenerate `packages/contracts/openapi.json` and add the designed operations to `packages/contracts/tests/divergence.test.ts`
  - Done as: the four codes have no text in the main catalog, like the 007 codes: the web maps them to its own `ui.history.report.*` texts. The document's texts live in a catalog of their own, `packages/i18n/src/report.{es,en}.json` exported as `@urlkit/i18n/report`, so the web, which loads the main catalog in every page, does not carry them (Smart Cleaner grew 0.65 KB, not ~5). Contract version 1.6.0.
- [X] T004 Regenerate `packages/sdk/src/generated/openapi.ts` with `pnpm --filter @urlkit/sdk generate`; `packages/sdk/src/` gains no methods; its tests pass with the new `CONTRACT_VERSION` (depends on T003)
- [X] T005 [P] Write `apps/api/tests/unit/reports/rows.test.ts` first and see it fail (research R3, data-model.md «Fila»): for each of the ten tools, a real 200 result (built with the tool's own handler from `packages/core` or taken from the contract test inputs of `apps/api/tests/contract/history-harness.ts`) gives exactly the columns of its R3 row, as values, codes and params, never text; a test fails if `TOOL_RESULTS` has a tool without a row function; Security Analysis counts findings by severity and lists the `high` codes; Redirect Inspector reports `final`, hops, `stopReason` and `flags`; an `error` and a `skipped` batch item give a row with only the common columns
- [X] T006 Write `apps/api/src/reports/rows.ts` (makes T005 pass): one pure function per tool, `rowOf(tool, result)`, and the fixed column list of each tool with its CSV names (`clean_output`, `security_high`, …), exported for the writers and the API page. No I/O, no texts, no imports from `packages/i18n` (depends on T005)
  - Done as: columns are `{ name, kind: 'value' | 'codes' }`; a `codes` column becomes `<name>_codes` and `<name>_text` in the CSV. Redirect Inspector's stop reason is a value (`inspect_stop`), not a message, so it has no text column.
- [X] T007 [P] Write `apps/api/tests/unit/reports/summary.test.ts` first and see it fail (FR-011, FR-013): `byTool` in the fixed order of the ten; `byDomain` the ten domains with most entries (ties alphabetical) plus `others`; `byStatus` and error codes only for batches; the `highlights` of R3 for each present tool; and a property test that, for random mixes of rows, every figure equals the sum recomputed from the rows; `versions` lists the distinct `catalogVersion` values in order
- [X] T008 Write `apps/api/src/reports/summary.ts` (makes T007 pass), pure (depends on T006, T007)
- [X] T009 [P] Write `apps/api/tests/unit/presentation/report-html.test.ts` first and see it fail (research R4, contracts/api-reports.md «Documento»): the order metadata → notice → summary → table; `lang` on `<html>`; `<caption>` and `<th scope>`; the CSP `<meta>`; no `<script>`, `<a`, `<img`, `<form`, `src=` or `href=` anywhere, not even with the T001 vectors in every field; each vector appears escaped as text; the mixed-versions notice when `versions` has more than one; es and en texts from `packages/i18n` with the same codes; deprecated codes still shown with their text
- [X] T010 Write `apps/api/src/presentation/report-html.ts` (makes T009 pass): a single escape function for text, attributes only with fixed values, inline CSS with `@page` for A4 and letter, the table header repeated when printed, URLs breakable at any character (depends on T008, T009)
- [X] T011 [P] Write `apps/api/tests/unit/presentation/report-csv.test.ts` first and see it fail (research R5, contracts/api-reports.md «CSV»): BOM, CRLF, RFC 4180 quoting (parse the output back with a minimal RFC 4180 parser written in the test and compare cell by cell); the common columns, then each present tool's columns in the fixed order, then `report_source`, `report_selection`, `report_generated_at`, `report_format`; `*_codes` and `*_text` pairs; lists joined with `; `; every T001 formula vector gains a leading `'` and no cell starts with `=`, `+`, `-`, `@`, tab or CR without it
- [X] T012 Write `apps/api/src/presentation/report-csv.ts` (makes T011 pass) (depends on T008, T011)

**Checkpoint**: filas, resumen y escritores probados con las diez herramientas y los vectores; aún no
hay rutas

---

## Phase 3: User Story 1 - Informe del historial para enviarlo a alguien (Priority: P1) 🎯 MVP

**Goal**: una persona con sesión descarga el informe, en documento o CSV, de su historial filtrado

**Independent Test**: con un historial de prueba conocido, el informe de una selección filtrada
contiene exactamente esas entradas, los totales coinciden y, después, la plataforma no tiene ninguna
copia (spec, US1)

### Tests for User Story 1 ⚠️

> **NOTE: escríbelas primero y comprueba que fallan antes de implementar**

- [X] T013 [P] [US1] Extend `apps/api/tests/history-store-behaviour.ts` (run by `apps/api/tests/unit/memory-history-store.test.ts` and `apps/api/tests/integration/history-store.test.ts`) with `select(accountId, filter, onEntry)` (data-model.md «Cambios en los almacenes»): it returns `{ total }` first and calls `onEntry` only if the caller accepts that total; same filters and order as `list`; on PostgreSQL, an entry deleted from another connection while `select` runs is either wholly in or wholly out, and the total matches what was read
  - Done as: `select(accountId, filter, max, onEntry, pageSize?)` returns `{ total }` and reads entries only if `0 < total <= max`. The list's filter normalization moved to `selectionOf()` in `history/service.ts`, used by the list and the report.
- [X] T014 [P] [US1] Write `apps/api/tests/unit/reports/service.test.ts` for the history source (research R6): `report.empty` on an empty selection; `report.too-many-entries` with `max` and `count` when `total` exceeds `report.maxEntries`, without reading entries; `report.unavailable` for a plan without `report`; works with the organization deactivated; rows in the list order (newest first); the report carries `source`, `selection`, `generatedAt` from the injected clock, `count`, `format` and `versions`; the history store is never written
- [X] T015 [P] [US1] Write `apps/api/tests/contract/history-report.test.ts` with the history harness (`apps/api/tests/contract/history-harness.ts`), one saved entry per tool (contracts/api-reports.md): 200 `text/html` and `text/csv` with `Content-Disposition` (`urlkit-history-report-<date>`), `Cache-Control: no-store`, `URLkit-Report-Format: 1.0.0`, CSP `sandbox` on html and the `RateLimit-*` headers; filters `tool`, `domain` (also a URL, normalized), `from`, `to` give exactly the entries `GET /v1/account/history` lists with the same filters; the html and the csv describe the same entries with the same data (SC-003); 400 `request.invalid` without `format` or `lang`; 401 with a `uk_` key and without session; 422 `report.empty` and `report.too-many-entries`; 429 after 30 in an hour; `GET /v1/account/history/{id}` with id `report` still is not shadowed (the report route is matched first)
- [X] T016 [P] [US1] Extend `apps/api/tests/integration/privacy.test.ts` and `apps/api/tests/integration/observability.test.ts` (FR-034, SC-006, research R9): generating history reports with marked URLs leaves no URL, domain or result in the logs; the only new event is `report.generated` with `source`, `format`, `entries` and `outcome`
- [X] T017 [P] [US1] Write `apps/api/tests/integration/report-no-copy.test.ts` against real PostgreSQL and Valkey (SC-004, research R8): count the rows of every table and list the Valkey keys, generate history reports in both formats, and check that only the limiter counters changed and the `history_entries` rows are byte-for-byte the same
- [X] T018 [P] [US1] Write `apps/web/tests/e2e/history-report.spec.ts` with `/v1/account` mocked as in 007/T010 (research R10, SC-001, SC-008): on `/es/account/history` with a filter, «Descargar informe» opens inline the format choice and the full-URL notice and sends no request yet; «Documento» + «Descargar» requests `GET /v1/account/history/report` with the list's filters, `lang=es` and the session, and saves the file; the same in `/en/…` with `lang=en`; the button is disabled with an explanation when the list is empty; at 320 px; axe passes on the page; and the downloaded document opened in the browser makes no network request and passes axe

### Implementation for User Story 1

- [X] T019 [US1] Implement `select` in `apps/api/src/history/store.ts` (memory) and `apps/api/src/db/history-store.ts` (a `REPEATABLE READ` transaction: count, then pages ordered `saved_at DESC, id DESC`) (makes T013 pass)
- [X] T020 [US1] Write `apps/api/src/reports/service.ts` with `createReportService({ history, batches, plans, now })` and `historyReport(accountId, organization, query)`: normalizes the filters as `history/service.ts` does (reuse its exported helpers, do not copy them), checks plan, empty and maximum, builds rows with `rowOf`, discards each full result after use, and returns the report of data-model.md (makes T014 pass) (depends on T008, T019)
- [X] T021 [US1] Write `apps/api/src/routes/v1/reports.ts` with `registerReports(app, deps)` and the history operation: identify the session with `accountAccess(deps)` from `routes/v1/account.ts`, limit with bucket `reports` on the account, invoke the service, write with `presentation/report-html.ts` or `report-csv.ts`, set the headers of contracts/api-reports.md and log `report.generated`. Register it in `apps/api/src/app.ts` **before** `registerHistory`, so `/v1/account/history/report` is not taken by `GET /v1/account/history/{id}` (makes T015–T017 pass) (depends on T010, T012, T020)
  - Done as: the logger's allow-list gained `source`, `format` and `entries` (fixed values and a count). The route types `lang` itself: only `presentation/` may import `packages/i18n`, types included (`pnpm boundaries`).
- [X] T022 [US1] Add «Descargar informe» to `apps/web/src/islands/HistoryIsland.vue` (research R10, contracts/api-reports.md «Web»): next to «Descargar», an inline panel with the format choice, the notice that the file holds the full URLs, «Descargar» and «Cancelar»; it uses the filters already in the list and the session the island already has, saves through a `Blob`, shows server errors with their text, and is disabled with an explanation when the list is empty. Texts `ui.history.report.*` in `packages/i18n/src/es.json` and `en.json` with the parity test (makes T018 pass) (depends on T021)
  - Done as: `accountFile()` in `lib/account-session.ts` downloads a file with the session (the island already imports that module). The account page names the `reports` bucket in its usage table (`ui.account.limits.reports`).

**Checkpoint**: la persona descarga el informe de su historial filtrado; ninguna copia queda; quickstart,
escenarios 1–10 y 15–17

---

## Phase 4: User Story 2 - Informe de un lote por la API (Priority: P2)

**Goal**: una organización con clave descarga el informe de un lote terminado o cancelado

**Independent Test**: un lote de 20 entradas con resultados y errores da un CSV de 20 filas en orden,
con un resumen que cuenta lo mismo; tras borrarse el lote, su informe es 404 (spec, US2)

### Tests for User Story 2 ⚠️

- [X] T023 [P] [US2] Extend `apps/api/tests/batch-store-behaviour.ts` (run by `apps/api/tests/unit/memory-batch-store.test.ts` and the PostgreSQL batch store integration test) with `reportItems(organizationId, id, from, limit)`: like `items()`, plus `input` (`null` for items that failed validation); null for a batch of another organization; `items()` unchanged
- [X] T024 [P] [US2] Extend `apps/api/tests/unit/reports/service.test.ts` with `batchReport(organizationId, id, query)`: `batch.not-finished` for `queued` and `running`; `batch.not-found` for another organization's or a missing batch; `report.too-many-entries` above `report.maxEntries`; rows in position order, `url` from `ITEM_FIELDS[tool][0]` of `input` (empty for invalid items), `domain` from `analyzeHost`, `at` the batch's `finishedAt`, `skipped` items as cancelled; the batch and its `expiresAt` unchanged; the store is never written
- [X] T025 [P] [US2] Extend `apps/api/tests/contract/batches.test.ts` (or a new `apps/api/tests/contract/batch-report.test.ts` with its harness) for `GET /v1/batches/{id}/report` (contracts/api-reports.md): 200 in both formats with `urlkit-batch-<id>-report.<ext>`, the same headers as the history report, `lang` optional with English by default; a completed batch of 20 with results and invalid items gives 20 rows in order whose summary matches them; a cancelled batch shows `skipped`; 409 `batch.not-finished`; 404 for another organization; 401 with a session token; 429 after 30 in an hour on the organization; `GET /v1/batches/{id}/results` unchanged
  - Done as: a new `apps/api/tests/contract/batch-report.test.ts`. An item the tool answered with an error keeps the text that was sent in `url` (only items that failed validation at creation have no input).
- [X] T026 [P] [US2] Extend `apps/api/tests/integration/report-no-copy.test.ts` and `apps/api/tests/integration/privacy.test.ts` to batch reports: no new rows or keys besides the limiter, `batches.expires_at` unchanged, no URL in the logs

### Implementation for User Story 2

- [X] T027 [US2] Implement `reportItems` in `apps/api/src/batch/store.ts` (memory) and `apps/api/src/db/batch-store.ts` (makes T023 pass)
- [X] T028 [US2] Add `batchReport` to `apps/api/src/reports/service.ts` (makes T024 pass) (depends on T027)
  - Done as: `batchReport(organizationId, planId, id)` takes the plan from the key's identity, as the limiter does, instead of looking the organization up again.
- [X] T029 [US2] Add the batch operation to `apps/api/src/routes/v1/reports.ts`, authenticated as the rest of `/v1/batches` (reuse its access helper from `routes/v1/batches.ts`), with bucket `reports` on the organization (makes T025, T026 pass) (depends on T028)

**Checkpoint**: las dos fuentes funcionan; quickstart, escenarios 11–14

---

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T030 [P] Update `docs/privacidad.md` (FR-036): a «Informes» section (they are generated on request and not stored; what they contain; the downloaded file holds the full URLs and leaves URLKit's control; history reports with the session, batch reports with the key); mention them where the history and batches sections list what can be downloaded; update the date and the versions list
- [X] T031 [P] Update `docs/arquitectura.md`: the PostgreSQL row of the stack no longer lists «informes» as stored; say that reports are generated on request and not stored (008), in that row and in the versions table
  - Done as: the PostgreSQL row now says reports are not stored, and a 1.8.1 row in the versions table. The header of the document still says «Versión 1.4.0»: it was already behind the table (1.8.0) before this change and was left as it was.
- [X] T032 [P] Update `apps/web/src/pages/[lang]/api.astro` with a paragraph on the two report operations, their formats, the limit of `reports` and the CSV columns, taken from the column lists exported by `apps/api/src/reports/rows.ts` or from `apps/web/src/lib/api-limits.ts` with its test (no hand-copied figures)
  - Done as: a «Informes» section with both operations, formats, limits from `REPORT_LIMITS` and the three error codes. The common CSV column names are written in the page; the per-tool ones are not, because the web may not import `apps/api/src` (they are in contracts/api-reports.md).
- [X] T033 [P] Write `specs/008-analysis-reports/validation/usability.md` with the SC-007 protocol (≥ 9 of 10 non-technical participants say, in under 1 minute and without help, how many entries of a 20-entry report have high-severity findings and name one): group A of `specs/002-v2-network-analysis/validation/session-day.md`, after the 007 task; the report generated from a seeded history of 20 Security Analysis entries (extend `apps/api/scripts/seed-history.ts` with an option for it, or document a second script); a rehearsal without participants. Update `session-day.md` with the new row and the block length
  - Done as: `seed-history.ts --report <file>` (one script, not two). The report is generated once before the session day, not per participant: the sites are real and the answer could change from one day to another. Rehearsed 2026-11-27: 20 entries, 4 with a high-severity finding.
- [X] T034 [P] Update `CLAUDE.md`: a paragraph «La v3, sexta parte» (reports generated on request, not stored; where rows, summary and writers live; the CSV columns are public contract; the report route is registered before the history routes), and remove «Informes» from «Lo que todavía no existe»
- [X] T035 Measure SC-002 against the rebuilt `selfhosted` profile: an account with 1 000 entries and a batch of 1 000 entries, 20 reports per source and format, p95 below 5 s. Record it in `specs/008-analysis-reports/validation/quickstart.md`
  - Done as: p95 between 127 and 257 ms. The first measurement found the document 20 times slower than the CSV (a date formatter built per row); fixed in `presentation/report-html.ts`.
- [X] T036 Run the quality gates (`pnpm lint`, `pnpm typecheck`, `pnpm boundaries`, `pnpm test` with `DATABASE_URL`, `REDIS_URL`, `SMTP_URL` and `MAILPIT_URL`, `PW_CHANNEL=chrome pnpm test:e2e`, `pnpm build`, `pnpm size`, `pnpm lhci`, `infrastructure/check-selfhosted.sh`) and record them in `specs/008-analysis-reports/validation/quality-gates.md`
- [X] T037 Run the quickstart scenarios 1–17 and record them in `specs/008-analysis-reports/validation/quickstart.md`
  - Done as: scenarios 4 (printing) and 5 (a real spreadsheet) checked only through code, not by hand; said so in `validation/quickstart.md`.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies
- **Foundational (Phase 2)**: depends on Setup (T001 before T009 and T011) and BLOCKS all user
  stories
- **US1 (Phase 3)**: depends on Foundational
- **US2 (Phase 4)**: depends on Foundational; independent of US1 except that both edit
  `reports/service.ts` and `routes/v1/reports.ts`, so do US1 first
- **Polish (Phase 5)**: depends on the stories it covers. T035–T037 come last

### Within Each User Story

- Tests first and failing → store → service → route → web
- The tool, history and batch contract tests, the e2e specs and `anonymous-unchanged.test.ts` stay
  green at every checkpoint (SC-008)

### Within Foundational

- T003 → T004 (contract, then SDK)
- T005 → T006 → T007/T008 (rows, then summary)
- T009 → T010 and T011 → T012 (writers, after T008)
- T002 (plans) in parallel with all of them

### Parallel Opportunities

- Foundational: T002, T003, T005, T007, T009 and T011 can start together (T007, T009 and T011 are
  tests; their implementations wait for T006/T008)
- US1: tests T013–T018 in parallel; then T019 → T020 → T021 → T022
- US2: tests T023–T026 in parallel; then T027 → T028 → T029
- Polish: T030–T034 in parallel

## Parallel Example: User Story 1

```bash
# Todas las pruebas de la US1 a la vez (fallan hasta implementar):
T013 apps/api/tests/history-store-behaviour.ts
T014 apps/api/tests/unit/reports/service.test.ts
T015 apps/api/tests/contract/history-report.test.ts
T016 privacy.test.ts y observability.test.ts
T017 apps/api/tests/integration/report-no-copy.test.ts
T018 apps/web/tests/e2e/history-report.spec.ts

# Después, en orden:
T019 store → T020 reports/service.ts → T021 routes/v1/reports.ts → T022 HistoryIsland.vue
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Fases 1 y 2.
2. Fase 3 (US1).
3. **Parar y validar**: escenarios 1–10 y 15–17 del quickstart. La persona descarga el informe de su
   historial; los lotes llegan con la US2.

### Incremental Delivery

1. Base → US1 → validar (informe del historial, sin copias).
2. US2 → validar (informe de un lote, plazo intacto).
3. Solo entonces se abren los informes al público, después de T030 (privacidad).

### Notes

- [P] = ficheros distintos, sin dependencias pendientes.
- Ninguna tarea cambia `packages/core`: los informes solo usan `analyzeHost` y los esquemas del
  contrato.
- Ninguna tarea crea tablas ni migraciones: si alguna parece necesitarla, la spec está mal leída.
- Tú no commiteas (`CLAUDE.md`): al terminar cada tarea, deja el árbol listo y enumera los ficheros.
