---

description: "Task list for Smart Check (011)"
---

# Tasks: Smart Check — comprobación sencilla de un enlace recibido

**Input**: Design documents from `/specs/011-smart-check/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUIDOS. El Principio VI exige pruebas primero en el núcleo, pruebas de contrato en los
dos lados y pruebas de extremo a extremo de los flujos principales. Escribe cada prueba, comprueba que
falla y solo entonces implementa.

**Organization**: las tareas se agrupan por historia de usuario (US1–US4 de la spec), en orden de
prioridad. **La entrega 1 son US1, US2 y US4** (fase 1, sin red). **La entrega 2 es US3** (fase 2).
US4 no depende de US3, así que se puede hacer antes (ver «Implementation Strategy»).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (ficheros distintos, sin dependencias pendientes)
- **[Story]**: historia de usuario a la que pertenece (US1–US4)
- Cada descripción incluye la ruta exacta del fichero

## Path Conventions

Es el monorepo de las features 001–010 (ver [plan.md](./plan.md), «Source Code»). Las rutas son
relativas a la raíz del repositorio. Los identificadores de tarea son de esta feature: `T001` aquí no
es el de otra; cuando se cita otra se escribe «010/T*nnn*».

Los identificadores son definitivos. Si más adelante hace falta una tarea nueva, lleva sufijo de letra
(`T012a`) y no se renumera nada (`CLAUDE.md`).

**Red**: la entrega 1 no hace red en ninguna prueba. La entrega 2 usa las listas de prueba de
`apps/api/tests/fixtures/reputation/` (`REPUTATION_SNAPSHOT_DIR`) y el servidor HTTPS local de las
pruebas de la 010. Solo T040 toca enlaces reales.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: los datos de prueba que usan todas las historias

- [X] T001 [P] Create `packages/core/tests/fixtures/check/messages.json`: at least 25 message texts as people receive them by SMS, WhatsApp and email, **invented or fully anonymized** (no real phone numbers, names or live links; hosts under `.example` or `.test`), each with the expected `extractLinks` result (`none`, `one`, `pair` or `many`, with the links and `schemeAssumed`). Cover the rules of [research R3](./research.md):
  - trailing `.,;:!?…` and closing marks without a pair;
  - a Wikipedia-style URL with balanced `( )`;
  - `www.` without a scheme;
  - a link at the end of a line and one inside `«»` or `“”`;
  - a bare `ejemplo.xyz/pago` as the whole input (accepted) and inside a sentence (not extracted);
  - exactly two URLs (`pair`), and two URLs plus text (`many`);
  - more than 20 links (`truncated: true`);
  - no links at all.

  Add a `README.md` next to it saying that no entry is real data.
- [X] T002 [P] Create `apps/api/tests/fixtures/check/reference.json`, the SC-003 reference set ([research R10](./research.md)). It lives with the API tests because it checks the **real** level table, and the core tests only use synthetic catalogs (`CLAUDE.md`, rule 2). Document its shape in a `$comment`: `{ id, input, phase, chain?, reputation?, expectedLevel, expectedReasons }`. `chain` is a synthetic `RedirectChain` and `reputation` a synthetic `ReputationObservation[]` (or `"disabled"`), so no case needs the network. Add **at least 30 phase-1 cases** now: at least one per phase-1 row of [levels-catalog.md](./contracts/levels-catalog.md), plus combinations (red with yellow, yellow with tracking only, shortener alone) and clean links that must give `pending`. Phase-2 cases come in T032.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: catálogo, tipos, registro, códigos, textos, contrato y cuota que todas las historias necesitan

**⚠️ CRITICAL**: ninguna historia puede empezar hasta terminar esta fase

- [X] T003 Write the tests first in `packages/rules/tests/check.test.ts`, following [levels-catalog.md](./contracts/levels-catalog.md). The `levels.json` schema accepts a valid file and rejects:
  - an `id` that does not match `^[a-z0-9-]+$`, or a repeated `id`;
  - an `effect` other than `red`, `yellow`, `incomplete` or `info`;
  - an `item` other than `real-domain`, `deception`, `tracking`, `hidden-destination`, `destination`, `encryption` or `reputation`;
  - a `phase` other than `1` or `2`;
  - a `when` that is not exactly one of `{ finding }`, `{ local }` (one of `shortener`, `wrapper`, `tracking`), `{ chain }` (one of `final-http`, `https-downgrade`, `tls-invalid`, `blocked`, `loop`, `max-hops`, `timeout`, `network`, `unresolvable`) or `{ reputation }` (one of `url`, `domain`, `domain-shared`, `not-consulted`);
  - an `incomplete` row with `phase: 1` (FR-037: «Incompleto» never in phase 1).

  The `shared-platforms.json` schema rejects a `domain` that is not lower-case ASCII, a repeated `domain`, and an empty `reason`. Update `packages/rules/tests/version.test.ts` for **1.6.0**.
- [X] T004 Make T003 pass:
  - create `packages/rules/schema/levels.schema.json` and `packages/rules/schema/shared-platforms.schema.json`;
  - create `packages/rules/data/check/levels.json` with **only the phase-1 rows** of the initial table in [levels-catalog.md](./contracts/levels-catalog.md) (`dangerous-scheme` … `tracking`), exactly as listed;
  - create `packages/rules/data/check/shared-platforms.json` with `"platforms": []` (its content is T030);
  - expose both as `check: { levels, sharedPlatforms }` from `packages/rules/build/compile.ts`;
  - bump `packages/rules/package.json` to `1.6.0` and regenerate `packages/rules/catalog.lock.json`.
  Done as: the two schemas are `$defs` (`checkLevels`, `checkLevelRule`, `checkSharedPlatforms`) inside `packages/rules/schema/criteria.schema.json`, where the other criteria already live, instead of separate `levels.schema.json` and `shared-platforms.schema.json` files. Catalog 1.6.0.
- [X] T005 [P] Add the types of [data-model.md](./data-model.md) in `packages/core/src/tools/check/types.ts` (`CheckInput`, `Link`, `ExtractedLinks`, `CheckCondition`, `LevelRule`, `SharedPlatform`, `CheckItem`, `SmartCheck`, `CheckLevel = 'red' | 'yellow' | 'pending' | 'incomplete' | 'no-signals'`), and `check?: { levels: LevelRule[]; sharedPlatforms: SharedPlatform[] }` in `RuleCatalog` (`packages/core/src/tools/clean/catalog.ts`). `CheckInput.follow` is optional and `false` by default; `CheckItem.state` is `'ok' | 'warn' | 'problem' | 'not-checked'`.
- [X] T006 [P] In `packages/core/src/registry.ts`, add `'check'` to `ToolId` and `TOOL_IDS` (last), and export `type StorableToolId = Exclude<ToolId, 'check'>` ([tool-registry.md](./contracts/tool-registry.md)). Update `packages/core/tests/unit/registry.test.ts`.
- [X] T007 Add every `check.*` code of [api-check.md](./contracts/api-check.md) («Códigos nuevos») to `packages/core/src/codes.ts`: one `check.reason.<id>` per row of the whole initial table (phase 2 included, so the codes are published once), the seven `check.item.<id>.<state>`, the six `check.recommend.*`, `check.advice.<level>.<n>` (two to four per level; red includes what to do if the link was already opened or data typed), `check.disclaimer.no-signals`, `check.no-links` and `check.follow-unavailable`. Write their texts in `packages/i18n/src/es.json` and `packages/i18n/src/en.json`, in plain language for a non-technical reader, plus `ui.tool.check.name` («Smart Check»), `ui.tool.check.summary` and the page texts (the button «Comprobar a dónde lleva» / «Check where it goes», the FR-021 warning, the link chooser). `packages/i18n/tests/parity.test.ts` must stay green.
- [X] T008 [P] Write `packages/i18n/tests/check-wording.test.ts` (SC-005, FR-036): every text whose key starts with `check.` in both catalogs must not contain, case-insensitively, «seguro», «segura», «fiable», «de confianza», «safe», «trusted», «secure» or «reliable», **except** `check.disclaimer.no-signals`, which must contain «no garantiza» / «doesn't guarantee» (or equivalent wording the test pins). Also check that `check.disclaimer.no-signals` mentions passwords and payment details.
- [X] T009 Retype the storable tools ([research R8](./research.md)), with no change in behaviour:
  - in `packages/contracts/src/v1/common.ts`, add `StorableToolIdSchema` (the eleven current values, OpenAPI name unchanged for batches) and add `'check'` to `ToolIdSchema`;
  - in `packages/contracts/src/v1/batches.ts`, type `TOOL_REQUESTS`, `TOOL_RESULTS` and `ITEM_FIELDS` with `StorableToolId`, and make `BatchCreateRequest.tool` use `StorableToolIdSchema`;
  - change `ToolId` to `StorableToolId` in `apps/api/src/tools/invoke.ts` (`BUCKETS`, `bucketOf`), `apps/api/src/reports/rows.ts` (`ROW_COLUMNS`, `ROWS`, `rowOf`), `apps/api/src/batch/{scheduler,service}.ts`, `apps/api/src/history/service.ts`, `apps/api/src/presentation/report-html.ts`, `apps/web/src/islands/HistoryIsland.vue` (`RESULTS`) and the test helpers `apps/api/tests/contract/history-harness.ts` and `apps/api/tests/unit/reports/rows.test.ts`.
  Done as: the stored tools have their own OpenAPI schema, `StorableToolId` (11 values), and `ToolId` gains `check` (12). The core exports `STORABLE_TOOL_IDS`, used by every list of stored tools, including `apps/api/tests/batch-equivalence.test.ts` and `apps/api/tests/integration/db.test.ts`.

  Add a contract test in `apps/api/tests/contract/batches.test.ts` (or its existing file) that `POST /v1/batches` with `tool: "check"` gives `400`, and one in the history contract tests that saving a `check` entry gives `400`. `pnpm typecheck` and every existing test stay green (spec SC-008).
- [X] T010 Create `packages/contracts/src/v1/check.ts` with `CheckRequest` (`url`: string; `follow`: boolean, optional, default `false`) and `SmartCheckSchema` exactly as the «Resultado» table of [data-model.md](./data-model.md), with `reputation` reusing `ReputationCheckSchema` (nullable) and `level` as the five-value enum. Export it, regenerate `packages/contracts/openapi.json`, and run `pnpm --filter @urlkit/sdk generate`.
- [X] T011 [P] Add the quota group `check` ([research R7](./research.md)): `'check'` in `LimitBucket` (`apps/api/src/quota/types.ts`), and a `check` bucket in **every plan** of `apps/api/src/quota/plans.json` with the same limits as that plan's `inspect`; extend its `$comment` with one sentence like the one for `reputation`. Extend the plans tests so a plan without `check` fails like one without `reputation`.
  Done as: no «fails without check» test, because a missing bucket falls back to the anonymous plan by design; `plans.test.ts` lists `check` with the other buckets instead. The web copy (`apps/web/src/lib/api-limits.ts`) gains `check` too.

**Checkpoint**: catálogo 1.6.0, tipos, códigos y contrato listos. Las pruebas existentes siguen en verde.

---

## Phase 3: User Story 1 - Saber al instante qué dice el propio enlace (Priority: P1) 🎯 MVP

**Goal**: al pegar un mensaje o un enlace, sin red, ver el dominio real, las señales, el seguimiento con la versión limpia, el destino oculto y el nivel (rojo, amarillo o «falta comprobar a dónde lleva»).

**Independent Test**: pegar los casos de la entrega 1 del [quickstart](./quickstart.md) en la página de inicio sin API, y comprobar nivel, lista breve y cero peticiones de red con el enlace.

### Tests for User Story 1 ⚠️

> Escribe estas pruebas primero y comprueba que fallan.

- [X] T012 [P] [US1] Write `packages/core/tests/unit/check/extract.test.ts`: run every case of `packages/core/tests/fixtures/check/messages.json` through `extractLinks` and compare; plus a 32 000-character input (accepted) and one over `MAX_INPUT_LENGTH` (`url.too-long`). Determinism: the same text twice gives the same result.
- [X] T013 [P] [US1] Write `packages/core/tests/unit/check/local.test.ts` with a synthetic catalog (never `packages/rules`):
  - each phase-1 row produces its condition with `effect`, `item`, `tool` and `reason` (`check.reason.<id>` with `finding` set to the original code);
  - `realDomain` is the registrable domain in Unicode, `null` for an IP; `apparentDomain` is the text before `@` when present (FR-011);
  - `tracking` is Smart Cleaner's `safe` result (`removed`, `platforms`, `cleaned`), `null` with nothing to remove, and never changes the level (FR-012);
  - a known shortener, a wrapper and a cloaked link give their `info` condition (FR-013); a wrapper also fills `wrapped` with the destination it carries and its registrable domain, without network; a shortener and a cloaked link leave `wrapped` `null`;
  - `javascript:alert(1)` and `data:text/html,x` are accepted in phase 1 and give `dangerous-scheme`;
  - a context whose `fetchChain` and `lookupReputation` throw when called still returns the phase-1 result: neither is ever called (SC-004).
- [X] T014 [P] [US1] Write `packages/core/tests/unit/check/level.test.ts` for `checkLevel` and the items ([research R5](./research.md), data-model «Punto de la lista breve»):
  - phase 1: any `red` → `red`; else any `yellow` → `yellow`; else `pending`; never `incomplete` or `no-signals` (FR-014);
  - `reasons` holds every red and yellow condition, red first; `info` the rest (FR-035);
  - `items` always has the seven ids in fixed order; `problem` for a red condition, `warn` for yellow, `not-checked` for `destination`, `encryption` and `reputation` in phase 1 (FR-040); `real-domain` is never `problem`; `tracking` is `warn` when something can be removed;
  - `disclaimer` is `null` in phase 1;
  - every `{ finding }` of a `levels.json` given to the test is a code in `CODES`.
- [X] T015 [P] [US1] Write `apps/api/tests/unit/check-reference.test.ts`: run every phase-1 case of `apps/api/tests/fixtures/check/reference.json` through `checkTool.run` with the compiled catalog the API loads (for phase-2 cases, T032 adds a fake `fetchChain` that returns the case's `chain` and a fake `lookupReputation` that returns its `reputation`, so no case touches the network), and assert `expectedLevel` and the ids of `expectedReasons`.
- [X] T016 [P] [US1] Write `apps/api/tests/contract/check.test.ts`:
  - `{ url }` and `{ url, follow: false }` give `200`, `phase: "local"`, a body valid against `SmartCheckSchema`, and charge the `local` group (`RateLimit-*` of `local`);
  - `{ url, follow: true }` gives `400 check.follow-unavailable` (entrega 1);
  - `url.invalid` and `url.too-long` give `400`; `javascript:alert(1)` gives `200` with `level: "red"`;
  - `?lang=es` adds `text`;
  - no outgoing request happens: the test's `inspectFetcher` and `chainFetcher` spies are never called;
  - `catalogVersion` equals the version of the compiled catalog the API loads (not a literal, so T036 can bump it);
  - add `/v1/check` to `apps/api/tests/integration/privacy.test.ts` and `observability.test.ts`, as 010 did for `/v1/reputation`: no URL, query or IP in logs or traces, at most the registrable domain, and no result cached by URL (FR-051).
- [X] T017 [P] [US1] Write `apps/web/tests/e2e/check.spec.ts` (with axe), and replace the home suggestion test in `apps/web/tests/e2e/navigation.spec.ts` (`the home input suggests the right tool`) by its Smart Check equivalents (spec SC-008):
  - on `/es/`, paste each entrega-1 case of the [quickstart](./quickstart.md) table and assert the level text, its icon and the real domain;
  - record every request while pasting and fail if any URL or body contains the pasted link (SC-004);
  - the checked link, the cleaned version and every URL of the result are **not** `<a>` elements (FR-050); the cleaned version has a copy button;
  - there is no button or link that opens the checked link at any level;
  - in entrega 1, a shortener shows `pending`, no «Comprobar a dónde lleva» button, and a link to Redirect Inspector; a wrapper shows the destination it carries;
  - `/es/check` and `/en/check` behave the same; a shared link `/es/check#u=…` shows the phase-1 result;
  - at 375 px the level and the real domain are visible without scrolling after pasting (FR-072); the page works from 320 px, in light and dark mode;
  - axe has no violations on both pages.

### Implementation for User Story 1

- [X] T018 [US1] Implement `extractLinks(text)` in `packages/core/src/tools/check/extract.ts` exactly as [research R3](./research.md) says, returning `{ kind: 'none' } | { kind: 'one', link } | { kind: 'pair', a, b } | { kind: 'many', links, truncated }`, at most 20 links. Makes T012 pass.
- [X] T019 [US1] Implement `checkLocal(url, catalog)` in `packages/core/src/tools/check/local.ts` ([research R2](./research.md)): export the signal function of `packages/core/src/tools/explain/index.ts` without changing its behaviour (`packages/core/tests/unit/explain.test.ts` stays green), call it, call the `safe` clean, and detect shortener (`SHORTENER_HOSTS`), wrapper and cloaked link. Map each finding to its `levels.json` row (shortener, wrapper and tracking match the `{ local }` rows, not codes; the wrapper's destination comes from the clean's unwrap and fills `wrapped`, FR-013). Makes T013 pass.
  Done as: also, the real domain stays in ASCII when it is a homograph or mixes scripts, as Explain URL does (the Unicode form reads as the site it imitates).
- [X] T020 [US1] Implement `checkLevel(conditions, phase)` and the items in `packages/core/src/tools/check/level.ts` and `packages/core/src/tools/check/result.ts`, building the `SmartCheck` of phase 1 with `recommendations: []` and `advice: []` (filled by US2 and US4) and `catalogVersion` from the injected catalog. Makes T014 and T015 pass.
- [X] T021 [US1] Register `checkTool` in `packages/core/src/tools/check/index.ts` ([tool-registry.md](./contracts/tool-registry.md)): `id: 'check'`, `version: '1.0.0'`, `runsOn: 'client'`, `run` returns phase 1 when `follow` is absent or `false` and, for now, `check.follow-unavailable` when `true`; `sendTo: ['clean', 'explain', 'inspect', 'reputation', 'security', 'diff']`; `share` encodes only `u=` (never `follow`). Export `checkTool`, `extractLinks`, `checkLocal`, `checkLevel` and the types from `packages/core/src/index.ts`, and register it wherever the other tools are registered.
- [X] T022 [US1] Add `check` to `TOOLS` in `apps/api/src/tools/invoke.ts` (catalog only, for now), create the thin route `apps/api/src/routes/v1/check.ts` (validate → identify with group `local` → quota → `invokeTool('check', …)` → measure → respond, like `explain.ts`) and register it in `apps/api/src/app.ts`. Makes T016 pass.
- [X] T023 [US1] Create `apps/web/src/results/CheckResult.vue`: the level as text plus icon plus color (FR-071) with `check.level.*`, the real domain against the apparent one, the reasons in plain language, the seven items with their state, the cleaned version with copy, and the destination a wrapper carries (`wrapped`, FR-013). With level `pending`, until T039 adds the button, it says the destination is not visible and links to Redirect Inspector with `toolHref()` (spec, «Orden de entrega»). **Every URL is plain text, never `InertLink` or `<a>`** (FR-050), like `ReputationResult.vue`. No «open link» control at any level.
- [X] T024 [US1] Create `apps/web/src/islands/CheckIsland.vue`: `UrlInput` with `catch-paste`, `extractLinks` on every change, `check.no-links` for `none`, `checkTool.run` locally for `one` (FR-010), the catalog loaded as `ExplainIsland.vue` does, and `track('check', …)` from `lib/metrics.ts`. Add `check` to `apps/web/src/lib/tools.ts` where pages and navigation list the published tools.
  Done as: when a `www.` link had `https://` added, a line says so (quickstart, entrega 1), with the new key `ui.check.schemeAssumed`.
- [X] T025 [US1] Create `apps/web/src/pages/[lang]/check.astro` (title, description and `CheckIsland`, reading the shared fragment), and replace the suggestion card in `apps/web/src/islands/HomeIsland.vue` by an embedded `CheckIsland`, keeping the two tool grids below unchanged (FR-062). Update the comment at the top of `HomeIsland.vue`. Add `/es/check` to `apps/web/lighthouserc.json`. Makes T017 pass; then run `pnpm build && pnpm size` (home under 150 KB, SC-009). If the home page goes over, load the catalog dynamically on the first paste ([research R9](./research.md)) and record it as «Done as:».
  Done as: the home page grids link to each tool without carrying the input, and the suggestion card and `suggestTool` are no longer used on the home page. Smart Check is first in the navigation (`ENTRY_TOOLS`). `/es/check/` is added to `apps/web/lighthouserc.json`, `privacy.spec.ts` and the size budget (automatic).

### Enlaces de paso (Clarifications 2026-12-11)

> Añadidas el 2026-12-11 (spec: Clarifications 2026-12-11, US1 escenario 5, Edge Cases, FR-011, FR-015,
> FR-072, SC-003). Caso de origen: `https://www.google.com/url?q=https%3A%2F%2Fcorreos-entrega.xyz%2Fpago%3Fref%3D123&sa=D`
> mostraba «Sitio real: google.com», «Te lleva a correos-entrega.xyz» y el nivel «Falta comprobar a
> dónde lleva»: el `.xyz` del destino no contaba. Decisiones de diseño, que T025a registra:
> - Cada `CheckCondition` lleva un campo nuevo, `where: 'link' | 'destination'`. Los códigos
>   `check.reason.*` no cambian: una misma fila puede aparecer dos veces, una por sitio.
> - Con `wrapped`, `realDomain` y `apparentDomain` son los del destino; la plataforma ya está en
>   `wrapped.platform`.
> - La tabla de niveles no cambia: sus filas de la fase 1 se aplican al enlace y a su destino. El
>   catálogo sigue en 1.6.0; `checkTool` pasa a `version: '1.1.0'`, porque cambian el comportamiento
>   y la forma del resultado (campo nuevo).

- [X] T025a [US1] Record the design in the 011 documents, before any test: add **R11 — Enlaces de paso: el destino es el sitio real y sus señales cuentan** to `specs/011-smart-check/research.md` (decision: the four points of the note above; reason: wrapping a bad link in a Google pass-through link hid every signal; alternatives rejected: a `params.where` inside `reason`, invisible to clients that only read codes, and new `check.reason.*-destination` codes, which would double the public codes for the same meaning). In `specs/011-smart-check/data-model.md`, add `where` to «Condición» and rewrite `realDomain` and `apparentDomain` in «Resultado» («del destino, si `wrapped` no es `null`»). In `specs/011-smart-check/contracts/levels-catalog.md`, say that the phase-1 rows apply to the link and to its wrapped destination. In R6 of `research.md`, add `check.item.real-domain.wrapped`.
- [X] T025b [P] [US1] Extend `packages/core/tests/unit/check/local.test.ts` and `packages/core/tests/unit/check/level.test.ts` (synthetic catalog with a wrapper rule and an abuse TLD) and check they fail:
  - every condition has `where`; without a wrapper, all are `'link'`;
  - a wrapper whose destination has an abuse TLD gives `abuse-tld` with `where: 'destination'` and level `yellow`; one whose destination is a homograph, mixes scripts or has text before `@` gives `red` (FR-015);
  - the destination is the innermost one with two nested wrappers, as `clean` extracts it;
  - a destination on a known shortener gives `shortener` with `where: 'destination'`; a destination with another address inside gives `nested-url` with `where: 'destination'`, while the wrapper's own `nested-url` is still dropped;
  - with a wrapper, `realDomain` is the destination's registrable domain (in ASCII when the destination is a homograph or mixes scripts) and `apparentDomain` the destination's text before `@`, if any; with an IP destination, `realDomain` is `null`;
  - the `real-domain` item is `ok` with `check.item.real-domain.wrapped` and `{ domain, platform }` when wrapped and nothing is apparent; `warn` with the existing message when the destination has text before `@`;
  - `reasons` keep effect order, and within one effect the `'link'` conditions come before the `'destination'` ones;
  - the same cases with `follow: true` and a fake `fetchChain` keep the destination conditions in the phase-2 result.
- [X] T025c [P] [US1] Add **at least six** wrapper cases to `apps/api/tests/fixtures/check/reference.json` (SC-003), each with `expectedLevel`, `expectedReasons` and `expectedInfo`, and extend `apps/api/tests/unit/check-reference.test.ts` so a case can also assert `expectedRealDomain` and the `where` of each reason: the origin case above (`yellow`, `abuse-tld` in the destination, real domain `correos-entrega.xyz`); a Google wrapper to a homograph (`red`); a Facebook wrapper (`l.facebook.com/l.php?u=`) to text before `@` (`red`, apparent domain from the destination); a wrapper to `bit.ly` (`pending`, `shortener` in the destination); two nested wrappers to an abuse TLD (`yellow`); and a wrapper to a destination with no signals (`pending`, real domain the destination's). Add `"expectedRealDomain": "destino.example"` to the existing `wrapper-facebook` and `p2-wrapper-clean` cases, whose destination is `https://destino.example/`.
  Done as: the nested case is pasted unencoded (`https://www.google.com/url?q=https://l.facebook.com/l.php?u=https://premios.xyz/`), because encoding it twice is itself a signal of the pasted link (`excessive-encoding`, `double-encoding`) and would hide what the case tests. The optional assertions are `expectedWhere` (`where:id` of reasons, then info), `expectedRealDomain` and `expectedApparentDomain`.
- [X] T025d [P] [US1] Extend `apps/api/tests/contract/check.test.ts`: every condition of every response has `where`; the origin case gives `200`, `level: "yellow"`, `realDomain: "correos-entrega.xyz"` and an `abuse-tld` reason with `where: "destination"`; with `?lang=es`, `items[0].text` is the text of `check.item.real-domain.wrapped`.
- [X] T025e [P] [US1] Extend `apps/web/tests/e2e/check.spec.ts`: pasting the origin case on `/es/` shows the yellow level, «Sitio real» `correos-entrega.xyz` with a line under it naming Google's pass-through link, and never `google.com` as the real site; the `.xyz` reason is shown as belonging to the destination; at 375 px the level and `correos-entrega.xyz` are visible without scrolling (FR-072); axe stays clean. Replace the existing «a wrapper shows the destination it carries» assertion accordingly.
- [X] T025f [US1] Implement FR-011 and FR-015 in `packages/core/src/tools/check/local.ts`, `packages/core/src/tools/check/level.ts` and `packages/core/src/tools/check/types.ts`: add `where` to `CheckCondition` and set it in `conditionOf`; when `clean` unwraps, parse its output and, if it parses, run `signals()` and the shortener check on it and map them through the same phase-1 rows with `where: 'destination'` (the wrapper rule itself only applies to the link); compute `realDomain` and `apparentDomain` from the destination; sort `'link'` before `'destination'` within each effect in `byEffect`; emit `check.item.real-domain.wrapped` from `checkItems` when `wrapped` is set and nothing is apparent. Add `check.item.real-domain.wrapped` to `packages/core/src/codes.ts`. Set `version: '1.1.0'` in `packages/core/src/tools/check/index.ts`. Makes T025b and T025c pass.
- [X] T025g [US1] Add `where: z.enum(['link', 'destination'])` to `CheckConditionSchema` in `packages/contracts/src/v1/check.ts`, regenerate `packages/contracts/openapi.json` with `pnpm --filter @urlkit/contracts build`, regenerate the SDK types with `pnpm --filter @urlkit/sdk generate`, and update the `/v1/check` example in `specs/011-smart-check/contracts/api-check.md`. It is an addition to the public contract (MINOR). Makes T025d pass.
  Done as: the contract goes from 1.11.0 to **1.12.0** (`packages/contracts/src/openapi.ts`, version and description). `packages/contracts/tests/divergence.test.ts` also lists `where` among the designed `CheckCondition` properties, or the published-contract test fails.
- [X] T025h [US1] Add the texts of `check.item.real-domain.wrapped` to `packages/i18n/src/es.json` («Te lleva a {domain}, a través de un enlace de paso de {platform}.») and `packages/i18n/src/en.json` («It takes you to {domain}, through a pass-through link from {platform}.»), plus `ui.check.viaWrapper` («a través de un enlace de paso de {platform}» / «through a pass-through link from {platform}») and `ui.check.inDestination` («En la dirección de destino» / «In the destination address»). Retitle the wrapped card: `ui.check.wrapped` becomes «Dirección de destino» / «Destination address» without `{domain}`, so «Te lleva a» is not repeated. The SC-005 test on the `check.*` catalogs stays green.
  Done as: `ui.check.wrappedVia` loses «Dirección de destino:» («Enlace de paso de {platform}.» / «Pass-through link from {platform}.»), so the card title is not repeated under it.
- [X] T025i [US1] Update `apps/web/src/results/CheckResult.vue`: under «Sitio real», when `result.wrapped` is set, add the `ui.check.viaWrapper` line with `result.wrapped.platform`; list the `'destination'` reasons under an `ui.check.inDestination` sub-label after the `'link'` ones; key the reasons by `` `${r.where}:${r.id}` ``; drop `{ domain }` from the wrapped card title. Every URL stays plain text (FR-050), and the first-frame split that keeps SC-001 (level box and real site first, the rest two frames later) stays as it is. Makes T025e pass.
  Done as: the info list is split the same way, so a shortener in the destination is said under «En la dirección de destino» too.
- [X] T025j [US1] In `specs/011-smart-check/quickstart.md`, replace the «Un enlace de salida de buscador…» row of «Entrega 1» with the origin case (expected level: amarillo; «Además»: sitio real `correos-entrega.xyz` «a través de un enlace de paso de Google», la extensión `.xyz` como motivo del destino). Run it, record the run in `specs/011-smart-check/validation/quickstart.md`, measure SC-001 again for the home page as in T047 and record it in `specs/011-smart-check/validation/quality-gates.md`, then run every gate of T049.
  Done as: with the installed Chrome (`PW_CHANNEL=chrome`), because the bundled Playwright browser is not installed on this machine. SC-001 p95 78–85 ms, `/es/` 147,1 KB; every gate green (lint, typecheck, boundaries, 2633 tests, 340 e2e, build, size, lhci).

**Checkpoint**: US1 funciona sola. La página de inicio comprueba enlaces sin red.

---

## Phase 4: User Story 2 - Saber qué herramienta da el detalle (Priority: P2)

**Goal**: recomendar como mucho tres herramientas según los hallazgos, más Security Analysis, abrirlas con el enlace puesto, y mantener «dos URLs → URL Diff».

**Independent Test**: para cada tipo de hallazgo, aparece su recomendación y al seguirla la herramienta se abre con el enlace sin ejecutarse.

### Tests for User Story 2 ⚠️

- [X] T026 [P] [US2] Write `packages/core/tests/unit/check/recommend.test.ts` ([levels-catalog.md](./contracts/levels-catalog.md), «Recomendaciones»): tools collected from active conditions in effect order (red, yellow, incomplete, info), without repeats, the first three kept, `security` always appended last, each with `check.recommend.<tool>`; rows with `tool: null` add nothing; a result without conditions recommends only `security`.
- [X] T027 [P] [US2] Extend `apps/web/tests/e2e/check.spec.ts`:
  - following the Redirect Inspector recommendation opens `/es/inspect#…` with the link filled in, and no request to `/v1/inspect` happens until the button is pressed (FR-042);
  - pasting exactly two URLs shows the URL Diff recommendation and no check; following it opens URL Diff with both;
  - pasting a text with three links shows the three, and choosing one checks only that one.

### Implementation for User Story 2

- [X] T028 [US2] Fill `recommendations` in `packages/core/src/tools/check/result.ts` with the rule of T026. Makes T026 pass.
  Done as: written together with T020, in `result.ts` (`recommendationsOf`).
- [X] T029 [US2] Render the recommendations in `apps/web/src/results/CheckResult.vue` with `toolHref()` (input in the fragment, FR-042) and only for `PUBLISHED_TOOLS`; in `apps/web/src/islands/CheckIsland.vue`, handle `pair` (URL Diff card, as the old suggestion card did) and `many` (a list of links to choose, saying when it was truncated). Makes T027 pass.

**Checkpoint**: US1 y US2 funcionan. Smart Check es la puerta de entrada a las demás herramientas.

---

## Phase 5: User Story 3 - Comprobar a dónde lleva el enlace (Priority: P3) — entrega 2

**Goal**: con el botón y tras el aviso, seguir la cadena, consultar la reputación, comprobar el cifrado y dar el nivel completo, incluidos «incompleto» y «sin señales de alarma».

**Independent Test**: los casos de la entrega 2 del [quickstart](./quickstart.md) dan su nivel con las listas de prueba.

### Tests for User Story 3 ⚠️

- [X] T030 [US3] Write `specs/011-smart-check/validation/shared-platforms.md` and fill `packages/rules/data/check/shared-platforms.json` ([research R5](./research.md)): for each candidate (`google.com`, `microsoft.com`, `live.com`, `dropbox.com`, `notion.site`, `wixsite.com`, `weebly.com`, `linktr.ee`, `typeform.com`, `jotform.com`) record whether it is in the private section of the PSL the core uses (if so, it is left out), what third parties publish there, and the verdict. Each kept entry has its `reason`. Add a test in `apps/api/tests/unit/check-catalog.test.ts` (the API imports both the catalog and the core) that no entry of the compiled catalog is a public suffix or in the PSL private section.
  Done as: eight candidates kept and `notion.site` and `wixsite.com` left out (PSL private section); `office.com` added, where Microsoft Forms lives. The test checks the entries with the core's `parseUrl`, which is what decides the domain looked up, because the API does not depend on `tldts`.
- [X] T031 [P] [US3] Write `packages/core/tests/unit/check/full.test.ts` with synthetic chains and observations ([research R4](./research.md), table «Cómo se interpreta la cadena»):
  - each chain observation gives its condition: `final` on `https` (none), final `http` (`final-http`), `https-downgrade` flag, `inspect.tls` (`tls-invalid`), `inspect.blocked.private-address` (`chain-blocked`), `loop`, `max-hops`, `inspect.timeout`, `inspect.network`, `inspect.blocked.unresolvable`;
  - reputation: a URL match → `listed-url` (red); a domain match → `listed-domain` (red); a domain match whose domain is in `sharedPlatforms` → `listed-domain-shared` (yellow, FR-032); `disabled` or no `loaded` source → `reputation-not-consulted`;
  - levels: red > yellow > incomplete > no-signals; `no-signals` only with a chain that ended on a destination, at least one source consulted and no red or yellow (FR-025); `incomplete` never replaces a red or a yellow (FR-037);
  - `disclaimer` is `check.disclaimer.no-signals` if and only if the level is `no-signals`;
  - every phase-1 condition is still in the phase-2 result; the phase-2 level is never lower than the phase-1 level;
  - `destination` (`final`, `finalDomain`, `hops`, `stopReason`) and `reputation` (the `reputationOfChain` result, or `null` when disabled);
  - `phase: 'full'`; items `destination`, `encryption` and `reputation` leave `not-checked`.
  Done as: also, an item whose conditions are all `incomplete` is `not-checked`, and `encryption` is `not-checked` when the chain reached no page (data-model «Punto de la lista breve» updated): «incomplete» is never a warning about the link (FR-037).
- [X] T032 [P] [US3] Add **at least 30 phase-2 cases** to `apps/api/tests/fixtures/check/reference.json` (at least 60 in total, SC-003): one per phase-2 row, the shared-platform case, combinations with phase-1 conditions, and the cases of SC-003 «ninguno sin la reputación consultada obtiene sin señales de alarma». Extend `apps/api/tests/unit/check-reference.test.ts` to run them.
  Done as: 35 phase-2 cases (66 in total) in a compact form the test turns into synthetic adapters (`$comment` updated). A URL match of a source hides its domain match for the same hop, as in 010, so `p2-shared-but-url-listed` gives only `listed-url`.
- [X] T033 [P] [US3] Extend `apps/api/tests/contract/check.test.ts` for `follow: true`, with the local HTTPS server and `REPUTATION_SNAPSHOT_DIR` of the 010 tests:
  - `200`, `phase: "full"`, valid against `SmartCheckSchema`, charging the `check` group, not `local`;
  - a link redirecting to a fixture-listed URL gives `red`; a private destination gives `yellow`; an unresolvable domain gives `incomplete`; a clean link with lists loaded gives `no-signals` with its disclaimer;
  - with reputation disabled: `200`, `reputation: null`, `incomplete` (never `503`);
  - `url.unsupported-scheme` for `javascript:` with `follow: true`;
  - exhausting `check` gives `429` while `follow: false` still answers `200` (FR-026);
  - nothing about the link reaches the sources (the 010 SC-005 outgoing-traffic check applies unchanged);
  - the local server receives the link exactly as sent, tracking parameters included, with nothing added (FR-053);
  - extend the privacy and observability tests of T016 to `follow: true`.
  Done as: with a synthetic chain fetcher and the real reputation adapter on the fixture lists, as 010's contract test, instead of a local HTTPS server; FR-053 is checked on what the fetcher receives. The lookup stays the 010 one (local, no outgoing request), so its SC-005 check is not repeated. `privacy.test.ts` already sent `follow: true` and now goes through phase 2.
- [X] T034 [P] [US3] Write `apps/api/tests/sdk/check.test.ts`: `check({ url })` and `check({ url, follow: true })` against the real API, like the other SDK tests.
  Done as: in process through `app.request`, like `sdk.test.ts`; the SDK method is `smartCheck`.
- [X] T035 [P] [US3] Extend `apps/web/tests/e2e/check.spec.ts` for phase 2 against the local API with `REPUTATION_SNAPSHOT_DIR`:
  - the FR-021 warning is visible next to the button before pressing it;
  - pressing it shows the destination («Te lleva a…») and the level of each entrega-2 quickstart case that the fixtures allow;
  - with the `check` quota exhausted, the phase-1 result stays and the wait is shown;
  - with the API stopped, phase 1 still works and the button says the check is unavailable (FR-027);
  - changing the pasted text discards the phase-2 result;
  - the body of the `/v1/check` request is exactly `{ url, follow: true }` with the chosen link: no other pasted text and no `Authorization` header (FR-052).
  Done as: the API is mocked with `page.route`, like the other e2e, but each body is made by the core's `checkTool` with synthetic adapters, so the page gets a real result. Also: no button for a link the server cannot follow (`javascript:`).

### Implementation for User Story 3

- [X] T036 [US3] Add the phase-2 rows of [levels-catalog.md](./contracts/levels-catalog.md) (`listed-url` … `chain-unresolvable`) to `packages/rules/data/check/levels.json`. If 1.6.0 is already in production, bump the catalog to **1.7.0** (MINOR) and regenerate the lock; otherwise it stays 1.6.0. Update `packages/rules/tests/version.test.ts` accordingly.
  Done as: the catalog stays at 1.6.0, which was not in production yet; `version.test.ts` needed no change.
- [X] T037 [US3] Implement phase 2 in `packages/core/src/tools/check/full.ts` and wire it into `checkTool.run` for `follow: true`: parse and require `http`/`https` (`url.unsupported-scheme`), run phase 1, call `ctx.fetchChain(url, { body: 'none', catalog })`, call `reputationOfChain` when `ctx.lookupReputation` is present (absent or `disabled` → `reputation-not-consulted`), map the chain and reputation to conditions, and build the full `SmartCheck`. `check.follow-unavailable` stays in `CODES` but is no longer emitted. Makes T031 and T032 pass.
  Done as: `run` with `follow: true` and no `fetchChain` throws, as URL Reputation does: only the server injects the adapter. `local.test.ts` now checks that.
- [X] T038 [US3] In `apps/api/src/tools/invoke.ts`, pass `fetchChain: d.chainFetcher()` and `lookupReputation: d.reputation.lookup` to `check` only when `input.follow` is `true` ([tool-registry.md](./contracts/tool-registry.md)); in `apps/api/src/routes/v1/check.ts`, choose the group after validation (`check` for `follow: true`, `local` otherwise). Makes T033 and T034 pass.
- [X] T039 [US3] Add `check(url)` (always `follow: true`, never the session, never the pasted text, FR-052) to `apps/web/src/lib/api.ts` and its limits to `apps/web/src/lib/api-limits.ts`; in `apps/web/src/islands/CheckIsland.vue`, add the «Comprobar a dónde lleva» button with the FR-021 warning always visible next to it (it takes the place of the entrega-1 link to Redirect Inspector, which stays as a recommendation), the loading, quota and unavailable states, and discard the phase-2 result when the input changes; in `apps/web/src/results/CheckResult.vue`, show the destination, the lists consulted and not consulted, and the disclaimer. Makes T035 pass.
  Done as: the button shows for every `http(s)` link in phase 1 (FR-020), not only `pending`, in a slot right under the level box; the entrega-1 card to Redirect Inspector is gone (`ui.check.pendingHint` and `pendingOpen` removed) and Redirect Inspector stays as a recommendation. «Te lleva a…» goes inside the level box (FR-022), and the final address, the redirects and the lists in a card. `api-limits.ts` already had `check` from entrega 1.
- [X] T039a [US3] Found by the quickstart (T048): show, for each listed hop, the list, how it matched, the category, the date of its data (and «out of date») and the list's removal link, in the destination card of `apps/web/src/results/CheckResult.vue` (US3 scenario 1, Edge Cases); title that card «Dónde termina» (`ui.check.destination`) instead of repeating «Te lleva a…» from the level box. The e2e red phase-2 test checks the list, category, date and hop.
- [X] T040 [US3] Measure SC-002 against real links (the method of 010's SC-001) and record it in `specs/011-smart-check/validation/quality-gates.md`.
  Done as: in local against the real network, with real TweetFeed lists (`api-8788`): p95 2.22 s, 10/10 under 5 s, recorded in `validation/quality-gates.md`. `reference-check.ts` learnt `check`. The production figure goes with the deployment.

**Checkpoint**: la fase 2 funciona. Los cinco niveles son alcanzables.

---

## Phase 6: User Story 4 - Saber qué hacer según el resultado (Priority: P4)

**Goal**: dos a cuatro consejos fijos por nivel, iguales para todos los enlaces de ese nivel.

**Independent Test**: cada nivel muestra sus consejos en es y en.

### Tests for User Story 4 ⚠️

- [X] T041 [P] [US4] Write `packages/core/tests/unit/check/advice.test.ts`: each of the five levels returns its `check.advice.<level>.*` codes, two to four, the same for any input with that level; red includes the «already opened or typed data» advice code (US4-2). Extend `apps/web/tests/e2e/check.spec.ts` so a red and a pending case show their advice in `/es/` and `/en/`.

### Implementation for User Story 4

- [X] T042 [US4] Fill `advice` in `packages/core/src/tools/check/result.ts` from the level, and render it in `apps/web/src/results/CheckResult.vue` under the recommendations. Makes T041 pass.
  Done as: written together with T020, in `result.ts` (`adviceOf`).

**Checkpoint**: entrega 1 completa (US1, US2 y US4) si se hace antes que US3.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T043 [P] Add a «Smart Check» section to `docs/privacidad.md`: phase 1 runs in the browser and sends nothing; phase 2 visits the link from the server only when the person presses the button, with what that implies (FR-021); nothing is stored or logged; the reputation lists receive nothing (010). No new provider row.
- [X] T044 [P] Update `docs/arquitectura.md`: Smart Check in the v3 table of §2, and a line in §15 (registro de cambios) with the decisions of research R1, R4 and R5.
- [X] T045 [P] Add a precision note, without changing the requirement, under FR-064 in `specs/002-v2-network-analysis/spec.md` and under FR-004 in `specs/010-url-reputation/spec.md`: «Smart Check (011) es la única excepción, acotada por su FR-063; esta herramienta sigue sin veredicto».
- [X] T046 [P] Add the SC-006 and SC-007 protocol to `specs/001-mvp-url-toolkit/validation/usability.md` (or the file where group A lives), in group A: one test link per level, a full test message to paste, the questions of SC-006 and the 30-second timing of SC-007.
  Done as: in `specs/011-smart-check/validation/usability.md`, as 010 does, with a row in `specs/002-v2-network-analysis/validation/session-day.md` (group A, after URL Reputation; block of 50 minutes). C4 and C5 wait for entrega 2.
- [X] T047 Measure SC-001 (Lighthouse, mobile, CPU ×4, from paste to visible level) for the home page and `/es/check`, and record it in `specs/011-smart-check/validation/quality-gates.md`. Do it at the end of entrega 1.
  Done as: Playwright with CDP throttling instead of Lighthouse, which cannot time from a paste. First result: not met (p95 188–194 ms against 100 ms). Fixed by painting the level box and the real site first and the rest two frames later (`CheckResult.vue`): p95 72 ms on both pages, recorded in `validation/quality-gates.md`.
- [X] T048 Run the [quickstart](./quickstart.md) for each delivery and record it in `specs/011-smart-check/validation/quickstart.md`, with any finding fixed as a new lettered task.
  Done as (2026-12-11): recorded in `validation/quickstart.md`. Three findings: two fixed in T039a, and the quickstart's own outdated entrega-1 steps corrected. The `http` final destination and the no-signals case gave `incomplete` by timeout because the machine's network was slow at the time; both are covered by the reference and contract tests, and no-signals was seen that morning with the real lists.

- [X] T048a Found testing `https://lili.ly/1a93d519` against production (2026-12-12): phase 1 did not say it was a shortener, the short list said «La dirección dice a dónde lleva» for a host it does not know, and the phase-2 failure text («El resultado de arriba sigue valiendo») did not say what could not be checked nor why (FR-027). Add `lili.ly` and other shorteners common in SMS and WhatsApp (`acortar.link`, `surl.li`, `cutt.us`, `gg.gg`, `u.to`, `x.gd`, `qrco.de`, `clck.ru`, `urlz.fr`) to `SHORTENER_HOSTS` in `packages/core/src/tools/suggest.ts`, with a test in `packages/core/tests/unit/check/local.test.ts` and a case in `apps/api/tests/fixtures/check/reference.json`; rewrite `check.item.hidden-destination.ok` («No es un acortador conocido ni lleva otra dirección dentro.») and `ui.check.followUnavailable` («No hemos podido seguir el enlace: nuestro servicio no responde ahora mismo. Sigues sin saber a dónde lleva; si no esperabas el mensaje, no lo abras.») in `packages/i18n/src/es.json` and `en.json`, and the FR-027 assertion of `apps/web/tests/e2e/check.spec.ts`. The phase-2 failure itself came from the deployment: the VPS still ran the API without `/v1/check` (404), while Pages had already published the web.

- [X] T048b Move the known shorteners to the rules catalog ([research R12](./research.md), decided on 2026-12-12): create `packages/rules/data/inspect/shorteners.json` (`source`, `reviewed`, `hosts`, the same hosts `SHORTENER_HOSTS` had), its `$defs/shorteners` in `packages/rules/schema/criteria.schema.json` (lower-case hosts, unique, at least one) and its entry in `CRITERIA_FILES` of `packages/rules/build/compile.ts`, which fills `RuleCatalog.shorteners` and fails on a duplicate. Add `shorteners?: string[]` to `RuleCatalog` (`packages/core/src/tools/clean/catalog.ts`); `checkLocal` and `suggestTool(text, catalog)` read it; drop `SHORTENER_HOSTS` from `packages/core/src/tools/suggest.ts` and `packages/core/src/index.ts`. Tests first: synthetic shorteners in `packages/core/tests/unit/check/local.test.ts`, `full.test.ts` and `suggest.test.ts`; the schema and the compiled list (with `lili.ly`) in `packages/rules/tests/check.test.ts`. Bump the catalog to **1.7.0** and regenerate `packages/rules/catalog.lock.json`; update the `1.6.0` literal of `apps/api/tests/contract/reputation.test.ts` and the catalog version in `CLAUDE.md`.
  Done as: the core also exports `isShortener(url, catalog)`, which `checkLocal` and `suggestTool` share. `suggestTool` has no caller outside its own test since the home page uses Smart Check (T025); it is kept, not deleted.
- [X] T048c [US3] Contract 1.13.0: add `last` (string) and `lastDomain` (string or null) to `destination` in `packages/contracts/src/v1/check.ts`, the description in `packages/contracts/src/openapi.ts` and the designed props in `packages/contracts/tests/divergence.test.ts`; regenerate `openapi.json` and the SDK types. `fullCheck` in `packages/core/src/tools/check/full.ts` fills them from the last hop of the chain, arrived or not (FR-027a). Tests first in `packages/core/tests/unit/check/full.test.ts`.
- [X] T048d [US1] [US3] Titles in `apps/web/src/results/CheckResult.vue` (FR-044, FR-027a): phase 1 with a `shortener` condition on the link says `ui.check.title.shortener`; phase 2 with `chain-unresolvable`, `chain-network` or `chain-timeout` says `ui.check.title.down`, «Iba a {domain}» with `lastDomain`, and the last address under «Dónde termina». Hop counts become `ui.check.hops` (arrived) and `ui.check.hopsStopped` (not arrived), without «1 redirecciones». Texts in `packages/i18n/src/es.json` and `en.json`.
- [X] T048e [US3] [US4] Next steps under «Dónde termina» (FR-045): when the chain arrived, a «Comprobar seguridad» button to Security Analysis with the final address; with `no-signals`, buttons to Smart Cleaner (final address) and Redirect Inspector (received link, when there were hops). Tools shown as buttons are left out of «Para saber más». The links use `toolHref` and the fragment, so nothing runs until the person asks (FR-042).
- [X] T048f [US3] e2e in `apps/web/tests/e2e/check.spec.ts`: the shortener title in phase 1; a shortener whose destination does not resolve shows «El destino no responde», «Iba a» its domain and the last address; an arrived destination offers «Comprobar seguridad» opening Security Analysis with the final address; `no-signals` offers Smart Cleaner and Redirect Inspector; no button text says «seguro».
  Done as (T048c–T048f, 2026-12-12): the three titles are presentation in `CheckResult.vue`, from the condition ids, and never change the level. The next steps are links styled as buttons («Siguiente paso»), not a new recommendation rule of the catalog. `pnpm test` 2642 passed, `pnpm test:e2e` 344 passed, `/es/` 147.96 KB.
- [X] T048g [US3] Contract 1.19.0: add `cleaned` (string or null) to `destination` in `packages/contracts/src/v1/check.ts`, the description in `packages/contracts/src/openapi.ts` and the designed props in `packages/contracts/tests/divergence.test.ts`; regenerate `openapi.json` and the SDK types. `fullCheck` in `packages/core/src/tools/check/full.ts` cleans the final address with the injected catalog in `safe` mode and fills it only when something was removed (FR-045). Tests first in `packages/core/tests/unit/check/full.test.ts`.
- [X] T048h [US1] [US3] Texts and page (FR-020, FR-021, FR-045, FR-046): `ui.check.title.pending` for phase 1 without a known shortener; the button `ui.check.follow` becomes «Comprobar el enlace» and `ui.check.followWarning` says it checks whether the link works, where it goes and whether it is on fraud lists; `check.item.destination.not-checked`, `check.advice.pending.1` and `check.follow-unavailable` follow the new name. In `es.json`, `en.json` and `de.json` (de-CH, «ss»). In `apps/web/src/results/CheckResult.vue`, Smart Cleaner under «Siguiente paso» uses `destination.cleaned` and only appears when it is not null.
- [X] T048i [US3] e2e in `apps/web/tests/e2e/check.spec.ts`: a link without signals shows the FR-046 title and the «Comprobar el enlace» button with its warning; after following it with no tracking in the final address, «Siguiente paso» offers «Comprobar seguridad» and no Smart Cleaner; with tracking, Smart Cleaner appears and opens with the final address.
  Done as (T048g–T048i, 2026-12-16): the button keeps its key, `ui.check.follow`, with the new text; the pending title is presentation in `CheckResult.vue`, like FR-044. Live docs that named the button (`docs/privacidad.md`, the 011 and 015 quickstarts, the 011 data model, `CLAUDE.md`) say «Comprobar el enlace»; the six German texts are on the 014/T040 review list, and the glossary has the new term. `pnpm test` 3143 passed, `pnpm test:e2e` 462 passed, `/es/` 122.69 KB.
- [X] T049 Run every gate: `pnpm lint`, `pnpm typecheck`, `pnpm boundaries`, `pnpm test`, `pnpm test:e2e`, `pnpm build`, `pnpm size`, `pnpm lhci`. All existing tests of the eleven tools, accounts, batches, history, reports and payments pass (SC-008).
  Done as (2026-12-11, after entrega 2): lint and boundaries clean, typecheck 0 errors; `pnpm test` with PostgreSQL, Valkey and Mailpit 2715 passed, 2 skipped; `pnpm test:e2e` 338 passed; `pnpm size` `/es/` 146.16 KB and `/es/check/` 144.57 KB (budget 150 KB); `pnpm lhci` 14 URLs, no failed assertion.
- [X] T050 Update the state of 011 in `CLAUDE.md` when the implementation closes (what exists, the two deliveries, the level table as catalog data, `StorableToolId`, and that the 002 and 010 exception is limited to Smart Check). **Never commit** (`CLAUDE.md`, «Reglas de operación»).

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies.
- **Foundational (Phase 2)**: depends on Setup and BLOCKS all user stories.
- **US1 (Phase 3)**: depends on Foundational.
- **US2 (Phase 4)**: depends on US1 (`result.ts`, `CheckResult.vue`, `CheckIsland.vue`).
- **US3 (Phase 5)**: depends on US1. It does not need US2 or US4. **Entrega 2.**
- **US4 (Phase 6)**: depends on US1 only. Do it before US3 to close entrega 1.
- **Polish (Phase 7)**: T043–T046 in parallel at any point after US1; T047 at the end of entrega 1; T048–T050 last.

### Within Each User Story

- Tests first and failing → core → route → web.
- Existing tests stay green at every checkpoint (SC-008).

### Within Foundational

- T003 → T004 (catalog).
- T006 → T009 → T010 (registry, retyping, contract and SDK).
- T005, T007 → T008, and T011 in parallel with them.

### Parallel Opportunities

- Setup: T001 and T002.
- Foundational: the three chains above.
- US1: tests T012–T017 in parallel; then T018 → T019 → T020 → T021 → T022, and T023 → T024 → T025 once T021 exists.
- US1, enlaces de paso (2026-12-11): T025a first; then T025b–T025e in parallel; then T025f → T025g, and T025h → T025i once T025f exists; T025j last. They touch phase-1 files only, but T025b also covers phase 2, so they go after T037.
- US2: T026 and T027 in parallel.
- US3: T030 first (its test needs the data), then T031–T035 in parallel; then T036 → T037 → T038 → T039; T040 last.
- US4: T041, then T042.
- Polish: T043–T046 in parallel.

## Parallel Example: User Story 1

```bash
# Todas las pruebas de la US1 a la vez (fallan hasta implementar):
T012 packages/core/tests/unit/check/extract.test.ts
T013 packages/core/tests/unit/check/local.test.ts
T014 packages/core/tests/unit/check/level.test.ts
T015 apps/api/tests/unit/check-reference.test.ts
T016 apps/api/tests/contract/check.test.ts
T017 apps/web/tests/e2e/check.spec.ts y navigation.spec.ts

# Después, núcleo en cadena y web en paralelo con la ruta:
T018 → T021 packages/core/src/tools/check/
T022 apps/api/src/routes/v1/check.ts
T023 apps/web/src/results/CheckResult.vue
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1 and Phase 2.
2. Phase 3 (US1).
3. **Stop and validate**: the entrega-1 quickstart rows without recommendations. The home page already checks links without the network.

### Incremental Delivery

1. **Entrega 1**: US1 → US2 → US4, then T043–T047. First release: Smart Check replaces the suggestion card.
2. **Entrega 2**: US3, then T048–T050. The button «Comprobar a dónde lleva» and the five levels.

Each step adds value without breaking the previous ones.

### Notes

- [P] = ficheros distintos, sin dependencias pendientes.
- La etiqueta [Story] lleva cada tarea a su historia.
- Al cerrar una tarea, se marca `[X]` y, si se hizo de otra forma, se añade «Done as:», como en 010.
- **Nunca commitear** (`CLAUDE.md`): la persona agrupa los cambios.
- El despliegue sigue el flujo de la rama `production` (`infrastructure/README.md`, «Publicar una versión»).
