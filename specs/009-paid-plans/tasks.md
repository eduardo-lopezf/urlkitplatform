---

description: "Task list for URLkit v3, part 7 (paid plans)"
---

# Tasks: Versión 3 de URLkit, séptima parte — planes de pago

**Input**: Design documents from `/specs/009-paid-plans/`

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

Es el monorepo de las features 001–008 (ver [plan.md](./plan.md), "Source Code"). Las rutas son
relativas a la raíz del repositorio. Los identificadores de tarea son de esta feature: `T001` aquí
no es el de otra; cuando se cita otra se escribe "006/T*nnn*".

Los identificadores son definitivos. Si más adelante hace falta una tarea nueva, lleva sufijo de
letra (`T012a`) y no se renumera nada (`CLAUDE.md`).

**Stripe real**: ninguna tarea necesita una cuenta de Stripe salvo T042 (prueba opcional) y T047
(quickstart). Todo lo demás se prueba con `MemoryBillingProvider`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: precisar la 003 y la 006, y declarar la configuración

- [X] T001 Update, **before any code**, `specs/006-user-accounts/spec.md` (plan, «Cambios en la 003 y la 006»): FR-011 gains «Hasta la 009, que añade el cambio al plan de pago por autoservicio»; FR-040 and FR-042 gain «Si la organización tiene una suscripción de pago activa, se cancela antes al momento (009, FR-024)»; and add to its Clarifications «2026-11-27: FR-011, FR-040 y FR-042 precisados por la 009». In `specs/003-api-keys/spec.md`, the operator-assigned plan requirement gains «o su suscripción de pago (009)». Do not touch anything else
- [X] T002 [P] Add to `.env.example` the three variables of data-model.md «Configuración» (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ORGANIZATION`), empty, with a comment: without the three, payments are off in every environment (research R7); test keys (`sk_test_…`) in development. Add the same three to the API service environment in `docker-compose.yml`, passed through from `.env` like `SMTP_URL`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: tabla, almacén, plan contratable, contrato, proveedor y firmas

**⚠️ CRITICAL**: ninguna historia puede empezar hasta terminar esta fase

- [X] T003 Extend `apps/api/tests/integration/db.test.ts`: migrating up creates `subscriptions` with exactly the columns of [data-model.md](./data-model.md): `organization_id uuid` primary key, foreign key to `organizations.id` with `ON DELETE CASCADE`; `customer_id text` not null unique; `subscription_id text` nullable unique; `status text` not null, limited to `none`, `incomplete`, `active`, `trialing`, `past_due`, `canceled`, `unpaid`, `incomplete_expired`; `plan_id text` not null; `current_period_end timestamptz` nullable; `cancel_at_period_end boolean` not null default false; `next_retry_at timestamptz` nullable; `checkout_session_id text` nullable; `checkout_expires_at timestamptz` nullable; `synced_at timestamptz` not null; index on `(status)`. A test lists every column of every table and fails if any name matches card, tax, address, amount or invoice data (`card`, `pan`, `cvc`, `iban`, `tax`, `vat`, `nif`, `address`, `amount`, `invoice`) (SC-003). Migrating down drops it and leaves 0001–0004 intact
  - Done as: the payment-data check runs over every column of every table in `information_schema`, not just a list, so a future table is covered too.
- [X] T004 Write `apps/api/src/db/migrations/0005-billing.ts` with `up` and `down`, register it in `apps/api/src/db/migrate.ts` and add the table to `apps/api/src/db/schema.ts` (makes T003 pass)
- [X] T005 [P] Write `apps/api/tests/subscription-store-behaviour.ts`, run by a new `apps/api/tests/unit/memory-subscription-store.test.ts` and a new `apps/api/tests/integration/subscription-store.test.ts`: `get(organizationId)`, `byCustomer(customerId)`, `upsert(record)` (one row per organization; `customer_id` and `subscription_id` unique), `saveCheckout(organizationId, sessionId, expiresAt)`, `nonFinal()` (rows whose status is not `canceled`, `unpaid` or `incomplete_expired`, for the hourly sweep) and `delete(organizationId)`
- [X] T006 Write `apps/api/src/billing/store.ts` (interface `SubscriptionStore` and `MemorySubscriptionStore`) and `apps/api/src/db/subscription-store.ts` (`createPgSubscriptionStore`) (makes T005 pass) (depends on T004 for PostgreSQL)
- [X] T007 [P] Extend `apps/api/tests/unit/plans.test.ts` and then `apps/api/src/quota/plans.json`, `plans.schema.json`, `plans.ts` and `types.ts` (research R6, data-model.md «Plan contratable»): optional section `selfService` with `monthlyPrice` (positive integer, minor units) and `currency` (three lower-case letters), only in `organization`, with a **provisional** price said so in the `$comment`; `selfServiceFor(plan)` returns it or `null`; `limitsOf` excludes it. New bucket `billing`: 20 per hour in every plan (in `anonymous` only as the default). Update the tests that list buckets (`apps/api/tests/integration/quota.test.ts`, `apps/web/tests/unit/api-limits.test.ts`), as 008 did for `reports`
  - Done as: the provisional price is 2 900 (29,00 €), said so in the `$comment`. A second bucket, `billing-webhook` (600 per hour per IP, anonymous only), limits the webhook (Principio V: every public endpoint is rate-limited); research R4 and contracts/api-billing.md updated.
- [X] T008 [P] Write `packages/contracts/src/v1/billing.ts` exactly as [contracts/api-billing.md](./contracts/api-billing.md): `BillingStateSchema` (`available`, `plan`, `offer?` `{ plan, monthlyPrice, currency }`, `subscription?` `{ status: 'active' | 'past_due' | 'canceling' | 'incomplete', currentPeriodEnd?, nextRetryAt? }`, `organizationActive`), `BillingSessionRequest` (`{ lang }`), `CheckoutSchema` (`{ kind: 'checkout' | 'portal', url }`), `PortalSchema` (`{ url }`), `WebhookReceivedSchema` (`{ received: true }`). Add `billing.unavailable`, `billing.organization-inactive`, `billing.signature-invalid` and `billing.no-subscription` to `packages/contracts/src/errors.ts`; the five operations to `packages/contracts/src/openapi.ts` (four with tag `account` and `accountSession`; the webhook with tag `billing` and no security, its description saying it is for the payment provider only and authenticated by `Stripe-Signature`); bump the contract version (MINOR); regenerate `packages/contracts/openapi.json`; add the designed operations to `packages/contracts/tests/divergence.test.ts`
  - Done as: `BillingState` gained `endedAt`, so the account can explain that an ended subscription went back to trial (FR-031); the webhook also declares `429`. Contract version 1.7.0; `packages/contracts/tests/security.test.ts` learned that the webhook has no security scheme.
- [X] T009 Regenerate `packages/sdk/src/generated/openapi.ts` (`pnpm --filter @urlkit/sdk generate`); no new methods (depends on T008)
- [X] T010 [P] Write `apps/api/tests/unit/billing/signature.test.ts` first and see it fail (research R4): a valid `Stripe-Signature` (`t=…,v1=…`, HMAC-SHA256 of `t.body` with the secret) passes; tampered body, another secret, a timestamp older than 5 minutes, a missing header, a header without `v1`, and several `v1` with one valid (passes) behave as Stripe documents; the comparison is constant-time (`timingSafeEqual`), and a length mismatch does not throw
- [X] T011 Write `apps/api/src/billing/signature.ts` with `verifyStripeSignature(rawBody, header, secret, now)` (makes T010 pass)
- [X] T012 [P] Write `apps/api/src/billing/provider.ts`: interface `BillingProvider` with exactly the operations of [contracts/stripe.md](./contracts/stripe.md) «Llamadas» (`createCustomer`, `createCheckout`, `createPortal`, `getSubscription`, `latestSubscriptionOf`, `cancelNow`, `cancelAtPeriodEnd`, `getPrice`), in our own types (`ProviderSubscription { id, status, cancelAtPeriodEnd, currentPeriodEnd, nextRetryAt, organizationId }`), and `MemoryBillingProvider` for tests: it records every call, lets a test set a subscription's state, simulate a completed Checkout, make any call fail or hang, and honours `Idempotency-Key` (the same key returns the same object)
  - Done as: one more operation, `getCheckout(id)`, to reuse an open Checkout session (SC-006); contracts/stripe.md updated. Memory ids come from a counter shared by every instance, so they stay unique in a database shared by several tests.
- [X] T013 [P] Write `apps/api/tests/unit/billing/stripe.test.ts` first and see it fail, against a local HTTP server that plays Stripe (no network): each call sends the method, path, form body, `Authorization`, the fixed `Stripe-Version` and, on creations, `Idempotency-Key`, exactly as contracts/stripe.md; responses are mapped to `ProviderSubscription`; a non-2xx answer, a timeout (10 s) and invalid JSON become a typed `ProviderError` whose message never contains the secret key; nothing but the account e-mail and the organization id is sent (FR-061)
- [X] T014 Write `apps/api/src/billing/stripe.ts` with `createStripeProvider({ secretKey, priceId, fetch?, baseUrl? })` (makes T013 pass) (depends on T012)
  - Done as: `STRIPE_VERSION` is `2025-03-31.basil`; the period end is read from the subscription's item (where that version puts it), with the old field as a fallback. Checkout also sends `customer_update[name]=auto`, which Stripe needs to collect a tax id from an existing customer.

**Checkpoint**: tabla, almacén, plan contratable, contrato, firmas y los dos proveedores probados; aún no
hay servicio ni rutas

---

## Phase 3: User Story 1 - Pasar al plan de pago (Priority: P1) 🎯 MVP

**Goal**: una persona pasa su organización al plan de pago y sus claves reciben los límites nuevos

**Independent Test**: con `MemoryBillingProvider`, una cuenta en prueba completa un Checkout simulado; tras
el aviso, o tras `sync`, la organización tiene el plan `organization` y sus claves, los límites nuevos
(spec, US1)

### Tests for User Story 1 ⚠️

> **NOTE: escríbelas primero y comprueba que fallan antes de implementar**

- [X] T015 [P] [US1] Write `apps/api/tests/unit/billing/service.test.ts` for US1 (research R3, R5–R7, data-model.md): `state()` without reading the provider; `available: false` when the provider is missing or `getPrice` disagrees with `selfService` (amount, currency or a non-monthly interval), logged as `billing.price-mismatch`; `checkout()` creates the customer once, reuses an open Checkout session that has not expired (double click, two tabs: one session, SC-006), returns the portal when a subscription is active, `past_due` or canceling (FR-013), and refuses an inactive organization; `syncSubscription()` applies the table of data-model.md «Plan de la organización» and only touches organizations with a row; the plan changes only when it differs, logged as `billing.plan-changed` with plan ids only
  - Done as: the harness lives in `apps/api/tests/unit/billing/harness.ts` (importing a test file from another would run its tests twice). Two tabs share one Checkout through an in-flight map per organization plus a deterministic `Idempotency-Key` per 10-minute window.
- [X] T016 [P] [US1] Write `apps/api/tests/unit/billing/events.test.ts` (FR-040, FR-041, SC-004): for the six event types of contracts/stripe.md, the service reads the subscription and applies it; other types change nothing; an event for an unknown organization changes nothing; and generated sequences (repeated, reversed, interleaved `created`/`updated`/`deleted`, some dropped and recovered by `sync`) always end with the plan of the provider's final state
- [X] T017 [P] [US1] Write `apps/api/tests/contract/billing.test.ts` with the account harness and `MemoryBillingProvider` (contracts/api-billing.md): `GET /v1/account/billing` (offer with the price of `plans.json`, no provider call); `POST checkout` (200 with `kind`, 403, 429 after 20, 503 when off or failing); `POST sync`; `POST /v1/billing/webhook` (200 for a valid signature, 400 `billing.signature-invalid` for a missing or bad one with no effect, 413 above 256 KB, 503 when the provider does not answer); a `uk_` key is 401 on every account operation; and after a completed Checkout plus webhook, an existing key gets `RateLimit-Limit` of `organization` on a tool
  - Done as: the key's plan is cached for under a minute (003, FR-022), so the test advances the clock 61 s before checking the paid limits; that is the minute FR-012 allows.
- [X] T018 [P] [US1] Extend `apps/api/tests/integration/privacy.test.ts` and `observability.test.ts` (FR-063): checkout, sync and webhooks leave no customer, subscription or session id, amount, e-mail or event body in the logs; only `billing.*` events with their outcome, type and plan ids
- [X] T019 [P] [US1] Write `apps/web/tests/e2e/billing.spec.ts` with `/v1/account` and `/v1/account/billing` mocked (contracts/api-billing.md «Web»): `available: false` shows the «not available yet» text; the offer shows the price formatted for the language and the tax note; «Pasar al plan de pago» requests `checkout` with `lang` and navigates to the returned URL (assert the navigation target, served by `page.route`); `?billing=done` calls `sync` and shows the new plan; `?billing=cancelled` says nothing was charged; es and en; 320 px; axe; and the ten tool pages contain no billing text (FR-071)

### Implementation for User Story 1

- [X] T020 [US1] Write `apps/api/src/billing/service.ts` with `createBillingService({ store, provider, keys, accounts, now, webOrigin, logger })`: `state`, `checkout`, `syncSubscription`, `syncOrganization`, `handleEvent`, and the price check on first use (makes T015, T016 pass) (depends on T006, T007, T012)
  - Done as: a real bug found by T015: `MemoryKeyStore` hands out the same object, so the previous plan must be read before `setPlan`, or the log says `organization → organization`.
- [X] T021 [US1] Write `apps/api/src/routes/v1/billing.ts` with `registerBilling(app, deps)`: `GET /account/billing`, `POST /account/billing/checkout`, `POST /account/billing/sync` (session via `accountAccess(deps)`, bucket `account`, and `billing` for checkout) and `POST /billing/webhook` as a plain route that reads the **raw body**, verifies the signature before parsing, has a 256 KB body limit and its own generous per-IP limit. Add `billingService: BillingService | null` to `AppDeps` in `apps/api/src/app.ts` and register the routes; allow the new log fields in `apps/api/src/privacy/logger.ts` (`eventType`, `planFrom`, `planTo`) (makes T017, T018 pass) (depends on T011, T020)
- [X] T022 [US1] Wire it in `apps/api/src/server.ts`: the provider from `STRIPE_SECRET_KEY` and `STRIPE_PRICE_ORGANIZATION`, the webhook secret from `STRIPE_WEBHOOK_SECRET`, `billingService: null` without the three or without `DATABASE_URL` (in every environment, research R7); the hourly sweep over `store.nonFinal()` with `setInterval(...).unref()`, logging only counts (research R5) (depends on T021)
- [X] T023 [US1] Add the «Plan» section to `apps/web/src/islands/AccountIsland.vue` (contracts/api-billing.md «Web»): it reads `GET /v1/account/billing`, shows the offer or the subscription state, «Pasar al plan de pago» (`checkout`, then `window.location.assign(url)`), and handles `?billing=done` (sync) and `?billing=cancelled`, removing the parameter from the address afterwards. Texts `ui.account.billing.*` in `packages/i18n/src/es.json` and `en.json`, with the parity test (makes T019 pass) (depends on T021)
  - Done as: the section also covers US2 and US3 (portal, canceling, past_due, ended), and the delete-confirmation sentence; so T032 and T036 were done here. Smart Cleaner grew 1.2 KB (22 texts in the main catalog).

**Checkpoint**: se paga y el plan llega, por aviso o por `sync`; quickstart, escenarios 1–8 y 15–16 (con Stripe
de prueba)

---

## Phase 4: User Story 2 - Gestionar la suscripción (Priority: P2)

**Goal**: facturas, medio de pago y cancelación en el Portal; volver al plan de prueba sin perder nada; borrar
la cuenta y la CLI

**Independent Test**: con una suscripción simulada activa, el Portal se abre; al cancelar, el plan se conserva
hasta la fecha y después vuelve a `trial` con las claves y el historial intactos (spec, US2)

### Tests for User Story 2 ⚠️

- [X] T024 [P] [US2] Extend `apps/api/tests/unit/billing/service.test.ts`: `portal()` returns the provider URL with the return to `/<lang>/account`, and `no-subscription` without a customer; `state()` shows `canceling` with `currentPeriodEnd` for `cancel_at_period_end`; a subscription that ends sets `trial`
- [X] T025 [P] [US2] Write `apps/api/tests/integration/billing-downgrade.test.ts` against real PostgreSQL (FR-023, SC-005, research R10): an organization with 20 active keys and 1 500 history entries goes back to `trial`; no key is revoked and every key still authenticates; creating a key is refused with the existing key-limit code; saving to the history is refused with `history.full`; nothing is deleted
- [X] T026 [P] [US2] Extend `apps/api/tests/contract/account-manage.test.ts` (FR-024, research R9): deleting an account with an active subscription cancels it at once in the provider first; if the provider does not answer, `503 billing.unavailable` and the account still exists; without a subscription, deletion is unchanged. Extend the inactivity tests in `apps/api/tests/integration/history-deletion.test.ts` (or the 006 inactivity test) so the sweep cancels too and retries a failed cancellation the next day
  - Done as: in `apps/api/tests/contract/billing.test.ts` («deleting an account with a subscription»), which already has the provider; `account-manage.test.ts` stays unchanged. The inactivity sweep keeps its `{ warned, deleted }` result (006 tests unchanged) and simply retries the next day.
- [X] T027 [P] [US2] Extend `apps/api/tests/integration/admin-cli.test.ts` (FR-050, FR-051): `org list` shows `billing` (`—`, `active`, `past_due`, `canceling`, `canceled`) with no Stripe ids; `org set-plan` on an organization with an active subscription warns and needs `--force`; `org deactivate` on one schedules the cancellation at period end and says so
- [X] T028 [P] [US2] Extend `apps/web/tests/e2e/billing.spec.ts`: with a subscription, «Gestionar la suscripción» requests `portal` and navigates; `canceling` shows the date; the delete-account confirmation says the subscription will be cancelled

### Implementation for User Story 2

- [X] T029 [US2] Add `portal()` to `apps/api/src/billing/service.ts` and `POST /account/billing/portal` (bucket `billing`) to `apps/api/src/routes/v1/billing.ts` (makes T024 pass)
  - Done as: with T020 and T021 (the portal shares their code).
- [X] T030 [US2] Make `remove()` in `apps/api/src/account/service.ts` cancel an active subscription at once through the billing service before deleting, refusing with an `unavailable` outcome that the route maps to `503 billing.unavailable`; the inactivity sweep in `apps/api/src/account/inactivity.ts` skips and retries such accounts. Delete the `subscriptions` row with the account (makes T026 pass) (depends on T029)
- [X] T031 [US2] Update `apps/api/src/admin/cli.ts` (makes T027 pass); fix whatever T025 shows, if anything, without changing the 006 or 007 contracts (makes T025 pass)
  - Done as: `billing` is optional in `CliDeps`, so the 003 CLI tests are unchanged; the CLI builds the service from the same three variables as the API. T025 needed no fix: the 006 and 007 limits already refuse only new keys and entries.
- [X] T032 [US2] Add «Gestionar la suscripción», the `canceling` state and the delete-confirmation sentence to `apps/web/src/islands/AccountIsland.vue`, with their texts (makes T028 pass)
  - Done as: in T023.

**Checkpoint**: facturas, tarjeta, cancelación y vuelta a prueba; quickstart, escenarios 9–12 y 17–18

---

## Phase 5: User Story 3 - Cobros que fallan (Priority: P3)

**Goal**: el cobro fallido se avisa y conserva el plan; si se pierde, vuelve a prueba

**Independent Test**: una suscripción simulada pasa a `past_due` (plan conservado, aviso con el reintento) y
después a `canceled` o `unpaid` (vuelta a `trial`) (spec, US3)

### Tests for User Story 3 ⚠️

- [X] T033 [P] [US3] Extend `apps/api/tests/unit/billing/service.test.ts` and `events.test.ts`: `invoice.payment_failed` with the subscription `past_due` keeps `organization` and `state()` returns `past_due` with `nextRetryAt`; `invoice.paid` clears it; `unpaid` and `canceled` after retries set `trial` (FR-030, FR-031)
- [X] T034 [P] [US3] Extend `apps/web/tests/e2e/billing.spec.ts`: `past_due` shows the failed charge, the retry date and «Gestionar la suscripción» to change the card; after losing it, the offer comes back with an explanation

### Implementation for User Story 3

- [X] T035 [US3] Read `latest_invoice.next_payment_attempt` into `nextRetryAt` in `apps/api/src/billing/stripe.ts` and store it (makes T033 pass)
  - Done as: in T014 (`latest_invoice` expanded and read).
- [X] T036 [US3] Show `past_due` and the lost-subscription explanation in `apps/web/src/islands/AccountIsland.vue`, with their texts (makes T034 pass)
  - Done as: in T023.

**Checkpoint**: quickstart, escenarios 13–14

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T037 [P] Update `docs/privacidad.md` (FR-064): a «Pagos» section (what goes to Stripe: the account e-mail and the organization id; what Stripe collects on its own pages: card, billing and tax data; what URLkit keeps: the `subscriptions` row and nothing of payment; cancellation, invoices and deletion), the Stripe row in «Proveedores y qué registran» marked _por confirmar_ like the others, «Qué no se guarda nunca», the date and the versions list
  - Done as: a «Pagos» section, the Stripe row marked _por confirmar_ (account, region and contract), a line in «Qué no se guarda nunca», the date and the versions list.
- [X] T038 [P] Update `docs/arquitectura.md`: the «Pagos» row says Stripe through its REST API without SDK, with hosted Checkout and Customer Portal (research R1, R2); a versions-table row
- [X] T039 [P] Update `infrastructure/README.md`: the three variables, the webhook endpoint to register in Stripe with its six event types, the Stripe dashboard settings of contracts/stripe.md «Configuración en el panel de Stripe», and that payments stay off until they are set; outbound HTTPS to `api.stripe.com` is allowed by the egress rules (public address)
- [X] T040 [P] Update `apps/web/src/pages/[lang]/api.astro` with a paragraph on `/v1/account/billing` and that payments happen on Stripe's pages, the price taken from a constant checked against `plans.json` by `apps/web/tests/unit/api-limits.test.ts` (no hand-copied figure)
  - Done as: `PAID_PLAN` in `apps/web/src/lib/api-limits.ts`, checked against `plans.json` by its test, so the page never has a hand-copied price.
- [X] T041 [P] Write `specs/009-paid-plans/validation/usability.md` with the SC-007 protocol (group B of `specs/002-v2-network-analysis/validation/session-day.md`, after the batches test: find the price, pay in test mode with a test card, then find an invoice), its preparation with Stripe in test mode, and a rehearsal without participants if a Stripe test account is available; update `session-day.md`
  - Done as: not rehearsed, because it needs a Stripe test account; the protocol says so. Group B blocks go from 35 to 45 minutes in `session-day.md`.
- [X] T042 [P] Write `apps/api/tests/integration/stripe-live.test.ts`, run only with `STRIPE_TEST_SECRET_KEY` (and a test price id) and skipped otherwise **also in CI**, with a comment saying why it is the exception to `apps/api/tests/requires.ts` (no Stripe account in CI): create a customer, a Checkout session and a Portal session against Stripe test mode, read the price, and delete the customer
  - Done as: `STRIPE_TEST_SECRET_KEY` and `STRIPE_TEST_PRICE`; skipped in this run, so `pnpm test` reports one skipped file on purpose.
- [X] T043 [P] Update `CLAUDE.md`: a paragraph «La v3, séptima parte» (Stripe without SDK; the plan follows the subscription state read from Stripe; payments off without the three variables, also in production; `subscriptions` holds no payment data; deleting an account cancels first), and remove «pagos» from «Lo que todavía no existe»
- [X] T044 Run the quality gates (`pnpm lint`, `pnpm typecheck`, `pnpm boundaries`, `pnpm test` with `DATABASE_URL`, `REDIS_URL`, `SMTP_URL` and `MAILPIT_URL`, `PW_CHANNEL=chrome pnpm test:e2e`, `pnpm build`, `pnpm size`, `pnpm lhci`, `infrastructure/check-selfhosted.sh`) and record them in `specs/009-paid-plans/validation/quality-gates.md`
  - Done as: all green. One 006 test failed once under load and is a pre-existing flake with a known cause (it splits the secret on `_`); recorded in `validation/quality-gates.md` and left untouched.
- [X] T045 Run the quickstart scenarios that need no Stripe account (1, 3 with a faked price, 15, 18, 19) against the rebuilt `selfhosted` profile and record them in `specs/009-paid-plans/validation/quickstart.md`
  - Done as: scenarios 1, 15, 18 and 19 against the rebuilt image; the rest point to the tests that cover them until T047.
- [X] T046 Measure SC-002's local half: with `MemoryBillingProvider` replaced by the local fake Stripe server of T013, the time from a webhook to the new plan, p99 below 1 s; record it in `validation/quickstart.md`
  - Done as: p99 4.8 ms from a signed event to the new plan, with the real HTTP provider against a local fake Stripe; plus the keys' cache of under a minute.
- [X] T047 With the person's Stripe test account (blocked until they provide it), run quickstart scenarios 2, 4–14, 16 and 17 with `stripe listen` and a test clock, and record them in `validation/quickstart.md`
  - Done as: every scenario run in a Stripe sandbox (13 with another test card; 11–14 with the clock's customer created beforehand). Finding 1 (subscribing again was charged and not applied) fixed test-first and run again; then 2–5, also test-first (contract 1.9.0, `endedReason`) and 6, found while checking them (deleting an account closes its open Checkout). All recorded in `validation/quickstart.md`.

## Amendment 2026-12-17: terms of service (FR-015, FR-072, FR-073, SC-009)

Before opening payments: the web published no terms of service and Checkout did not ask to accept them. Research R13. No migration, no `/v1` contract change, no change to `packages/core`.

- [X] T047a Tests first in `apps/api/tests/unit/billing/stripe.test.ts`: the Checkout session call sends `consent_collection[terms_of_service]=required` and `custom_text[terms_of_service_acceptance][message]` with a link to `${webOrigin}/${lang}/terms` for `es` and `en` (SC-009); see them fail
- [X] T047b Make T047a pass in `apps/api/src/billing/stripe.ts` (and `service.ts` if the provider needs the terms URL passed in), with the message in Spanish or English by the session's locale; update the T013 fake Stripe server and `apps/api/tests/integration/stripe-live.test.ts` if they reject the new parameters
  - Done as (2026-12-17): `CheckoutRequest` gains `termsUrl`, which the service builds as `${webOrigin}/${lang}/terms`; the checkbox text lives in `stripe.ts`, in Spanish and English, like the mail templates. The fake Stripe server is the one inside `stripe.test.ts`; `stripe-live.test.ts` passes the URL and says the test account needs it in its public details. Not yet run against Stripe test mode: the parameter names come from Stripe's API and are checked with T047h.
- [X] T047c [P] Create `apps/web/src/lib/terms.ts` exporting `TERMS_EFFECTIVE` (an ISO date or `null`, `null` until the text is approved) and `apps/web/src/pages/[lang]/terms.astro`, like `about.astro`, whose `getStaticPaths` returns no path while it is `null` (FR-073); the page shows the effective date and the text in `es`, `en` and `de-CH` (FR-072)
- [X] T047d [P] Add the link to the terms in the footer of `apps/web/src/layouts/Base.astro` and next to the offer of `apps/web/src/islands/AccountIsland.vue`, both only when `TERMS_EFFECTIVE` is set; texts in `packages/i18n/src/es.json`, `en.json` and `de.json`, the German ones on the 014/T040 review list
- [X] T047e [P] e2e: `apps/web/tests/e2e/pages.spec.ts` covers `/es/terms`, `/en/terms` and `/de/terms` (axe, 320 px) when `TERMS_EFFECTIVE` is set, and expects a 404 and no footer link when it is `null`; `apps/web/tests/e2e/billing.spec.ts` checks the offer's link the same way; FR-071 still holds on the tool pages
  - Done as (2026-12-17): T047c–T047e with `TERMS_EFFECTIVE = null`, so nothing is published; the page has its title and effective date and waits for the text (T047g). Gates: lint, typecheck, boundaries, `pnpm test` (3144 passed), `pnpm test:e2e` 466/466, `pnpm build` and `pnpm size` (`/es/account/` 39.55 kB). With a temporary date, `pages.spec.ts` and `billing.spec.ts` 62/62, `/es/terms`, `/en/terms` and `/de/terms` accessible at 320 px; the date was set back to `null`.
- [X] T047f Write the draft of the terms in Spanish in `specs/009-paid-plans/validation/terms-draft.md`, from this spec (price, limits, monthly billing, cancellation at period end, notice before a price change, refunds made by the operator, plan back to trial without losing data, no availability guarantee, privacy in `docs/privacidad.md`) and the seller's details the person gives; mark what needs the legal review
  - Started (2026-12-17): the draft is written, with every point taken from this spec and `docs/privacidad.md`; the seller's details, the price, the refund policy and the notice period are marked [PENDIENTE], and taxes, liability, governing law and withdrawal [REVISIÓN JURÍDICA]. Stays open until the person fills them in.
  - Updated (2026-12-20): charged always in dollars (T047l), the e-mails Stripe sends, the end of the retries measured with test clocks, the countries still undecided, and [PROPUESTA] texts for refunds, the notice period and deleting the account, for the person to accept or change. Still open: the seller's details, the countries, the CFDI and the legal review.
  - Done (2026-12-20): approved by the person **without a legal review first**, to open payments; how each [PENDIENTE], [PROPUESTA] and [REVISIÓN JURÍDICA] mark was resolved is in the draft's «Aprobado» section, and the decisions in `seller.md` («Decidido (2026-12-20)»): any country, name and contact address on the page with the physical address and phone left to Stripe, the proposals accepted.
- [X] T047g Once the person and the legal review approve the text: write it into `terms.astro` in `es`, `en` and `de-CH`, set `TERMS_EFFECTIVE`, and add the German page to the 014/T040 review list
  - In progress (2026-12-20): the approved text is in `terms.astro` in the three languages; `SELLER_NAME` and `CONTACT_EMAIL` join `TERMS_EFFECTIVE` in `apps/web/src/lib/terms.ts`, and the build fails if the date is set without them. `ui.account.delete.billing` now says the part of the month already paid is not refunded (section 12). The header e2e accepts `/es/terms` once the terms are in force. Checked with temporary values (date, a test name and `contacto@example.com`), then set back to `null`. Left: the person's name and contact address, the date, and the German review.
  - Done (2026-12-21): the person entered the name and the contact address (an alias on the domain, forwarded by Porkbun) and `TERMS_EFFECTIVE = '2026-12-21'`; the terms are built in the three languages and linked from the footer and the offer. The German review stays with 014/T040.
- [X] T047h Document the new dashboard setting (_Public details_ → terms URL) in `infrastructure/README.md`, «Pagos (Stripe)»; update `CLAUDE.md` («La v3, séptima parte») and `docs/privacidad.md` if the acceptance changes what Stripe records; run the quality gates and record them in `validation/quality-gates.md`
  - In progress (2026-12-21): the setting was already documented (`infrastructure/README.md`, «Pagos (Stripe)», step 6); `CLAUDE.md`, `README.md` and `docs/privacidad.md` (Stripe records the acceptance) updated. Left: the person puts `https://urlpocketknife.com/es/terms` in _Public details_ of the live account once the release is out.
  - Released (2026-12-21, `production` at `3d9bbb1`): the three pages answer in production; Cloudflare's Email Address Obfuscation was hiding the contact address and was turned off (001 `validation/deployment-run.md`). Left: the URL in Stripe.
  - Done (2026-12-21): `https://urlpocketknife.com/es/terms/` saved in _Settings → Business → Public details_ of the live account (Claude, through the browser, at the person's request).
- [X] T047i Set the price the person decided on 2026-12-19, 29 USD a month, in `apps/api/src/quota/plans.json`, the in-memory provider, `apps/web/src/lib/api-limits.ts` and their tests
  - The live and test prices in Stripe must be created again in USD: with the old euro price, the API turns payments off (`billing.price-mismatch`).
- [X] T047k The price includes taxes (person's decision of 2026-12-19, FR-002): tests first in `apps/api/tests/unit/billing/{service,stripe}.test.ts`, then `taxIncluded` in `ProviderPrice`, read from the `tax_behavior` of the Stripe price; payments stay off (`billing.price-mismatch`) unless it is `inclusive`. Texts of the account and of `api.astro` in `es`, `en` and `de`, the German ones on the 014/T040 review list
  - Test account (2026-12-19): new price of 29 USD a month, tax inclusive, the euro price archived, the product renamed to «URL Pocket Knife Organization» and the tax id editable in the Customer Portal. `stripe-live.test.ts` passes against it: price, Checkout session with the terms checkbox, and portal. A subscription created through the Stripe API went through plan, cancellation and account deletion; the person then paid in the Checkout form: 29.00 USD, VAT included, plan active on return. Adaptive Pricing showed the local currency with a 2–4 % fee for the customer (`validation/quickstart.md`, finding 7): fixed in T047l.
  - Live account (2026-12-20), prepared without opening payments: public name, statement descriptor, product and price (`price_1UorX6LAsROOhkQIXzE2sTar`, 29 USD tax inclusive), customer emails, Customer Portal and webhook endpoint; no tax registration, no terms URL and no keys on the server (`validation/quickstart.md`, «Cuenta real»).
- [X] T047l Charge in the advertised currency (person's decision of 2026-12-19, FR-002): test first in `apps/api/tests/unit/billing/stripe.test.ts`, then `adaptive_pricing[enabled]=false` in the Checkout session of `apps/api/src/billing/stripe.ts`
- [ ] T047j Decide the open points of `specs/009-paid-plans/validation/seller.md` (countries, public address and phone, CFDI) with an accountant and the legal review; amend the spec with what changes in the product before implementing it
  - Partly decided (2026-12-20, `seller.md`, «Decidido»): any country; the terms name the seller and a contact address, and leave the physical address and phone to Stripe's public details and receipts. Payments opened on 2026-12-21 with the rest pending by the person's decision. Left: the tax regime, Stripe's tax registration, how a CFDI is issued and VAT to foreign customers (accountant, questions 1–4); the legal review of the terms, including whether the address and phone through Stripe satisfy LFPC art. 76 Bis III; and amending the spec if any of it changes the product.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies
- **Foundational (Phase 2)**: depends on Setup and BLOCKS all user stories
- **US1 (Phase 3)**: depends on Foundational
- **US2 (Phase 4)**: depends on US1 (it needs a subscription to manage)
- **US3 (Phase 5)**: depends on US1; independent of US2 except that both edit `service.ts` and
  `AccountIsland.vue`
- **Polish (Phase 6)**: depends on the stories it covers. T044–T046 come last; T047 waits for the
  person's Stripe test account
- **Amendment 2026-12-17**: T047a → T047b; T047c → T047d → T047e; T047f waits for the seller's details
  and T047g for the approval of the text; T047h last

### Within Each User Story

- Tests first and failing → service → routes → web
- The tool, account, batch, history and report tests stay green at every checkpoint (SC-008)

### Within Foundational

- T003 → T004 (migration); T005 → T006 (stores, T006 also after T004)
- T008 → T009 (contract, then SDK)
- T010 → T011 (signatures); T012 → T013 → T014 (providers)
- T007 (plans) in parallel with all of them

### Parallel Opportunities

- Setup: T001 and T002 in parallel
- Foundational: the chains above in parallel
- US1: tests T015–T019 in parallel; then T020 → T021 → T022 and, after T021, T023
- US2: tests T024–T028 in parallel; then T029 → T030, and T031, T032
- US3: T033 and T034 in parallel
- Polish: T037–T043 in parallel

## Parallel Example: User Story 1

```bash
# Todas las pruebas de la US1 a la vez (fallan hasta implementar):
T015 apps/api/tests/unit/billing/service.test.ts
T016 apps/api/tests/unit/billing/events.test.ts
T017 apps/api/tests/contract/billing.test.ts
T018 privacy.test.ts y observability.test.ts
T019 apps/web/tests/e2e/billing.spec.ts

# Después:
T020 billing/service.ts → T021 routes/v1/billing.ts → T022 server.ts, y T023 AccountIsland.vue
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Fases 1 y 2.
2. Fase 3 (US1).
3. **Parar y validar**: con el proveedor en memoria, todas las pruebas; con Stripe de prueba, si la persona
   tiene cuenta, escenarios 1–8 y 15–16.

### Incremental Delivery

1. Base → US1 → validar (se paga y llega el plan).
2. US2 → validar (gestionar, cancelar, borrar la cuenta).
3. US3 → validar (cobros fallidos).
4. Solo entonces se abren los pagos, después de T037 (privacidad), T039 (configuración de Stripe), el
   precio definitivo en `plans.json` y en Stripe, y las condiciones del servicio publicadas (T047a–T047h).

### Notes

- [P] = ficheros distintos, sin dependencias pendientes.
- Ninguna tarea cambia `packages/core` ni las páginas de las herramientas.
- Ninguna tarea añade dependencias: Stripe se usa por su API REST (research R2).
- Tú no commiteas (`CLAUDE.md`): al terminar cada tarea, deja el árbol listo y enumera los ficheros.
