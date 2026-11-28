---

description: "Task list for URLkit v3, part 8 (URL reputation)"
---

# Tasks: Versión 3 de URLkit, octava parte — reputación de enlaces

**Input**: Design documents from `/specs/010-url-reputation/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUIDOS. El Principio VI exige pruebas primero en el núcleo, pruebas de contrato en los
dos lados y pruebas de extremo a extremo de los flujos principales. Escribe cada prueba, comprueba que
falla y solo entonces implementa.

**Organization**: las tareas se agrupan por historia de usuario (US1–US4 de la spec), para poder
implementar y probar cada una por separado.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (ficheros distintos, sin dependencias pendientes)
- **[Story]**: historia de usuario a la que pertenece (US1–US4)
- Cada descripción incluye la ruta exacta del fichero

## Path Conventions

Es el monorepo de las features 001–009 (ver [plan.md](./plan.md), «Source Code»). Las rutas son
relativas a la raíz del repositorio. Los identificadores de tarea son de esta feature: `T001` aquí no
es el de otra; cuando se cita otra se escribe «002/T*nnn*».

Los identificadores son definitivos. Si más adelante hace falta una tarea nueva, lleva sufijo de letra
(`T012a`) y no se renumera nada (`CLAUDE.md`).

**Fuentes reales**: solo T001 y T052 descargan las listas reales. Todo lo demás usa las listas de prueba
de `apps/api/tests/fixtures/reputation/`, servidas por un servidor HTTPS local o leídas con
`REPUTATION_SNAPSHOT_DIR`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: confirmar las fuentes y declarar la configuración

- [X] T001 Write `specs/010-url-reputation/validation/sources.md` (research R1). For each of Phishing.Database, TweetFeed and OverPhish:
  - read its licence file or terms **at the primary source** and quote at most one short sentence;
  - record where its data comes from and whether any part comes from a source discarded in R1 (Safe Browsing, abuse.ch, OpenPhish, Spamhaus, CERT Polska, PhishTank or a `CC BY-NC` list);
  - record the exact file URLs, the formats (`url-lines` or `domain-lines`), whether entries carry a category, whether `Last-Modified` is sent, the entry count, the size and the update frequency;
  - give a verdict: **activable** or **not activable**, with its cause.

  Also record each discarded source with its cause. A source that is not activable does not enter `sources.json` (T005). If fewer than one source is activable, stop and tell the person: the spec's Assumptions say that widening the sources reopens it.
  - Done as: only TweetFeed (CC0) is activable, with about 3 000 URLs over 30 days. Phishing.Database (MIT) is not activable for now: its provenance is not declared, its official host answers `503` and its GitHub copy is stale. OverPhish is not activable: it aggregates OpenPhish, PhishTank and URLhaus, and its licence is contradictory. Stopped before T005 with three decisions for the person, listed at the end of `validation/sources.md`.
- [X] T002 [P] Add `REPUTATION_SOURCES` and `REPUTATION_SNAPSHOT_DIR` to `.env.example`, empty, with comments (research R8):
  - without `REPUTATION_SOURCES` reputation is off in every environment;
  - an unknown id stops the API;
  - `REPUTATION_SNAPSHOT_DIR` only works outside production and stops the API in production.
  - Done as: `REPUTATION_SNAPSHOT_DIR` goes in `.env.example` but not into the containers of `docker-compose.yml`: they run with `NODE_ENV=production`, where it stops the API.

  Pass both through to the `api` and `batch-worker` services in `docker-compose.yml`, from `.env`, like `SMTP_URL`.
- [X] T003 [P] Create the test lists in `apps/api/tests/fixtures/reputation/`, plus a `sources.json` with the same schema as the catalog's that declares one fixture source per file (ids `fixture-urls`, `fixture-domains`, `fixture-broken`, `fixture-empty`, `fixture-tweetfeed`; file `url` relative to the directory), and a `README.md` that says what each contains and that none is real data. With `REPUTATION_SNAPSHOT_DIR`, the sources come from that `sources.json` instead of the catalog (research R8):
  - `fixture-urls.txt`: `url-lines`, with an IDN host, a non-default port, a query and a fragment;
  - `fixture-domains.txt`: `domain-lines`, including a subdomain and a public IP;
  - `fixture-broken.txt`: more than half of its lines unparseable;
  - `fixture-empty.txt`: empty;
  - `fixture-tweetfeed.json`: `tweetfeed-json`, with `url` entries tagged `#phishing`, `#ransomware` and `#scam`, one untagged, one repeated with another tag, a non-`url` entry and an `external` block, which must be ignored.
  - Done as: plus `fixture-tweetfeed.json`. The fixture sources use URLs under `fixtures.urlkit.invalid`; with `REPUTATION_SNAPSHOT_DIR` each file is read by the last segment of its URL.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: catálogo, códigos, registro, contrato y cuota que todas las historias necesitan

**⚠️ CRITICAL**: ninguna historia puede empezar hasta terminar esta fase

- [X] T004 Write the tests first in `packages/rules/tests/reputation.test.ts`, following [sources-catalog.md](./contracts/sources-catalog.md).

  The schema accepts a valid `sources.json` and rejects:
  - an `id` that does not match `^[a-z0-9-]+$`;
  - a non-`https` `homepage`, file `url` or `removal`;
  - a `format` other than `url-lines`, `domain-lines` or `tweetfeed-json`;
  - a `categoryMap` value outside `phishing | malware | scam | unwanted | other`;
  - `refreshMinutes` outside the integers 15–1440;
  - a `license` outside `MIT`, `CC0-1.0`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `CC-BY-4.0`.

  `criteria.json` needs `staleAfterHours` (positive integer) and `severity` for `reputation.listed.url` and `reputation.listed.domain`. The compiled catalog exposes `reputation.sources` and `reputation.criteria`, and its version is `1.4.0`.
- [X] T005 Write `packages/rules/data/reputation/sources.json` with only the sources T001 found activable, using its exact URLs and formats, and `packages/rules/data/reputation/criteria.json` with `staleAfterHours: 24`, `reputation.listed.url: high` and `reputation.listed.domain: medium`. Extend `packages/rules/schema/` and `packages/rules/build/compile.ts`, bump `packages/rules/package.json` to `1.4.0` (MINOR) and update `packages/rules/catalog.lock.json` (makes T004 pass) (depends on T001)
  - Done as: the severities of `reputation.*` live with the others in `data/security/severities.json`, as in 002; `criteria.json` holds only `staleAfterHours`. Only TweetFeed, with its JSON `/v1/month/url` (`tweetfeed-json`), per `validation/sources.md`.
- [X] T006 [P] Add the codes of [api-reputation.md](./contracts/api-reputation.md) «Códigos nuevos» to `packages/core/src/codes.ts`: `reputation.listed.url`, `reputation.listed.domain`, `reputation.not-listed`, `reputation.stale`, `reputation.source.not-loaded`, `reputation.ip-not-supported`, `reputation.disabled` and `reputation.category.{phishing,malware,scam,unwanted,other}`. Add `reputation.disabled` to `ERROR_CODES`. Add their `es` and `en` texts to `packages/i18n/src/es.json` and `en.json`: the text of `reputation.not-listed` must say that not being in these lists does not guarantee the link is safe (FR-004). `packages/contracts/tests/codes-parity.test.ts` must stay green
- [X] T007 [P] Extend `packages/core/tests/unit/registry.test.ts` and then `packages/core/src/registry.ts` ([tool-registry.md](./contracts/tool-registry.md)):
  - `ToolId` gains `'reputation'`, with `runsOn: 'server'`;
  - `ToolContext` gains `lookupReputation?: (keys: ReputationKeys[]) => ReputationObservation[] | { kind: 'disabled' }`;
  - the types `ReputationKeys` and `ReputationObservation` (data-model.md) go in `packages/core/src/tools/reputation/types.ts`.
  - Done as: an observation carries the whole source (fixture sources are not in the catalog), and `lookupReputation` returns `{ observedAt, sources }`, because the core never reads the clock.
- [X] T008 Write `packages/contracts/src/v1/reputation.ts` (request `{ url }`, the same rules as `/v1/inspect`; response `ReputationCheck` of data-model.md, with no verdict field). Extend:
  - `packages/contracts/src/v1/common.ts`: `ToolId`;
  - `packages/contracts/src/v1/batches.ts`: `TOOL_REQUESTS` and `TOOL_RESULTS`;
  - `packages/contracts/src/v1/security.ts`: `parts.reputation`; `'reputation'` in `Finding.tool` and in `scope.checked`.
  - Done as: `chain` gains `stopReason`, because Redirect Inspector has no codes for loops or the hop limit. `Finding.tool` gains `reputation` now. `parts.reputation` and `scope` of Security Analysis stay for T034. Contract 1.8.0.

  Export from `packages/contracts/src/index.ts`, regenerate `packages/contracts/openapi.json` and extend `packages/contracts/tests/divergence.test.ts`, `security.test.ts` and `tool-results.test.ts` so the new schemas match the core types (depends on T007)
- [X] T009 Regenerate the SDK types (`pnpm --filter @urlkit/sdk generate`) and add `reputation(input)` to `packages/sdk/src/client.ts`. `packages/sdk/tests/contract.test.ts` must fail without the method and pass with it (004) (depends on T008)
  - Done as: the method is `checkReputation`, generated from the operationId like the others; nothing written by hand.
- [X] T010 [P] Extend `apps/api/tests/unit/plans.test.ts`, `apps/api/tests/integration/quota.test.ts` and `apps/web/tests/unit/api-limits.test.ts`, then add the bucket `reputation` (research R10):
  - in `apps/api/src/quota/plans.json`, with the same values as `inspect` in each plan: `anonymous` 10/h and 50/day, `trial` 30/h and 150/day, `organization` 100/h and 1 000/day;
  - in `apps/api/src/quota/types.ts`;
  - in `apps/web/src/lib/api-limits.ts`, with its row «URL Reputation».
- [X] T011 [P] Add `reputation: 'reputation'` to the buckets of `apps/api/src/tools/invoke.ts`, with a `reputation` entry in `TOOLS` that throws «not wired» until T020, and extend `apps/api/tests/unit/invoke.test.ts` so every `ToolId` has a bucket
  - Done as: wired straight to `reputationTool`, without a placeholder.

**Checkpoint**: `pnpm lint`, `pnpm typecheck` and `pnpm test` in green; nothing visible changes yet

---

## Phase 3: User Story 1 - Saber si un enlace está en una lista (Priority: P1) 🎯 MVP

**Goal**: comprobar un enlace y su dominio en las fuentes activas, con lista, categoría, fecha y
alcance, en la API y en una página

**Independent Test**: con `REPUTATION_SNAPSHOT_DIR=apps/api/tests/fixtures/reputation`, una URL de
`fixture-urls.txt` sale `listed` por URL con gravedad alta; una de un subdominio de `fixture-domains.txt`,
por dominio con gravedad media; otra, no listada con su aviso de alcance (quickstart, escenarios 1–6
y 9)

### Tests for User Story 1 ⚠️

- [X] T012 [P] [US1] Write `packages/core/tests/unit/reputation/keys.test.ts` (research R5).

  `reputationKeys(url)` returns:
  - **`url`**: the host in lower-case ASCII, the port only if not the default, the path (`/` when empty) and the query; no scheme, fragment or credentials;
  - **`domains`**: from the host up to the registrable domain, never the public suffix;
  - **`isIp`**.

  Vectors:
  - `HTTPS://Ejemplo.COM/a?b=1#x` and `http://ejemplo.com/a?b=1` give the same key;
  - a Unicode IDN and its Punycode give the same key;
  - `https://user:pw@a.b.example.co.uk:8443/` gives `a.b.example.co.uk:8443/` and the domains `a.b.example.co.uk`, `b.example.co.uk`, `example.co.uk`;
  - a public IPv4 gives `isIp: true` and a single domain key;
  - an unparseable line returns an error, never a partial key.
- [X] T013 [P] [US1] Write `packages/core/tests/unit/reputation/check.test.ts`, using synthetic observations and a fixed `observedAt` (research R6, data-model.md «Resultado»):
  - a URL hit gives `listed` with `match: "url"`, and a domain hit gives `match: "domain"` with `matchedDomain`;
  - a domain match is never inferred from a URL list;
  - a source `not-loaded` gives `not-consulted` with `reputation.source.not-loaded`, never `not-listed` (FR-003);
  - an IP target on a source with `matchesIp: false` gives `not-applicable` with `reputation.ip-not-supported`;
  - `categoryMap` turns the source category into URLkit's, with the original kept as `originalCategory`, and `*` as the default;
  - `stale` is true when `observedAt − dataAsOf > staleAfterHours`, and then there is a `reputation.stale` finding of severity `info`;
  - severities come from the criteria;
  - `summary` is `reputation.not-listed` only if at least one source was consulted and nothing is listed;
  - two sources that disagree are both shown as they are;
  - the result has no `safe` or `verdict` field (FR-004);
  - the same inputs always give the same output.
- [X] T014 [P] [US1] Write `apps/api/tests/unit/reputation/snapshot.test.ts` (research R2, R9; data-model.md «Instantánea»):
  - a snapshot built from `fixture-urls.txt` and `fixture-domains.txt` stores 8-byte SHA-256 digests, sorted, in one `Buffer` per kind, and finds each fixture key by binary search;
  - lines longer than 8 KiB and unparseable lines are skipped and counted;
  - `version` is `<dataAsOf>/<12 hex of the file's sha256>`;
  - `fixture-tweetfeed.json` keeps only `type: "url"` entries; the first tag with a translation in `categoryMap` gives the category, `*` gives the rest, and a repeated URL keeps its first appearance; nothing from `external` is kept;
  - a snapshot is rejected if it is empty (`fixture-empty.txt`), has fewer than 10 % of the previous entries or has more than 50 % unparseable lines (`fixture-broken.txt`).
- [X] T015 [P] [US1] Write `apps/api/tests/integration/reputation-refresh.test.ts`, against a local HTTPS server serving the fixture lists (research R3, R8, R9; [sources-catalog.md](./contracts/sources-catalog.md) «Modos de fallo»):
  - the first refresh loads each source;
  - a later failure (timeout, `500`, a body over 64 MiB, a rejected snapshot) keeps the previous snapshot and logs only `sourceId`, the outcome, the count and the duration, with no URL;
  - `dataAsOf` comes from `Last-Modified`, and a `200` without it is rejected, keeping the previous snapshot (decision of 2026-11-27);
  - downloads send `If-None-Match` with the previous `ETag`, and a `304` keeps the snapshot and its `dataAsOf`;
  - refreshes follow `refreshMinutes` ±20 % with a fake clock;
  - `lookupReputation` never fetches and is synchronous;
  - downloads go through `safeFetch` (a source host resolving to a private address is blocked);
  - `REPUTATION_SNAPSHOT_DIR` reads the files from disk;
  - with `NODE_ENV=production` and `REPUTATION_SNAPSHOT_DIR` set, or with an unknown id in `REPUTATION_SOURCES`, the server refuses to start.
  - Done as: no real HTTPS server. The real `safeFetch` runs with a stub resolver and transport (SSRF block, `If-None-Match`, size, statuses), plus the fixture directory.
- [X] T016 [P] [US1] Write `apps/api/tests/contract/reputation.test.ts` against `openapi.json` ([api-reputation.md](./contracts/api-reputation.md)):
  - `200` for a listed URL, a domain match and a non-listed URL;
  - `400` for `url.invalid`, `url.too-long` and `url.unsupported-scheme`;
  - `200` with `chain.reason` `inspect.blocked.*` and no hop consulted for `http://127.0.0.1/`;
  - `429` after the anonymous limit, while `/v1/inspect` still works;
  - `503` `reputation.disabled` without `REPUTATION_SOURCES`;
  - `?lang=es` adds `text`;
  - `catalogVersion` is `1.4.0`.
  - Done as: against the published `openapi.json` (`conforms`), with the real adapter loaded from the fixtures. It caught a contract bug: `summary` was `MessageRef.nullable()`, which the generator writes as an `allOf` that rejects `null`; it is now a union with `z.null()`. `url.too-long` is checked by status: the body limit can answer it before the route.
- [X] T017 [P] [US1] Extend `apps/api/tests/integration/privacy.test.ts` and `observability.test.ts`: after reputation checks, no log line, span or error report contains a URL, a full host below the registrable domain or a client IP (SC-006)
- [X] T018 [P] [US1] Write `apps/web/tests/e2e/reputation.spec.ts` with axe, at 320 px, in dark mode and with the keyboard (FR-050, FR-051), against the API with `REPUTATION_SNAPSHOT_DIR`:
  - a listed link shows the source, the category, the data date and the removal link, and the listed URL is text, not an active link;
  - a non-listed link shows the scope text **next to the result**, with the sources consulted and that it does not mean safe;
  - with reputation off, the page says it is not available.
  - Done as: like the other e2e tests, the API is mocked with `page.route`, so `playwright.config.ts` does not change. It caught a FR-051 violation: `InertLink` makes any http(s) URL an active link, so `ReputationResult.vue` now shows every URL as plain text. `headers.spec.ts` gains `reputation` in its list of pages.

  Wire the env into the e2e server start in `apps/web/playwright.config.ts`.

### Implementation for User Story 1

- [X] T019 [US1] Write `packages/core/src/tools/reputation/keys.ts` (makes T012 pass) and `packages/core/src/tools/reputation/check.ts` (`checkReputation(chain, observations, catalog, observedAt)`, makes T013 pass), using the existing WHATWG parse and `analyzeHost`. No clock, network or text
- [X] T020 [US1] Write `packages/core/src/tools/reputation/index.ts` (`reputationTool`, `runsOn: 'server'`). For this story, `run` checks only the input URL as a one-hop chain; US2 adds the redirects. Export it from `packages/core/src/tools/index.ts` and `packages/core/src/index.ts`, register it, and replace the placeholder in `apps/api/src/tools/invoke.ts` with `reputationTool.run(input, { lookupReputation: d.reputation.lookup, catalog: d.catalog })`, adding `reputation` to `ToolDeps`
  - Done as: `run` already follows the chain (T029). It looks up a hop that no longer resolves (`inspect.blocked.unresolvable`): the lookup is local, and taken-down phishing pages are exactly those. Recorded in data-model.md.
- [X] T021 [US1] Write `apps/api/src/probes/reputation/snapshot.ts` (makes T014 pass), using `reputationKeys` from the core to parse each line
- [X] T022 [US1] Write `apps/api/src/probes/reputation/sources.ts` (the active sources from the catalog and `REPUTATION_SOURCES`, or from `REPUTATION_SNAPSHOT_DIR` outside production) and `apps/api/src/probes/reputation/refresh.ts` (a timer per source with ±20 % jitter, independent of requests; downloads with `safeFetch`, `https` only, 64 MiB and 60 s; keeps the last good snapshot; `lookup(keys)`). Makes T015 pass
- [X] T023 [US1] Wire it in:
  - `apps/api/src/app.ts`: `AppDeps.reputation`, with `{ kind: 'disabled' }` when no source is active;
  - `apps/api/src/server.ts`: the env validation of R8 and starting the refresh;
  - `apps/api/src/batch/worker.ts`: its own refresh.
- [X] T024 [US1] Write `apps/api/src/routes/v1/reputation.ts` as a thin route: validate, identify, quota (`reputation`), invoke, measure, respond. Register it in `apps/api/src/app.ts`. Traces carry at most the registrable domain, as `headers.ts` does. Makes T016 and T017 pass
  - Done as: route written and registered; its contract test is T016, still open.
- [X] T025 [US1] Write the web side:
  - `apps/web/src/results/ReputationResult.vue`: per hop, one row per source with its state, category and data date; the final destination highlighted; the scope next to the result; listed URLs with `InertLink`; the removal link;
  - `apps/web/src/islands/ReputationIsland.vue`, following `SecurityIsland.vue`: calls `POST /v1/reputation` only on submit, with a share link and `track('reputation', …)`;
  - `apps/web/src/pages/[lang]/reputation.astro`.
  - Done as: page, island, result, texts, ANALYSIS_TOOLS, `ServerTools`, `HistoryIsland`, the icon in `ToolIcon.vue`; the metrics already take `ToolIdSchema`. Checked in the browser against fixtures (`api-reputation` and `web-reputation` in `.claude/launch.json`); its e2e is T018, still open.

  Add the tool to `apps/web/src/lib/api.ts` (`ServerTools`), `apps/web/src/lib/tools.ts` (`ANALYSIS_TOOLS`), the navigation and the page texts in `packages/i18n`. Extend the metrics event `enum` in `packages/contracts` with `reputation`. Makes T018 pass
- [X] T026 [US1] Add the size budget of the new page to `apps/web/.size-limit.mjs` and the page to `apps/web/lighthouserc.json`
  - Done as: `.size-limit.mjs` already measures every built page, without a list: `/es/reputation/` loads 130.15 KB gzipped of the 150 KB. Lighthouse gains `/es/reputation/` and passes.

**Checkpoint**: quickstart, escenarios 1–6, 9, 13 y 14. **Primer lanzamiento posible de la 010**

---

## Phase 4: User Story 2 - Comprobar también adónde lleva el enlace (Priority: P2)

**Goal**: seguir la cadena de redirecciones con las reglas de Redirect Inspector y dar la reputación
de cada salto

**Independent Test**: un servidor local que redirige a una URL de `fixture-urls.txt`; el salto final
sale `listed` y el primero `not-listed` (quickstart, escenarios 7 y 8)

### Tests for User Story 2 ⚠️

- [X] T027 [P] [US2] Extend `packages/core/tests/unit/reputation/check.test.ts` with synthetic chains:
  - every reached hop gets its own row, in order, and `finalUrl` is the last reached one;
  - a chain stopped by `blocked`, `timeout`, `loop` or `max-hops` gives `chain: { state: 'incomplete', reason }` with the reason Redirect Inspector uses, and the hops before it are still checked;
  - a hop blocked by the SSRF protection has no row;
  - the `hop` parameter of each finding is the index of its hop.
  - Done as: in `packages/core/tests/unit/reputation/tool.test.ts`.
- [X] T028 [P] [US2] Extend `apps/api/tests/contract/reputation.test.ts` and `apps/api/tests/integration/reputation-refresh.test.ts` with a local redirecting server:
  - a shortener to a listed URL;
  - a redirect to `127.0.0.1` (blocked, and not looked up);
  - a loop.
  - Done as: `apps/api/tests/integration/reputation-chain.test.ts`, with a local HTTP server, the real chain probe and `safeFetch`, and a list holding both destinations. The blocked one is never looked up although it is listed. The 161 shared SSRF vectors still pass.

  The SSRF vectors of `tests/ssrf-vectors/` already run against `fetchChain`; check they still pass (SC-003).

### Implementation for User Story 2

- [X] T029 [US2] Extend `reputationTool.run` in `packages/core/src/tools/reputation/index.ts` to take the chain from `ctx.fetchChain(url, { body: 'none' })` and pass it to `checkReputation`. Give it `fetchChain: d.chainFetcher()` in `apps/api/src/tools/invoke.ts` (makes T027 and T028 pass)
  - Done as: in T020.
- [X] T030 [US2] Show the chain in `apps/web/src/results/ReputationResult.vue`: one block per hop, the final one highlighted, and where and why the chain stopped. Extend `apps/web/tests/e2e/reputation.spec.ts` with a redirecting link
  - Done as: the result already showed the chain (T025). The e2e covers the redirect in its first case and adds a chain stopped by a blocked destination.

**Checkpoint**: quickstart, escenarios 7–8

---

## Phase 5: User Story 3 - Ver la reputación dentro de Security Analysis (Priority: P3)

**Goal**: las coincidencias como hallazgos de Security Analysis, y la reputación entre lo comprobado
cuando se pudo consultar

**Independent Test**: Security Analysis de una URL de `fixture-urls.txt` da `reputation.listed.url`
con `tool: "reputation"` y `scope.checked` con `reputation`; con la función desactivada, el resultado
es el de hoy (quickstart, escenarios 6 y 10)

### Tests for User Story 3 ⚠️

- [X] T031 [P] [US3] Extend `packages/core/tests/unit/security-review.test.ts` and `security-targets.test.ts` (research R7):
  - `parts.reputation` complete with a URL hit gives a `reputation.listed.url` finding, `tool: 'reputation'`, ordered by severity with the rest and after `dns` on ties (`TOOL_ORDER` gains `reputation` last);
  - with at least one source consulted, `scope.checked` includes `reputation` and `scope.notChecked` does not;
  - with the part `skipped` (`reputation.disabled`, or every source `not-loaded`), `scope.notChecked` still includes `reputation`;
  - there is still no score or verdict (002, FR-064).
- [X] T032 [P] [US3] Extend `apps/api/tests/contract/security.test.ts`:
  - the response with reputation on and off matches `openapi.json`;
  - one Security Analysis request still charges one `security` use and no `reputation` use (FR-037);
  - the time budgets of `SECURITY_BUDGETS` are unchanged.
  - Done as: against the published contract (`conforms`). After a Security Analysis request, `/v1/reputation` still has its 10 uses.
- [X] T033 [P] [US3] Extend `apps/web/tests/e2e/security.spec.ts`:
  - a listed link shows the reputation finding with a link to URL Reputation;
  - «Qué no se ha comprobado» no longer names reputation;
  - with reputation off, the page is as before.

### Implementation for User Story 3

- [X] T034 [US3] Extend `packages/core/src/tools/security/review.ts` and `targets.ts`:
  - `ReviewParts.reputation`;
  - `FindingTool`, `PartName`, `PART_TOOL` and `TOOL_ORDER` with `reputation`;
  - `scope` as in research R7.
  - Done as: `ReviewParts.reputation` is optional: without it the review behaves as before, with the part `skipped` by `reputation.disabled`. The chain is looked up with `reputationOfChain`, shared with URL Reputation. The part counts as checked only if a list was consulted for a hop actually reached. Findings gain `sourceName` (and the texts use it), so Security Analysis names the list without knowing the sources; recorded in contracts/api-reputation.md.

  In `packages/core/src/tools/security/index.ts`, call `checkReputation` on the chain it already has, using `ctx.lookupReputation`, without a second fetch. A missing or `disabled` `lookupReputation` gives `skipped` with `reputation.disabled`. Makes T031 pass
- [X] T035 [US3] Add `lookupReputation` to `apps/api/src/probes/security.ts` (`SecurityAdapters`) and to the `securityAdapters` wiring in `apps/api/src/app.ts` (makes T032 pass)
  - Done as: `lookupReputation` is optional in `SecurityAdapters`, because the tests that build adapters without reputation must keep working; the server and the worker always pass it.
- [X] T036 [US3] Show the reputation findings and the new scope in `apps/web/src/results/SecurityResult.vue`, with the tool link to `reputation`, and add their texts (makes T033 pass)
  - Done as: `SecurityResult.vue` only gains the part in `PARTS`; the finding, its link to URL Reputation and the scope come from what it already did. Text `ui.security.part.reputation`.

**Checkpoint**: quickstart, escenarios 6 y 10; SC-009

---

## Phase 6: User Story 4 - Usarlo desde la API, en lotes y en el historial (Priority: P4)

**Goal**: la comprobación en lotes, en el historial y en los informes, igual que la de la API

**Independent Test**: la misma URL por la API y en un lote da los mismos códigos y versiones; guardar
en el historial no vuelve a consultar (quickstart, escenarios 11 y 12)

### Tests for User Story 4 ⚠️

- [X] T037 [P] [US4] Extend `apps/api/tests/unit/batch/` and `apps/api/tests/contract/batches.test.ts`:
  - a batch with `reputation` entries is accepted;
  - each entry charges the batch quota like any other tool;
  - its result equals the `/v1/reputation` response for the same snapshot and `observedAt`.
  - Done as: a case in `tests/contract/batches.test.ts` (accepted, counted in the batch quota, the individual limit untouched). Equality with the endpoint is in `tests/batch-equivalence.test.ts`.
- [X] T038 [P] [US4] Extend `apps/api/tests/contract/history-save.test.ts` and `history-read.test.ts`:
  - a `reputation` 200 result is saved and read back unchanged, with key order kept;
  - saving makes no lookup and no network call (FR-041);
  - an invalid result is rejected with the tool's schema.
  - Done as: the harness already saves and reads `reputation` like every tool. A test counts the lookups while saving (none) and refuses a broken result.
- [X] T039 [P] [US4] Extend `apps/api/tests/unit/reports/` and `apps/api/tests/fixtures/report-vectors.json`: `ROW_COLUMNS.reputation` is `[v('final'), v('listed'), v('not_consulted'), c('matches')]`, giving the CSV columns `reputation_final`, `reputation_listed`, `reputation_not_consulted`, `reputation_matches_codes` and `reputation_matches_text`. Building a report makes no lookup. The `URLkit-Report-Format` MINOR goes up by one
  - Done as: a case in `tests/unit/reports/rows.test.ts` with the counts and the CSV columns. The hostile vectors already go through every tool's writers.
- [X] T040 [P] [US4] Extend `apps/web/tests/e2e/history-save.spec.ts` and `tool-results.ts`: «Guardar en el historial» under a reputation result saves it, and the history shows it with `ReputationResult.vue`

### Implementation for User Story 4

- [X] T041 [US4] Make T037 pass in `apps/api/src/batch/` if anything beyond `invokeTool` and `bucketOf` is needed (it should not be; say so in the task's «Done as»)
  - Done as: nothing beyond `invokeTool` and `bucketOf`; `tests/batch-equivalence.test.ts` covers `reputation`.
- [X] T042 [US4] Make T038 pass through `TOOL_REQUESTS` and `TOOL_RESULTS` (T008), and add `reputation` to the history filters of `apps/web/src/islands/HistoryIsland.vue` and `apps/api/src/routes/v1/history.ts` if they list tools
  - Done as: nothing to change. The history filter comes from `RESULTS` (T025) and the API validates with `TOOL_REQUESTS`/`TOOL_RESULTS` (T008).
- [X] T043 [US4] Add `ROW_COLUMNS.reputation` and its row in `apps/api/src/reports/rows.ts`, the column texts in `@urlkit/i18n/report` (`packages/i18n/src/report.{es,en}.json`) and the format bump in `apps/api/src/presentation/report-csv.ts` (makes T039 pass)
  - Done as: `URLkit-Report-Format` 1.1.0, with the three tests that pinned 1.0.0 updated; T039, its tests, is still open.
- [X] T044 [US4] Add `SaveToHistory` under `ReputationResult.vue` in `ReputationIsland.vue` (makes T040 pass)
  - Done as: in T025.

**Checkpoint**: quickstart, escenarios 11–12

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T045 [P] Add the «Enviar a» lists of [tool-registry.md](./contracts/tool-registry.md):
  - `reputation` → `inspect`, `security`, `explain`, `headers`;
  - `inspect`, `explain` and `security` → `reputation`.
  - Done as: plus a `SendTo` in `ReputationIsland.vue`, which did not have one. It sends the input, which is what the person checked.

  Update `apps/web/tests/e2e/navigation.spec.ts`.
- [X] T046 [P] Write `apps/api/tests/integration/reputation-egress.test.ts` (SC-005, research R12): with every fixture source loaded from a local HTTPS server, record every outbound connection during 200 checks of varied URLs. The test fails if:
  - any connection goes to a source host outside the refresh schedule;
  - the number of downloads changes with the number of checks;
  - any request to a source carries a query, a body or a header derived from a checked URL.
  - Done as: with the real adapter and the fixture lists read from disk, recording every download, and fake timers for the schedule. The first refresh needs turns of the event loop (`setImmediate`, not faked) before it schedules the next one.
- [X] T047 [P] Update `docs/privacidad.md` (FR-024):
  - a «Reputación» section: what reaches URLkit (the URL, as in the other network tools); that nothing about it goes to the sources, because the lists are downloaded and checked locally; when and how they are downloaded; what a source sees (a URLkit IP downloading its file on a schedule);
  - the rows of the activable sources in «Proveedores y qué registran», with their host and _por confirmar_ where the source does not say what it logs;
  - the date and the versions list.
- [X] T048 [P] Update `docs/arquitectura.md` §2, v3 table: «Reputación — listas descargables de licencia abierta, en la memoria de cada proceso, sin dependencias nuevas» (research R1–R2), plus a row in the versions table
- [X] T049 [P] Update `infrastructure/README.md`: the two variables; that reputation is off until `REPUTATION_SOURCES` is set; that downloads go to public hosts on 443, already allowed by egress-guard; the memory budget of 64 MiB per process (`api` and `batch-worker`)
- [X] T050 [P] Write `specs/010-url-reputation/validation/usability.md` with the SC-007 protocol and a rehearsal without participants, and update `specs/002-v2-network-analysis/validation/session-day.md`. The protocol belongs to group A, right after Security Analysis (002/T098b). The participants must say whether a test link is listed, and explain what «no listado» means
  - Done as: the material was rehearsed in the preview with the fixture lists (R1). R2 is covered by the e2e. `session-day.md` gains the block, the R1 and R2 links and the API's variables; group A goes from 38 to 42 minutes of a 45-minute block.
- [X] T051 [P] Write `apps/api/scripts/reputation-reference.ts` (quickstart «Contra las fuentes reales»):
  - sample 50 entries of each real snapshot and 50 URLs absent from every snapshot;
  - check them through `invokeTool('reputation', …)` and compare with each list (SC-002);
  - print the snapshots' memory and the check times (SC-001).
  - Done as: it never visits a URL of a list: the chain is replaced by one hop that answered, so it measures the lookup; the chain time is 002's SC-001.
- [X] T052 Run `apps/api/scripts/reputation-reference.ts --sample 50` against the activable sources and record the result in `specs/010-url-reputation/validation/reference-sets.md`: matches, memory against 64 MiB, and p95 against 5 s (depends on T001 and T051)
  - Done as: 100/100 (TweetFeed, 3 067 URL entries), +4.59 MiB of heap, lookup p95 0.23 ms; in `validation/reference-sets.md`.
- [X] T053 [P] Update `CLAUDE.md` with a paragraph «La v3, octava parte»:
  - downloaded lists checked in memory, and nothing about the link leaves;
  - off without `REPUTATION_SOURCES`, also in production;
  - the sources are catalog data (1.4.0) and need their licence checked (`validation/sources.md`);
  - Security Analysis keeps `security.not-checked.reputation` when no source was consulted.
  - Done as: the 010 paragraph, and «diez» becomes «once» where it counts the tools. «Lo que todavía no existe» did not name reputation.

  Remove «reputación» wherever it is still listed as missing.
- [X] T054 Run the quality gates and record them in `specs/010-url-reputation/validation/quality-gates.md`: `pnpm lint`, `pnpm typecheck`, `pnpm boundaries`, `pnpm test` with `DATABASE_URL`, `REDIS_URL`, `SMTP_URL` and `MAILPIT_URL`, `PW_CHANNEL=chrome pnpm test:e2e`, `pnpm build`, `pnpm size`, `pnpm lhci` and `infrastructure/check-selfhosted.sh`. SC-008: with reputation off, every existing test passes without changes to what it already returned
  - Done as: in `validation/quality-gates.md`. The stack was rebuilt with `POSTGRES_PORT=5433` and `SMTP_URL=smtp://mailpit:1025`, which on this machine are passed at start-up. The text of `reputation.not-listed` was fixed: it said «de las 1 listas».
- [X] T055 Run the quickstart scenarios 1–14 against the rebuilt `selfhosted` profile, with `REPUTATION_SNAPSHOT_DIR`, and record them in `specs/010-url-reputation/validation/quickstart.md`
  - Done as: against the stack with the real TweetFeed (`REPUTATION_SNAPSHOT_DIR` stops production): scenarios 3, 7, 9, 10 and 14 there; those that need a listed URL point to the tests that cover them. No real TweetFeed URL was checked through the API, because that would visit a real phishing link.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies. T001 gates T005, and through it every source that is activated.
- **Foundational (Phase 2)**: depends on Setup and BLOCKS all user stories.
- **US1 (Phase 3)**: depends on Foundational.
- **US2 (Phase 4)**: depends on US1 (`check.ts`, `reputationTool`).
- **US3 (Phase 5)**: depends on US1. It is independent of US2: Security Analysis already has its chain.
- **US4 (Phase 6)**: depends on US1. It is better after US2, so that batch and history results already have hops.
- **Polish (Phase 7)**: depends on the stories it covers. T052, T054 and T055 come last.

### Within Each User Story

- Tests first and failing → core → probe → route → web.
- The existing tools, accounts, batches, history, reports and payments tests stay green at every checkpoint (SC-008).

### Within Foundational

- T004 → T005 (catalog, after T001).
- T007 → T008 → T009 (registry, contract, SDK).
- T006, T010 and T011 in parallel with them.

### Parallel Opportunities

- Setup: T002 and T003 in parallel with T001.
- Foundational: the three chains above in parallel.
- US1: tests T012–T018 in parallel; then T019 → T020, T021 → T022 → T023 → T024, and T025 → T026.
- US2: T027 and T028 in parallel.
- US3: T031–T033 in parallel; then T034 → T035, and T036.
- US4: T037–T040 in parallel; then T041–T044.
- Polish: T045–T051 and T053 in parallel.

## Parallel Example: User Story 1

```bash
# Todas las pruebas de la US1 a la vez (fallan hasta implementar):
T012 packages/core/tests/unit/reputation/keys.test.ts
T013 packages/core/tests/unit/reputation/check.test.ts
T014 apps/api/tests/unit/reputation/snapshot.test.ts
T015 apps/api/tests/integration/reputation-refresh.test.ts
T016 apps/api/tests/contract/reputation.test.ts
T017 apps/api/tests/integration/privacy.test.ts y observability.test.ts
T018 apps/web/tests/e2e/reputation.spec.ts

# Después, núcleo y sonda en paralelo:
T019 packages/core/src/tools/reputation/{keys,check}.ts
T021 apps/api/src/probes/reputation/snapshot.ts
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1, starting with T001: without at least one activable source there is nothing to ship.
2. Phase 2.
3. Phase 3 (US1).
4. **Stop and validate**: quickstart scenarios 1–6, 9, 13 and 14. The tool is usable on its own.

### Incremental Delivery

1. US1: a link and its domain. First release.
2. US2: the redirect chain, the most common phishing case.
3. US3: Security Analysis gains reputation and loses «no se consulta reputación».
4. US4: batches, history, reports and SDK.

Each story adds value without breaking the previous ones.

### Notes

- [P] = ficheros distintos, sin dependencias pendientes.
- La etiqueta [Story] lleva cada tarea a su historia.
- Al cerrar una tarea, se marca `[X]` y, si se hizo de otra forma, se añade «Done as:», como en 009.
- **Nunca commitear** (`CLAUDE.md`): la persona agrupa los cambios.
- El despliegue va con el del resto de la plataforma (001/T111–T114).
