---

description: "Task list for URLkit v3, part 3 (batch analysis)"
---

# Tasks: Versión 3 de URLkit, tercera parte — análisis por lotes

**Input**: Design documents from `/specs/005-batch-analysis/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUIDOS. El Principio VI exige pruebas primero, pruebas de contrato e integración
contra los servicios reales. Escribe cada prueba, comprueba que falla y solo entonces implementa.

**Organization**: las tareas se agrupan por historia de usuario, para poder implementar y probar
cada una por separado.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (ficheros distintos, sin dependencias pendientes)
- **[Story]**: historia de usuario a la que pertenece (US1–US3)
- Cada descripción incluye la ruta exacta del fichero

## Path Conventions

Es el monorepo de las features 001–004 (ver [plan.md](./plan.md), "Source Code"). Las rutas son
relativas a la raíz del repositorio. Los identificadores de tarea son de esta feature: `T001` aquí
no es el de otra; cuando se cita otra se escribe "003/T*nnn*".

Los identificadores son definitivos. Si más adelante hace falta una tarea nueva, lleva sufijo de
letra (`T012a`) y no se renumera nada (`CLAUDE.md`).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: decisión de arquitectura documentada y el proceso de trabajo en desarrollo y en Compose

- [X] T001 Update `docs/arquitectura.md`, **before any code**:
  - in the "Versión 3 — plataforma" table, replace the "Cola de trabajos" row ("arq (Python) o BullMQ (Node), según el servicio dueño") with a queue in PostgreSQL owned by `apps/api` (`batch_items` reclaimed with `FOR UPDATE SKIP LOCKED`), and say why in one sentence: durable without a new dependency, entries and results in one store (research R1);
  - add to the same table a row for the batch worker: a separate process of the API image, `apps/api/src/batch/worker.ts`, so analysis does not compete with individual requests (research R2);
  - in §5, say in the "Servicio ↔ PostgreSQL (v3)" row that it also covers the batch tables;
  - add a changelog row `1.7.0 | 2026-11-17`. Do not touch anything else
- [X] T002 [P] Add the `batch-worker` service to `docker-compose.yml`: same `build` as `api`, `command: ['node', 'apps/api/src/batch/worker.ts']`, `logging: *logging`, profiles `full` and `selfhosted`, `restart: unless-stopped`, the same `DATABASE_URL`, `REDIS_URL` and `QUOTA_SECRET` as `api`, `BATCH_CONCURRENCY: ${BATCH_CONCURRENCY:-8}`, `depends_on: postgres: { condition: service_healthy }`, networks `[internal, egress]` (so `egress-guard` applies the same rules) and **no published port** (research R2). Add `BATCH_CONCURRENCY` to `.env.example` with a comment
  - Done as: the worker gets only `DATABASE_URL`, `BATCH_CONCURRENCY`, `SENTRY_DSN` and `OTEL_EXPORTER_OTLP_ENDPOINT`. It never touches quotas or pseudonyms, so `REDIS_URL` and `QUOTA_SECRET` would be unused.
- [X] T003 [P] Add the script `"worker": "node src/batch/worker.ts"` to `apps/api/package.json`, and make its `dev` script start the API and the worker, both with `--watch`, with no new dependency (for example a small `apps/api/scripts/dev.ts` that spawns both and forwards signals). `pnpm dev` at the root must keep starting the web and, through `@urlkit/api dev`, both processes. Development and production differ only in `.env` (research R2)
  - Done as: `apps/api/scripts/dev.ts`. Without `DATABASE_URL` the worker logs `batch.disabled` and exits 0, and the API keeps running.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: tablas de lotes, contrato ampliado, una sola forma de invocar cada herramienta e
interfaz del almacén de lotes

**⚠️ CRITICAL**: ninguna historia puede empezar hasta terminar esta fase

- [X] T004 Extend `apps/api/tests/integration/db.test.ts` (skipped without `DATABASE_URL`, required in CI). Migrating up creates `batches` and `batch_items` with exactly the columns, types, keys and constraints of [data-model.md](./data-model.md), including:
  - `batches.status` limited to `queued`, `running`, `completed`, `cancelled`; `tool` limited to the ten `ToolId`; `done_count + error_count <= item_count`; `finished_at` set only in `completed` and `cancelled`;
  - `batch_items` primary key `(batch_id, position)`, `ON DELETE CASCADE` from `batches`, `status` limited to `pending`, `running`, `done`, `error`, `attempt` between 0 and 3, `lease_until` set only in `running`;
  - the indexes of data-model.md;
  - `batches` has no column that could hold a URL, and URLs can only live in `batch_items.input` and `batch_items.result`;
  - deleting a batch deletes its items; migrating down `0002-batches` removes only the two new tables and leaves those of the 003 intact; the columns match the Kysely `Database` interface. Confirm it fails
  - Done as: `migrateDownOnce()` added to `apps/api/src/db/migrate.ts` to revert `0002-batches` alone. `batch_items` also requires `result` and `finished_at` together with `done`/`error`.
- [X] T005 Write `apps/api/src/db/migrations/0002-batches.ts` with `up` and `down` for the two tables of data-model.md, add them to the `Database` interface in `apps/api/src/db/schema.ts` and register the migration in `apps/api/src/db/migrate.ts` (makes T004 pass)
- [X] T006 [P] Write `packages/contracts/src/v1/batches.ts` with the Zod schemas of [contracts/api-batches.md](./contracts/api-batches.md): `BatchCreateRequest` (`tool`, optional `options`, `items` with at least one element; the per-plan maximum is checked by the route), `Batch`, `BatchList`, `BatchResults` (items with `position`, `status` in `done` / `error` / `pending` / `skipped`, `result` or `error`, and `nextCursor`), and the query schemas (`cursor`, `limit`, `lang`). Export them from `packages/contracts/src/index.ts`
- [X] T007 [P] In `packages/contracts/src/errors.ts`, add `batch.not-found`, `batch.finished` and `batch.unavailable` to `CONTRACT_CODES`, and change the comment of `auth.missing`: it is now used by `/v1/batches` (research R11). No texts in `packages/i18n` (003/T012)
- [X] T008 Declare the six operations of [contracts/api-batches.md](./contracts/api-batches.md) in `packages/contracts/src/openapi.ts` with the tag `batches` (never `tools`, research R12), with every status, header (`Location`, `Retry-After`, `RateLimit-*`, `WWW-Authenticate`) and code of the contract. Regenerate `packages/contracts/openapi.json` with `pnpm --filter @urlkit/contracts build` and check that no existing operation changed
  - Done as: `packages/contracts/tests/security.test.ts` now requires `[{ apiKey: [] }]` on the batch operations and keeps the anonymous option everywhere else; `divergence.test.ts` writes the operations and schemas of `contracts/api-batches.md` (prose) as data. Contract version 1.3.0. Only the `MessageCode` and `ErrorCode` enums of existing components grew.
- [X] T009 Regenerate the SDK types with `pnpm --filter @urlkit/sdk generate` and run `pnpm --filter @urlkit/sdk exec vitest run`: the contract test passes and the coverage test still asks only for the ten `tools` methods (research R12). Do not add batch methods to `packages/sdk/src/`
  - Done as: `packages/sdk/tests/contract.test.ts` replaced the fixed `"version": "1.2.0"` with a pattern, so the test does not depend on the contract version.
- [X] T010 Write `apps/api/tests/unit/invoke.test.ts`: for each of the ten `ToolId`, `invokeTool(tool, input, deps)` calls that tool's `run` from the core with the context its route builds today (catalog, `fetchHop`, `fetchChain`, `probeTls`, `queryDns`, `parseHtml` and the Security Analysis adapters), and `bucketOf(tool)` returns the quota bucket its route uses today (`local` for clean, parse, diff and explain; its own for the other six). Confirm it fails
- [X] T011 Write `apps/api/src/tools/invoke.ts` with `invokeTool()` and `bucketOf()` (research R3), and change step 4 of the ten routes in `apps/api/src/routes/v1/{clean,parse,diff,explain,inspect,headers,metadata,tls,dns,security}.ts` to call it. Keep each route's span, `measure()` and `localize()` where they are. Makes T010 pass; `apps/api/tests/contract/` (including `anonymous-unchanged.test.ts`) and `apps/api/tests/integration/` stay green without changing any expected value
- [X] T012 Write `apps/api/src/batch/store.ts`: the `BatchStore` interface (create a batch with its items in one transaction, get and list by organization, read items by position range, claim items, write an item's outcome, cancel, delete, delete expired, count active batches of an organization) and `MemoryBatchStore` for tests, like `MemoryKeyStore` in the 003. Write `apps/api/tests/batch-store-behaviour.ts` with the behaviour cases both stores must pass, like `apps/api/tests/key-store-behaviour.ts`
  - Done as: the turns between batches (research R6) are already in `claim()` of both stores: the active batch served longest ago goes first. T042 adds only the per-destination limit.

**Checkpoint**: las tablas migran arriba y abajo, el contrato publica las seis operaciones, el SDK
sigue en verde y las diez rutas usan `invokeTool()` sin cambiar ninguna respuesta.

---

## Phase 3: User Story 1 - Enviar una lista de URLs y recoger los resultados (Priority: P1) 🎯 MVP

**Goal**: una organización con clave crea un lote, el proceso de trabajo lo analiza y la
organización recoge un resultado por entrada, en orden, idéntico al de su endpoint.

**Independent Test**: quickstart, escenarios 1–5.

### Tests for User Story 1 ⚠️

> **Escribe estas pruebas primero y comprueba que fallan**

- [X] T013 [P] [US1] Extend `apps/api/tests/unit/plans.test.ts`: `plans.json` with the new `batch` section validates against `plans.schema.json`; `organization` has `itemsPerDay: 10000`, `itemsPerBatch: 1000`, `concurrentBatches: 3`; `anonymous` has no `batch` section; `batch` does not fall back to `anonymous` and `batchLimitsFor()` returns `undefined` for a plan without it (data-model.md, "Planes"); the schema rejects a `batch` with a missing field, a zero or an extra property
- [X] T014 [P] [US1] Extend `apps/api/tests/integration/quota.test.ts` (memory store) and `apps/api/tests/integration/valkey.test.ts` (Valkey, `RedisStore`): `consume(subject, 'batch', planId, amount)` adds `amount` in one step on the daily window; when the total would pass `itemsPerDay` it is undone, nothing stays reserved and the decision is `allowed: false` with `retryAfterSeconds` until the end of the day; `amount` defaults to 1, so every existing call behaves as today (research R7)
  - Done as: `consume(subject, bucket, planId, amount)` is a reservation only when `amount` is given; `refund()` also takes an amount, to give back a reservation the store refused.
- [X] T015 [P] [US1] Write `apps/api/tests/unit/batch/service.test.ts` against `MemoryBatchStore` and an injected clock (research R4, R9, R10):
  - `create()` stores `{ ...options, ...item }` for every item in order, with positions `0 … n-1`; an item that does not match the tool's request schema is stored as `error` with `request.invalid` and `input` null, and the batch is still created;
  - invalid `options` for the tool reject the whole request with nothing stored;
  - the new batch is `queued`, with `expiresAt = createdAt + 48 h` and counts that already include the invalid items as errors;
  - `results()` returns every position from `cursor` (default 0) up to `limit` (default 100, maximum 500), with `done` + `result`, `error` + `error`, `pending`, and `skipped` for pending items of a cancelled batch; `nextCursor` while positions remain;
  - with `lang`, results carry the texts through `presentation/localize.ts`; without it, only codes;
  - a batch of another organization is reported as not found, exactly like an unknown id
- [X] T016 [P] [US1] Write `apps/api/tests/integration/batch-store.test.ts` (skipped without `DATABASE_URL`): the PostgreSQL `BatchStore` passes `batch-store-behaviour.ts`, and (research R5):
  - two claimers running at the same time never get the same item (`FOR UPDATE SKIP LOCKED`);
  - a claimed item is `running` with `lease_until = now + 2 min` and `attempt + 1`;
  - an item whose lease expired is claimed again; a write with the old `attempt` changes no row;
  - an item that reaches attempt 3 with an expired lease is closed as `error` with `internal.error`;
  - the outcome and the batch counts are written in one transaction; when no item is left `pending` or `running`, the batch becomes `completed` with `finished_at` and `expires_at = finished_at + 24 h`
- [X] T017 [P] [US1] Write `apps/api/tests/unit/batch/worker.test.ts` with `MemoryBatchStore` and fake network adapters: the worker claims and analyses every item through `invokeTool()`, writes a `result` or the tool's `ToolError`, never stops on one failing item (FR-012), moves the batch from `queued` to `running` to `completed`, adds one usage per analysed item in `bucketOf(tool)` with the batch's `key_id` (research R8), and never runs more than `BATCH_CONCURRENCY` items at once
- [X] T018 [P] [US1] Write `apps/api/tests/contract/batches.test.ts` with `MemoryKeyStore` and `MemoryBatchStore`, every response validated against `packages/contracts/openapi.json`:
  - `POST /v1/batches` with a valid key answers `202` with `Batch`, `Location: /v1/batches/{id}` and the `RateLimit-*` of the daily batch quota;
  - without `Authorization`, `401 auth.missing` with `WWW-Authenticate: Bearer`; with an invalid key, `401 auth.invalid`, consuming anonymous quota as in the 003;
  - `items: []`, more than `itemsPerBatch` items, an unknown `tool` and invalid `options` give `400 request.invalid`, and a body over 2 MiB gives `400 request.too-large`, none of them creating a batch;
  - the tool endpoints keep their 128 KiB limit;
  - `GET /v1/batches/{id}` and `GET /v1/batches/{id}/results` answer as in [contracts/api-batches.md](./contracts/api-batches.md); another organization's batch gives `404 batch.not-found` with the same body as an unknown id (FR-025, SC-006);
  - with the store failing, `503 batch.unavailable` with `Retry-After: 30`, while `POST /v1/clean` still answers
- [X] T019 [P] [US1] Extend `apps/api/tests/contract/batches.test.ts` with the daily quota: a batch whose items do not fit in what is left of `itemsPerDay` gets `429 quota.exceeded` with `Retry-After` and `RateLimit-*`, and no batch is created; a batch that fits is never stopped halfway by the quota; creating a batch does not lower the `RateLimit-*` of the organization's individual tool buckets (FR-030, FR-032)
- [X] T020 [P] [US1] Write `apps/api/tests/batch-equivalence.test.ts` (SC-002): for each of the ten tools, with the same fake adapters and catalog, the `result` (or `error`) of a batch item equals the body of the tool's endpoint for the same input, including `catalogVersion` where the tool declares it; for clean and diff, with non-default `options`
- [X] T021 [P] [US1] Extend `apps/api/tests/integration/privacy.test.ts` and `apps/api/tests/integration/observability.test.ts`: across creating, processing (with successes, tool errors and SSRF blocks) and collecting a batch, logs, traces and the error scrubber never contain an item's URL, path or query; traces carry at most the registrable domain (FR-042, SC-005)

### Implementation for User Story 1

- [X] T022 [P] [US1] Add the `batch` section to `apps/api/src/quota/plans.json` (`organization`: `itemsPerDay` 10000, `itemsPerBatch` 1000, `concurrentBatches` 3) and to `apps/api/src/quota/plans.schema.json` (three required positive integers, no other property), and write `batchLimitsFor(planId)` in `apps/api/src/quota/plans.ts`, with no fallback to `anonymous` (makes T013 pass)
  - Changed while implementing: the plans also gained a per-hour bucket `batches` (`organization` 3 600, `anonymous` 60) for the operations other than creating a batch, and for the anonymous charge of a bad key there. The Principio V requires rate limiting on every public endpoint, and without it reading a batch had none. research R7, data-model.md and contracts/api-batches.md updated, and 429 declared on those five operations.
- [X] T023 [US1] Add the `batch` bucket to `QuotaBucket` in `apps/api/src/quota/types.ts`; add an optional `amount` to `increment()` in `apps/api/src/quota/store.ts` (`INCRBY` in `RedisStore`, and a matching decrement to undo) and to `consume()` in `apps/api/src/quota/limiter.ts`. The `batch` bucket has only a daily window, whose limit is `itemsPerDay` of the plan (makes T014 pass)
- [X] T024 [US1] Write `apps/api/src/batch/service.ts`: `create()`, `get()` and `results()` on a `BatchStore`, validating each effective item with the request schema of its tool from `packages/contracts` (research R4, R9). Organizing a batch is platform logic; no URL rule lives here (Principio VIII) (makes T015 pass)
  - Done as: `prepare()` (validation, nothing stored) and `save()` are separate, so the route reserves the daily quota between them and invalid requests never touch it; `create()` does both, for tests. `list()`, `cancel()` and `delete()` (T035) were written at the same time.
- [X] T025 [US1] Write `apps/api/src/db/batch-store.ts`, the PostgreSQL `BatchStore` on Kysely, with the claim of research R5 (makes T016 pass)
- [X] T026 [US1] Write `apps/api/src/batch/worker.ts`: builds the same adapters as `apps/api/src/server.ts` (safe client, probes, catalog) with the same factory functions, claims items in a loop, runs at most `BATCH_CONCURRENCY` (default 8) at once through `invokeTool()`, writes each outcome, records usage, logs only `batch.*` events with ids and counts, and stops cleanly on `SIGTERM` (unfinished items are reclaimed when their lease expires). Refuses to start without `DATABASE_URL`. In this story it takes batches in creation order; turns come in US3 (makes T017 pass)
- [X] T027 [US1] Write `apps/api/src/routes/v1/batches.ts` with `POST /v1/batches`, `GET /v1/batches/{id}` and `GET /v1/batches/{id}/results`, each one reading as validate, identify, quota, invoke `batch/service.ts`, measure, respond. Add to `identify()` in `apps/api/src/routes/v1/shared.ts` an option that answers `401 auth.missing` with `WWW-Authenticate: Bearer` when there is no `Authorization` header. Map store failures to `503 batch.unavailable` with `Retry-After: 30`. On creation, reserve the items in the `batch` bucket before storing, and add one usage in the `batch` bucket (research R7, R8, R11)
  - Done as: the six operations (T038 included). An invalid key charges the anonymous `batches` bucket (60/h), as the tools charge theirs (003, FR-027). A reservation is given back when the store refuses the batch (too many active) or fails.
- [X] T028 [US1] In `apps/api/src/app.ts`, add `batchStore` to `AppDeps`, register the batch routes, and give `/v1/batches` a 2 MiB body limit while every other `/v1/*` route keeps 128 KiB. In `apps/api/src/server.ts`, build the PostgreSQL `BatchStore` when `DATABASE_URL` is set (without it there are no keys, so every batch request is already `401`) (makes T018 and T019 pass)
- [X] T029 [US1] Make T020 and T021 pass: fix any difference between a batch item and its endpoint in `apps/api/src/tools/invoke.ts` or the worker, never in the core, and make sure no `batch.*` log line or trace attribute carries an item's input or result in `apps/api/src/batch/` and `apps/api/src/privacy/logger.ts`
  - Done as: nothing to fix. The worker logs only `batch.*` events with the tool and the outcome, and the batch code creates no spans.

**Checkpoint**: escenarios 1–5 del quickstart; las pruebas de contrato de las herramientas y del uso
anónimo siguen en verde.

---

## Phase 4: User Story 2 - Seguir el avance, cancelar y borrar un lote (Priority: P2)

**Goal**: la organización lista sus lotes, sigue su avance y recoge resultados parciales, cancela y
borra; los lotes se borran solos a su plazo y se detienen si la organización se desactiva.

**Independent Test**: quickstart, escenarios 6–10 y 14.

### Tests for User Story 2 ⚠️

- [X] T030 [P] [US2] Extend `apps/api/tests/unit/batch/service.test.ts`:
  - `list()` returns only the organization's existing batches, newest first, with `limit` (1–100, default 20) and an opaque `nextCursor`, never items or options;
  - `cancel()` on a `queued` or `running` batch makes it `cancelled` with `finished_at` and `expires_at = finished_at + 24 h`, leaves its results and shows its pending items as `skipped`; on a `completed` or `cancelled` batch it changes nothing and reports `batch.finished`;
  - a `running` item of a cancelled batch can still write its outcome;
  - `delete()` removes the batch in any state, and every later operation reports not found;
  - for another organization, `list()` does not show the batch and `cancel()` and `delete()` report not found (FR-020–FR-025)
- [X] T031 [P] [US2] Write `apps/api/tests/unit/batch/retention.test.ts` with an injected clock (research R10): a batch past `expires_at` is deleted with its items; a batch still not finished 24 h after creation is cancelled; running the sweep twice changes nothing the second time; a write from the worker to an item of a deleted batch changes no row
  - Found while implementing: cancelling a stale batch reset `expires_at` to 24 h from that moment, which could pass 48 h from creation. Completing and cancelling now use `LEAST(expires_at, now + 24 h)` in both stores, so the deletion date only moves earlier, as contracts/api-batches.md says.
- [X] T032 [P] [US2] Extend `apps/api/tests/integration/batch-store.test.ts`: the retention sweep and `delete()` leave no row of the batch in `batch_items` (SC-005); cancelling in PostgreSQL is safe while a worker holds a lease
- [X] T033 [P] [US2] Extend `apps/api/tests/unit/batch/worker.test.ts`: when the batch's organization is deactivated, or none of its keys is active, the worker claims no more items of that batch and cancels it (FR-026)
- [X] T034 [P] [US2] Extend `apps/api/tests/contract/batches.test.ts` with `GET /v1/batches`, `POST /v1/batches/{id}/cancel` (`200`, `409 batch.finished`, `404`) and `DELETE /v1/batches/{id}` (`204`, then `404`), as in [contracts/api-batches.md](./contracts/api-batches.md); with another organization's key, the four operations answer `404 batch.not-found` with the same body as an unknown id
  - Done as: written with T018 in `apps/api/tests/contract/batches.test.ts`; a malformed id (`not-an-id`) is also a 404, never a 400.

### Implementation for User Story 2

- [X] T035 [US2] Add `list()`, `cancel()` and `delete()` to `apps/api/src/batch/service.ts` and to both stores (`apps/api/src/batch/store.ts`, `apps/api/src/db/batch-store.ts`) (makes T030 and T032 pass)
  - Done as: written with T024 and T025.
- [X] T036 [US2] Write `apps/api/src/batch/retention.ts` and run it from `apps/api/src/server.ts` at start-up and every 5 minutes with an `unref`'d timer, logging only how many batches went, like the usage prune of 003/T040 (makes T031 pass)
  - Done as: `runRetention()` cancels stale batches before deleting expired ones, so a batch cancelled at 48 h goes in the same run.
- [X] T037 [US2] In `apps/api/src/batch/worker.ts`, check the organization's status and active keys when taking a batch, and cancel batches of inactive organizations or with no active key (makes T033 pass)
  - Done as: `claim()` already skips those batches in both stores; the worker also runs `cancelOrphaned()` every 30 s, within the minute of FR-026.
- [X] T038 [US2] Add `GET /v1/batches`, `POST /v1/batches/{id}/cancel` and `DELETE /v1/batches/{id}` to `apps/api/src/routes/v1/batches.ts` (makes T034 pass)
  - Done as: written with T027.

**Checkpoint**: escenarios 6–10 y 14 del quickstart.

---

## Phase 5: User Story 3 - Lotes que no perjudican al resto del servicio (Priority: P3)

**Goal**: los lotes de varias organizaciones avanzan a la vez, ningún sitio de destino recibe más de
2 análisis simultáneos desde un proceso, cada organización tiene como mucho 3 lotes activos, y un
reinicio no pierde ni duplica entradas.

**Independent Test**: quickstart, escenarios 11–13, y la medición de SC-001 y SC-003.

### Tests for User Story 3 ⚠️

- [X] T039 [P] [US3] Write `apps/api/tests/unit/batch/scheduler.test.ts` (research R6): with two active batches, the next round always serves the one with the oldest `last_claimed_at`, taking at most 4 items from it, so a batch of 1 000 created first does not delay one created later until it finishes; for network tools, at most 2 items with the same registrable domain run at once, and an item whose domain is busy waits without blocking others; local tools have no per-domain limit
- [X] T040 [P] [US3] Extend `apps/api/tests/integration/batch-store.test.ts` (SC-004): create a batch of 300 items, run a worker and stop it abruptly halfway (no `SIGTERM` handling), start another worker with an injected clock past the lease, and check that the batch completes with exactly 300 items, each with one outcome
- [X] T041 [P] [US3] Extend `apps/api/tests/contract/batches.test.ts` and `apps/api/tests/integration/batch-store.test.ts`: with 3 batches `queued` or `running`, a fourth gets `429 quota.exceeded` with `Retry-After: 60`; two creations at the same time when only one fits create exactly one batch (advisory lock per organization, research R7); a completed or cancelled batch no longer counts

### Implementation for User Story 3

- [X] T042 [US3] Write `apps/api/src/batch/scheduler.ts` with the turns between batches and the per-domain limit of research R6, and use it in `apps/api/src/batch/worker.ts` instead of creation order (makes T039 and T040 pass)
  - Done as: `apps/api/src/batch/scheduler.ts` has the per-destination gate and `destinationOf()`; the turns were already in `claim()` (T012). An item whose destination is busy waits for its turn holding its slot, so a batch aimed at one site runs 2 at a time while other batches still get the freed slots.
- [X] T043 [US3] Count active batches inside the creation transaction in `apps/api/src/db/batch-store.ts` and the memory store, under `pg_advisory_xact_lock` on the organization, and answer `429` from `apps/api/src/routes/v1/batches.ts` when `concurrentBatches` is reached (makes T041 pass)
  - Done as: written with T025 (`pg_advisory_xact_lock` on `hashtext('batches:<org>')`) and in the memory store; the route answers 429 with `Retry-After: 60` and gives the reservation back.
- [X] T044 [US3] Update `infrastructure/check-selfhosted.sh`: `batch-worker` among the running services, with no published port, and its outbound connections to the blocked ranges counted by the `DROP` rule of `egress-guard`, as already done for `api` (a failed connection proves nothing, `CLAUDE.md`). Run it locally
  - Done as: run on 2026-11-17 against the local `selfhosted` profile, all checks green; `batch-worker`'s connection to 10.255.255.1 moved the `DROP` counter. Its image `EXPOSE`s 8787 (it is the API's) without publishing it, so the check reads `PublishedPort`. Rebuilding recreated `postgres` with the default port: on this machine it runs with `POSTGRES_PORT=5433`, which has to be passed again.
- [X] T045 [US3] Write `apps/api/scripts/batch-load.ts`, outside CI (key read from a file, never from the command line, like 003/T047): SC-001 times a `security` batch of 1 000 items from the SC-003 site list of the 002 from creation to `completed`; SC-003 measures the p95 of 200 individual requests to `headers` and `clean` without batches and with two organizations running a batch of 1 000 each, and reports the difference. Run it against the `selfhosted` profile and record date, place, `BATCH_CONCURRENCY` and results in `specs/005-batch-analysis/validation/quality-gates.md`. If a criterion fails, adjust `BATCH_CONCURRENCY` or the scheduler and repeat
  - Done as: on the `selfhosted` profile (2026-11-19), SC-001 7.4 min for 1 000 `security` items and SC-003 +6.3 % (4 714 → 5 009 ms), recorded in `validation/quality-gates.md`. A first run with the worker outside Docker failed SC-001 (37.7 min, store errors through Docker Desktop's forwarded port); the worker now retries an outcome write twice before leaving it to the lease.

**Checkpoint**: escenarios 11–13 del quickstart; SC-001 y SC-003 medidos en local.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: privacidad, operación, documentación de la API y validación

- [X] T046 [P] Update `docs/privacidad.md`, **before batches are enabled for a third party** (FR-044):
  - a section on batches: what is stored (the entries, with their URLs, and the results), why (the organization asks for it when creating the batch), for how long (24 h after it finishes or is cancelled, 48 h at most from creation), who can see it (only the organization, with its keys; no tool shows it to the operator, who has technical access to the server's database, spec FR-043) and how to delete it earlier (`DELETE /v1/batches/{id}`);
  - correct "Qué no se guarda nunca": the database no longer lacks every column for URLs;
  - add the row to "Qué cambiará en las próximas versiones" and update the header date
  - Done as: also «Qué no se guarda nunca» and the batch section say who can see it, with the operator's technical access to the database stated (spec FR-043).
- [X] T047 [P] Add `batch list [--org <id|nombre>] [--json]` to `apps/api/src/admin/cli.ts` as in [contracts/api-batches.md](./contracts/api-batches.md), with exit codes 0/1/2, and extend `apps/api/tests/integration/admin-cli.test.ts`: it lists id, organization, tool, status, counts, `createdAt` and `expiresAt`, never items, options or results (FR-043); `usage show` includes the analysed items per tool and one `batch` use per batch (FR-033)
  - Done as: `BatchStore.summaries()` added to both stores for the operator, with a behaviour case; `CliDeps` gains `batches`.
- [X] T048 [P] Update `infrastructure/README.md`: the `batch-worker` service (what it does, that it shares the API image, its logs, `BATCH_CONCURRENCY`, and that the tools keep working if it stops), and `batch list` in the CLI section
  - Found while writing it: the daily `pg_dump` would have kept batch URLs past their 24 h. The backup command now excludes the data of `batches` and `batch_items` (`--exclude-table-data`), and `apps/api/tests/integration/backup.test.ts` restores a dump with a batch and checks none came along; without the exclusions it fails.
- [X] T049 [P] Update the public API page `apps/web/src/pages/[lang]/api.astro`, as 003/T042a did for keys: a "Lotes" / "Batches" section with the six operations, the batch limits of each plan (in `apps/web/src/lib/api-limits.ts`), the errors of [contracts/api-batches.md](./contracts/api-batches.md) and the 24 h retention. The batches themselves are not offered in the web (spec, Assumptions). Check 320 px, like 001/T101a's `pages.spec.ts`
  - Done as: the page counted every path but `/metrics/events` and `/openapi.json` as a tool, so with batches it said 14 tools; it now counts the operations tagged `tools`. The six batch operations get their sections from the contract like the rest. `BATCH_LIMITS` in `apps/web/src/lib/api-limits.ts`, checked against `plans.json` by `tests/unit/api-limits.test.ts`.
- [X] T050 [P] Write `specs/005-batch-analysis/validation/usability.md` for SC-007, in the format of `specs/004-typescript-sdk/validation/usability.md`: 1 to 3 developers who do not know URLkit create a batch and collect its results following only the API page and `/v1/openapi.json`, timed against 10 minutes; rehearse it without participants and record the rehearsal. It can share the session day of `specs/002-v2-network-analysis/validation/session-day.md`
  - Done as: rehearsed on 2026-11-17 against the `selfhosted` profile with organization `BatchUsability` (its key revoked afterwards). Added to the table of `specs/002-v2-network-analysis/validation/session-day.md`, group B after the SDK.
- [X] T051 Update `CLAUDE.md`, editing only the affected sentences: the v3 part 3 state, the `batch-worker` process, that `batch_items` is the only table that holds URLs and for how long, and that "lotes" leaves the list of things that do not exist yet
  - Done as: the v3 part 3 state, `batch-worker`, `invokeTool()`, `batch_items` as the only table with URLs and the backups, and the list of things that do not exist yet.
- [X] T052 Run `pnpm lint`, `pnpm typecheck`, `pnpm boundaries`, `pnpm test` (with `DATABASE_URL` and `REDIS_URL`), `pnpm test:e2e`, `pnpm build`, `pnpm size` and `pnpm lhci`, and fix any failure. Confirm `packages/core` has no new import and `packages/sdk/src/` has no new method. Record the run in `specs/005-batch-analysis/validation/quality-gates.md`
  - Done as: all green, recorded in `validation/quality-gates.md`; `pnpm test` repeated after the two fixes T053 found.
- [X] T053 Run the [quickstart.md](./quickstart.md) scenarios 1–15 and its privacy checks against `pnpm dev` with PostgreSQL and Valkey (scenario 13 with the `full` profile). Record the results in `specs/005-batch-analysis/validation/quickstart.md`. The production figures of SC-001 and SC-003 go with 001/T113
  - Done as: against the `selfhosted` profile, recorded in `validation/quickstart.md`. It found two bugs, now fixed: `jsonb` reordered the keys of each result (now `json`, so the text equals the endpoint's), and deleting a batch while the worker wrote an outcome deadlocked (items are now deleted before the batch row, with a test that reproduced it). Scenarios 6, 7, 13 and 14 used `dns` so batches of hundreds sent no traffic to third-party sites.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies. T001 goes first: the architecture amendment is written
  before any code
- **Foundational (Phase 2)**: depends on Setup and BLOCKS all user stories
- **US1 (Phase 3)**: depends on Foundational
- **US2 (Phase 4)**: depends on US1 (it needs batches to exist and a worker to process them)
- **US3 (Phase 5)**: depends on US1; independent of US2 except that both edit `worker.ts`,
  `batches.ts` and the stores (do them one after the other, or merge carefully)
- **Polish (Phase 6)**: depends on the stories it covers. T052–T053 come last

### Within Each User Story

- Tests first and failing → plans and quota → service → store → worker → routes
- `apps/api/tests/contract/anonymous-unchanged.test.ts` and the tool contract tests stay green at
  every checkpoint

### Within Foundational

- T004 → T005 (migration)
- T006 and T007 in parallel → T008 → T009 (contract, then SDK)
- T010 → T011 (`invokeTool()`), in parallel with the two chains above
- T012 after T005 (the store's interface follows the tables)

### Parallel Opportunities

- Setup: T002 and T003 in parallel, after T001
- Foundational: the three chains of the previous section in parallel
- US1: the tests T013–T021 in parallel; then T022 in parallel with T024 and T025
- US2: T030–T034 in parallel
- US3: T039–T041 in parallel; T044 in parallel with T042–T043
- Polish: T046–T050 in parallel

## Parallel Example: User Story 1

```bash
# Todas las pruebas de la US1 a la vez (fallan hasta implementar):
T013 apps/api/tests/unit/plans.test.ts
T014 apps/api/tests/integration/quota.test.ts y valkey.test.ts
T015 apps/api/tests/unit/batch/service.test.ts
T016 apps/api/tests/integration/batch-store.test.ts
T017 apps/api/tests/unit/batch/worker.test.ts
T018 apps/api/tests/contract/batches.test.ts
T020 apps/api/tests/batch-equivalence.test.ts
T021 privacy.test.ts y observability.test.ts

# Después, en paralelo:
T022 apps/api/src/quota/plans.json, plans.schema.json y plans.ts
T024 apps/api/src/batch/service.ts
T025 apps/api/src/db/batch-store.ts
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Fases 1 y 2.
2. Fase 3 (US1).
3. **Parar y validar**: escenarios 1–5 del quickstart. Los lotes ya se crean, se procesan y se
   recogen; se borran solos cuando llega la US2, así que hasta entonces no se usan con datos reales.

### Incremental Delivery

1. Base → US1 → validar (crear y recoger, resultados iguales a los endpoints).
2. US2 → validar (seguimiento, cancelación, borrado y conservación de 24 h).
3. US3 → validar (equidad, límite por destino, reinicio y medición). Solo entonces se activan los
   lotes para terceros, después de T046 (privacidad).

### Notes

- Ninguna tarea toca `packages/core` (FR-046); si una parece necesitarlo, está mal ubicada.
- Ninguna tarea añade métodos al SDK (research R12); solo se regeneran sus tipos.
- Las URLs de un lote solo pueden estar en `batch_items`; cualquier otra tabla, log o traza que las
  contenga es un fallo de privacidad.
- El despliegue de esta parte va con el resto de la plataforma (001/T111–T114).
