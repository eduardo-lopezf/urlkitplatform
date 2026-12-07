---

description: "Task list for URLkit v3, part 4 (accounts and self-service)"
---

# Tasks: Versión 3 de URLkit, cuarta parte — cuentas y autoservicio

**Input**: Design documents from `/specs/006-user-accounts/`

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

Es el monorepo de las features 001–005 (ver [plan.md](./plan.md), "Source Code"). Las rutas son
relativas a la raíz del repositorio. Los identificadores de tarea son de esta feature: `T001` aquí
no es el de otra; cuando se cita otra se escribe "003/T*nnn*".

Los identificadores son definitivos. Si más adelante hace falta una tarea nueva, lleva sufijo de
letra (`T012a`) y no se renumera nada (`CLAUDE.md`).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: arquitectura documentada, correo de desarrollo, dependencia y configuración

- [X] T001 Update `docs/arquitectura.md`, **before any code**. In the "Versión 3 — plataforma" table add two rows: «Correo saliente: SMTP con `nodemailer`, desde `apps/api`; Mailpit en desarrollo y CI» (research R3) and «Sesión de la cuenta: token opaco en `Authorization`, guardado en el navegador solo en las páginas de la cuenta; ninguna cookie» (research R1). Add a changelog row `1.8.0 | 2026-11-19`. Do not touch anything else
- [X] T002 In `specs/006-user-accounts/research.md`, R12: the web e2e tests run without an API (`apps/web/tests/e2e/fixtures.ts` answers with `page.route`), so the account e2e tests mock `/v1/account`; Mailpit is used by the API's SMTP integration test and by the quickstart. Change only that bullet
- [X] T003 [P] Add a `mailpit` service to `docker-compose.yml`: image `axllent/mailpit` (exact current version), `logging: *logging`, ports `127.0.0.1:1025:1025` (SMTP) and `127.0.0.1:8025:8025` (web), networks `[default, internal]`, **in the default services only** (not in `selfhosted`: production uses a real provider). Give `api` in the `full` profile `SMTP_URL: ${SMTP_URL:-smtp://mailpit:1025}` and `MAIL_FROM: ${MAIL_FROM:-URLkit <no-reply@localhost>}`; in `selfhosted`, `SMTP_URL` and `MAIL_FROM` come from `.env` with no default
- [X] T004 [P] Add `SMTP_URL` and `MAIL_FROM` to `.env.example` with comments: the provider is still to be chosen and needs its row in `docs/privacidad.md` before accounts open; without `SMTP_URL` accounts are disabled outside production and the API refuses to start in production
- [X] T005 [P] Add `nodemailer` (exact current major) to `apps/api/package.json` dependencies and `@types/nodemailer` to devDependencies; run `pnpm install`
  - Done as: `nodemailer` pinned exactly to 10.3.1 (2026-10-29) and `@types/nodemailer` to 8.0.2, instead of the newest 10.6.0, published four days before, to avoid a release that young. It has no runtime dependencies.
- [X] T006 [P] Add a Mailpit service (`axllent/mailpit`, port 1025 and 8025) to the `quality` job of `.github/workflows/ci.yml`, next to Valkey and PostgreSQL, and set `SMTP_URL=smtp://localhost:1025` and `MAILPIT_URL=http://localhost:8025` for `pnpm test`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: tablas de cuentas, contrato, planes y correo

**⚠️ CRITICAL**: ninguna historia puede empezar hasta terminar esta fase

- [X] T007 Extend `apps/api/tests/integration/db.test.ts`: migrating up creates `accounts`, `account_sessions` and `sign_in_challenges` with exactly the columns, types, keys and constraints of [data-model.md](./data-model.md), including:
  - `accounts.email` unique, 3–254 characters; `accounts.organization_id` **unique** and a foreign key to `organizations.id`;
  - `account_sessions.id` matching `^[0-9a-hjkmnp-tv-z]{12}$`, `secret_hash` exactly 32 bytes, `account_id` with `ON DELETE CASCADE`;
  - `sign_in_challenges.purpose` limited to `sign-in`/`email-change`; `code_hash` 32 bytes; `link_hash` 32 bytes and present only for `sign-in`; `account_id` present only for `email-change`, with `ON DELETE CASCADE`; `failed_attempts` between 0 and 5;
  - deleting an account deletes its sessions and challenges; migrating down `0003-accounts` alone leaves the tables of 003 and 005; columns match the Kysely `Database` interface. Confirm it fails
- [X] T008 Write `apps/api/src/db/migrations/0003-accounts.ts` with `up` and `down`, add the tables to `apps/api/src/db/schema.ts` and register the migration in `apps/api/src/db/migrate.ts` (makes T007 pass)
  - Done as: a check also ties the shape of a challenge to its purpose: a sign-in has a link and no account; an address change, an account and no link. `migrateDownOnce()` (005) reverts it alone.
- [X] T009 [P] Write `packages/contracts/src/v1/account.ts` with the Zod schemas of [contracts/api-account.md](./contracts/api-account.md) (sign-in, verify, `Account`, keys, usage, email change, delete) and export them. In `packages/contracts/src/errors.ts` add the eight codes of that contract
  - Done as: `ToolError` does not change: the attempts left of `account.code-invalid` travel in `message.params.attemptsLeft`, which already exists. contracts/api-account.md corrected.
- [X] T010 Declare the `accountSession` bearer security scheme and the operations of [contracts/api-account.md](./contracts/api-account.md) in `packages/contracts/src/openapi.ts`, with the tag `account`, `security: [{ accountSession: [] }]` on those that need a session and none on `sign-in` and `verify`. Bump the contract to 1.4.0. Regenerate `packages/contracts/openapi.json`; extend `packages/contracts/tests/divergence.test.ts` with the designed operations, like the batches (005/T008), and `security.test.ts` so `/account` operations require `accountSession` where the contract says so
  - Done as: 12 operations; `sign-in` and `verify` declare `security: []`. Contract 1.4.0; only the `MessageCode` and `ErrorCode` enums of existing components grow.
- [X] T011 Regenerate the SDK types (`pnpm --filter @urlkit/sdk generate`) and run its tests: the coverage test still asks only for the ten `tools` methods. No account methods in `packages/sdk/src/`
- [X] T012 [P] Extend `apps/api/tests/unit/plans.test.ts`: the plan `trial` has the limits of research R8 (30/h and 150/day per network tool, 1 200/h local, 600/h `batches`, batch section 50/200/1); `maxActiveKeys` is 5 in `trial`, 20 in `organization` and absent in `anonymous`; `maxActiveKeysFor()` returns `undefined` without it; the anonymous plan gains the three new buckets, which every other plan inherits (003, FR-025): `account-sign-in` 10/h and 30/day, `account-sign-in-email` 5/h and `account` 600/h, and no existing bucket of any plan changes; the schema rejects a `maxActiveKeys` below 1. Confirm it fails
- [X] T013 Add `trial`, `maxActiveKeys` and the buckets `account`, `account-sign-in` and `account-sign-in-email` to `apps/api/src/quota/plans.json`, `plans.schema.json`, `plans.ts` (`maxActiveKeysFor()`) and `types.ts` (makes T012 pass). Update `apps/web/src/lib/api-limits.ts` and its test so the API page shows the `trial` column
  - Done as: `trial` and `API_LIMITS.trial` are in place and checked against `plans.json`; the API page shows the column in T057, where its width at 320 px is checked. The 003 CLI test `plans list` now expects `trial` too.
- [X] T014 Write `apps/api/src/account/store.ts`: the `AccountStore` interface (accounts, sessions, challenges, linking an organization, deleting) and `MemoryAccountStore`, with `apps/api/tests/account-store-behaviour.ts`, the cases both stores must pass, like 005/T012
  - Done as: organizations stay in the KeyStore of the 003; the account service creates and deactivates them there. `takeChallenge()` deletes and returns in one step, so a code and its link cannot both be used.
- [X] T015 [P] Write `apps/api/src/account/mail/mailer.ts`: the `Mailer` interface (`send({ to, subject, text, html })`), `MemoryMailer` for tests (keeps the sent messages) and `SmtpMailer` on `nodemailer` from `SMTP_URL` and `MAIL_FROM`; and `apps/api/src/account/mail/templates.ts` with the four mails of [contracts/api-account.md](./contracts/api-account.md), in es and en, with no remote images or tracking links (FR-055)
  - Done as: the templates are human text of the API, kept in `apps/api/src/account/mail/` without importing `packages/i18n` (only `presentation/` may). `smtpOptions()` reads `smtp://` and `smtps://` URLs with credentials and sets the timeouts, which `createTransport(url, …)` would not take.
- [X] T016 [P] Write `apps/api/tests/integration/mail.test.ts` (skipped without `SMTP_URL` and `MAILPIT_URL`, required in CI): `SmtpMailer` delivers a sign-in mail to Mailpit, read back through Mailpit's API with the code and the link, and nothing is written to the logs
  - Done as: passes against the development Mailpit (`docker compose up -d mailpit`, v1.29.7), plus a test of `smtpOptions()`.
- [X] T017 Write `apps/api/src/db/account-store.ts`, the PostgreSQL `AccountStore`, and `apps/api/tests/integration/account-store.test.ts` running `account-store-behaviour.ts` against it (makes T014's cases pass on both stores)

**Checkpoint**: las tablas migran arriba y abajo, el contrato publica `/v1/account`, el SDK sigue en
verde, los planes tienen `trial` y el correo llega a Mailpit.

---

## Phase 3: User Story 1 - Crear una cuenta y entrar (Priority: P1) 🎯 MVP

**Goal**: una persona crea su cuenta con su dirección, entra con el código o con el enlace, tiene su
organización con el plan `trial`, y sale. Las herramientas no cambian.

**Independent Test**: quickstart, escenarios 1–8.

### Tests for User Story 1 ⚠️

> **Escribe estas pruebas primero y comprueba que fallan**

- [X] T018 [P] [US1] Write `apps/api/tests/unit/account/challenge.test.ts` (research R2): a code has 6 digits and a link token 32 random bytes in base64url; only their SHA-256 is stored; a challenge expires 15 minutes after creation; using the code or the link deletes the challenge, so the other no longer works; a wrong code reports the attempts left and the fifth one deletes the challenge; codes are compared in constant time
- [X] T019 [P] [US1] Write `apps/api/tests/unit/account/session.test.ts` (research R1): a token matches `uks_` + 12 base32 + `_` + 43 base64url; only the id and the SHA-256 of the secret are stored; a session is valid while `last_used_at` is less than 30 days old; `last_used_at` is written at most once per hour; a malformed token, an unknown one, an expired one and one of a deleted account give the same `invalid`
- [X] T020 [P] [US1] Write `apps/api/tests/unit/account/service.test.ts` for signing in, with `MemoryAccountStore`, `MemoryMailer` and an injected clock: `signIn()` answers the same for an address with and without an account (FR-004) and sends one mail with the code and the link `<web>/<lang>/account/sign-in#t=<token>`; addresses are normalized (lower case, trimmed); verifying a new address creates the account, its organization `cuenta-<8 caracteres>` on the plan `trial`, and a session; verifying an existing one opens a session without creating anything; `signOut()` and `signOutAll()` end sessions at once; the mail is sent after the challenge is stored and a mail failure deletes the challenge and reports `mail.unavailable`
- [X] T021 [P] [US1] Write `apps/api/tests/contract/account-auth.test.ts`, every response validated against `packages/contracts/openapi.json`: `POST /v1/account/sign-in` (202, 400, 429 by visitor and by address, 503 `mail.unavailable`), `POST /v1/account/verify` (200 with the code and with the link, 400 `account.code-invalid` with `attemptsLeft`, 410 `account.challenge-expired`), `sign-out`, `sign-out-all` and `GET /v1/account` (401 `auth.missing` without a session, 401 `auth.invalid` with a bad one or with an API key); CORS allows `Authorization` and `DELETE` from the web origin on `/v1/account/*` only, and not on `/v1/clean`
  - Done as: the response validator against `packages/contracts/openapi.json` moved from `batches.test.ts` to `apps/api/tests/contract/published.ts`, shared by both.
- [X] T022 [P] [US1] Extend `apps/api/tests/integration/privacy.test.ts` and `observability.test.ts`: across signing in, verifying and signing out, logs, traces and the error scrubber never contain the address, the code, the link token or a `uks_` token (FR-053, SC-006)
- [X] T023 [P] [US1] Write `apps/web/tests/e2e/account.spec.ts` with `/v1/account/*` mocked through `page.route`: asking for access on `/es/account/sign-in` shows the code step; entering the code opens `/es/account` with the address, the organization and the plan; a link `#t=<token>` shows a «Entrar» button and only pressing it sends the token; signing out in one tab sends the other back to sign-in (`storage` event); both pages pass `expectAccessible()` at desktop and 320 px, in es and en
- [X] T024 [P] [US1] Extend `apps/web/tests/e2e/privacy.spec.ts`: no page sets or sends a cookie; the tool pages never send `Authorization` and never read the session key of `localStorage`, with a session stored or not; the account pages send `Authorization` only to `/v1/account` (FR-052, SC-003). Replace the 003 test «the web never sends an Authorization header» by this one, keeping its intent for the tool pages
  - Done as: the 003 test is replaced by two: the tool pages, with a session stored, never send `Authorization`, never read its `localStorage` key (recorded through `Storage.prototype.getItem`) and set no cookie; the account pages send it only to `/v1/account`. `pages.spec.ts` also covers the two sign-in pages at 320 px.

### Implementation for User Story 1

- [X] T025 [P] [US1] Write `apps/api/src/account/challenge.ts` (makes T018 pass)
- [X] T026 [P] [US1] Write `apps/api/src/account/session.ts` (makes T019 pass)
- [X] T027 [US1] Write the sign-in part of `apps/api/src/account/service.ts`: `signIn()`, `verify()`, `signOut()`, `signOutAll()` and `get()` (makes T020 pass)
  - Done as: `get()` shows what is left of each limit through `limiter.peek()`, so T041 and T048 were done here. Two first sign-ins of one address at once: the loser's spare organization is deactivated.
- [X] T028 [US1] Write `apps/api/src/routes/v1/account.ts` with `sign-in`, `verify`, `sign-out`, `sign-out-all` and `GET /v1/account`, each reading as validate, identify, limit, invoke, measure, respond. Add `identifyAccount()` to `apps/api/src/routes/v1/shared.ts`: no header is `auth.missing`, a `uk_` key or a bad token is `auth.invalid`, a store failure is `503 account.unavailable`. In `apps/api/src/auth/verify.ts`, a `uks_` token on the tools is `invalid`. In `apps/api/src/app.ts`, `accountStore` and `mailer` in `AppDeps`, the routes registered, and CORS with `Authorization` and `DELETE` only on `/v1/account/*` (research R6)
  - Done as: `apps/api/src/auth/verify.ts` needed no change: a `uks_` token never matches the key format `uk_<id>_<secret>`, so it is already `auth.invalid` on the tools (contract test). `identifyAccount()` lives in `routes/v1/account.ts`, the only place that uses it. AppDeps gains `keyStore`, `accountStore` and `mailer` (null when accounts are disabled).
- [X] T029 [US1] Add the limits of research R9 in the routes: `account-sign-in` by visitor pseudonym and `account-sign-in-email` by a daily HMAC of the address with the pseudonym's daily key; never the address in a Valkey key (makes T021 pass)
  - Done as: `addressHash()` in `apps/api/src/privacy/subject-hash.ts`, with the daily key of the pseudonym. A bad session spends one anonymous `account-sign-in` use, like a bad key on the tools. Verifying a code is limited by visitor too.
- [X] T029a [US1] Add a daily window of 10 to `account-sign-in-email` in `apps/api/src/quota/plans.json` (research R9, 2026-12-05), with its value in `apps/api/tests/unit/plans.test.ts` and `apps/api/tests/integration/quota.test.ts`
- [X] T030 [US1] In `apps/api/src/server.ts`: `SMTP_URL` and `MAIL_FROM` build `SmtpMailer`; without `SMTP_URL`, accounts are disabled outside production (every `/v1/account` operation answers `503 mail.unavailable`, logged once as `accounts.disabled`) and the API refuses to start in production. Delete expired challenges at start-up and every 5 minutes, like the batch retention
  - Done as: accounts also need `DATABASE_URL`; without it or without `SMTP_URL` every `/v1/account` operation answers `503 mail.unavailable`.
- [X] T031 [US1] In `apps/api/src/privacy/logger.ts`, redact e-mail addresses and `uks_` tokens in every field, like keys (research R11) (makes T022 pass)
- [X] T032 [P] [US1] Write `apps/web/src/lib/account-session.ts` (the token in `localStorage` through `lib/storage.ts`, the `storage` event, `fetch` to `/v1/account` with `Authorization`) and `apps/web/src/islands/SignInIsland.vue` (address, code, and the link confirmation from the fragment, which is read and removed from the address bar). Only the account islands may import `account-session.ts`
- [X] T033 [P] [US1] Write `apps/web/src/pages/[lang]/account/sign-in.astro` and `apps/web/src/pages/[lang]/account/index.astro` with `apps/web/src/islands/AccountIsland.vue` showing the address, the organization, its plan and its limits; texts in `packages/i18n/src/{es,en}.json` (`ui.account.*`), including the web's wording of each `account.*` and `mail.unavailable` code. Add an «Cuenta» / «Account» link to the header of `apps/web/src/layouts/Base.astro`, a plain link that checks nothing (FR-061) (makes T023 and T024 pass)
  - Changed while implementing: the «Cuenta» / «Account» link is in the footer, next to «API», not in the header: at 320 px the header holds only the brand and the language switch, and FR-061 allows the link without saying where.
- [X] T034 [US1] Add a `boundaries` rule to `.dependency-cruiser.cjs`: `apps/web/src/lib/account-session.ts` may only be imported by `apps/web/src/islands/AccountIsland.vue` and `SignInIsland.vue` (FR-052). Run `pnpm boundaries`
  - Done as: rule `account-session-only-in-account-islands`, with a seeded violation in `tooling/boundaries/fixtures/apps/web/src/islands/bad-tool.ts` checked by `tooling/boundaries/boundaries.test.ts`.

**Checkpoint**: escenarios 1–8 del quickstart; las pruebas de las herramientas siguen sin cambios
(SC-002).

---

## Phase 4: User Story 2 - Gestionar las claves propias (Priority: P2)

**Goal**: desde la cuenta se crean, listan y revocan las claves de la organización, con su máximo,
y se usan en la API como las del operador.

**Independent Test**: quickstart, escenarios 9–12.

### Tests for User Story 2 ⚠️

- [X] T035 [P] [US2] Extend `apps/api/tests/unit/account/service.test.ts`: `createKey()` returns the full key once and stores only its hash (003, R2); at `maxActiveKeys` it reports `account.key-limit`; with the organization inactive, `account.organization-inactive`; `listKeys()` never returns a secret; `revokeKey()` is idempotent and reports `account.key-not-found` for a key of another organization
- [X] T036 [P] [US2] Write `apps/api/tests/contract/account-keys.test.ts`: the three key operations as in [contracts/api-account.md](./contracts/api-account.md); a key created there works on `POST /v1/clean` with the `RateLimit-*` of the plan `trial`, exactly like one created by the operator (FR-021); revoked, it is `401 auth.invalid` once the 30 s cache has passed (FR-023); a session token on `POST /v1/clean` and on `POST /v1/batches` is `401 auth.invalid`
- [X] T037 [P] [US2] Extend `apps/web/tests/e2e/account.spec.ts`: creating a key shows it once with a copy button, the list shows id, date and state, revoking asks for confirmation, and the key limit message is shown

### Implementation for User Story 2

- [X] T038 [US2] Add `createKey()`, `listKeys()` and `revokeKey()` to `apps/api/src/account/service.ts`, reusing `apps/api/src/auth/key-format.ts` and the `KeyStore` of the 003 (makes T035 pass)
- [X] T039 [US2] Add `GET /v1/account/keys`, `POST /v1/account/keys` and `POST /v1/account/keys/{id}/revoke` to `apps/api/src/routes/v1/account.ts` (makes T036 pass)
- [X] T040 [US2] Add the keys section to `apps/web/src/islands/AccountIsland.vue`, with copy-to-clipboard (Principio III) and texts in `packages/i18n` (makes T037 pass)
  - Done as: revoking asks for confirmation inline (`role="alertdialog"`), not with `window.confirm`; the new key is shown once with `CopyButton` and hidden when it is revoked.

**Checkpoint**: escenarios 9–12 del quickstart.

---

## Phase 5: User Story 3 - Ver el consumo y borrar la cuenta (Priority: P3)

**Goal**: la persona ve su consumo y lo que le queda, cambia de dirección y borra su cuenta; las
cuentas sin uso se borran solas a los 24 meses; el operador vincula organizaciones existentes.

**Independent Test**: quickstart, escenarios 13–18.

### Tests for User Story 3 ⚠️

- [X] T041 [P] [US3] Extend `apps/api/tests/integration/quota.test.ts` and `valkey.test.ts`: `limiter.peek(subject, bucket, planId)` returns the remaining uses and the reset of each window without changing any counter (FR-031)
  - Done as: written with T027, because `GET /v1/account` needs it (US1).
- [X] T042 [P] [US3] Extend `apps/api/tests/unit/account/service.test.ts`:
  - `usage()` returns the same rows as `UsageStore.read()` for the organization, limited to the last 13 months (FR-030);
  - `get()` includes the limits with `remaining` from `peek()`;
  - `changeEmail()` sends a code to the new address and answers the same when it already has an account, whose code never works (FR-004); `verifyEmailChange()` changes the address, ends every session, opens a new one, mails the old address, and keeps no trace of the old address (FR-050);
  - `delete()` with the wrong confirmation reports `account.confirm-mismatch`; with the right one it deletes the account, its sessions and challenges and deactivates the organization (FR-040)
  - Done as: the notice to the old address and the inactivity warning are written in both languages, because the account keeps no language preference. A notice that cannot be sent does not undo the change.
- [X] T043 [P] [US3] Write `apps/api/tests/unit/account/inactivity.test.ts` with an injected clock (research R10, FR-042): an account with no sign-in and no key use for 23 months gets the warning once; signing in or using a key before 24 months clears it; at 24 months with no activity since the warning it is deleted like FR-040; a warning that cannot be sent does not stop the deletion
  - Done as: `markWarned()` added to `AccountStore` (both stores, with a behaviour case). A warning counts only if nothing happened after it; the warning goes 30 days before the 24 months, measured from the last sign-in or the end of the last day a key was used.
- [X] T044 [P] [US3] Write `apps/api/tests/integration/account-deletion.test.ts` (PostgreSQL, SC-007): after deleting an account, on request and by inactivity, its address appears in no column of any table (`accounts`, `sign_in_challenges`, and a scan of every text column of the schema); its organization is inactive; its keys verify as `invalid` once the cache has passed; its batches are cancelled by `cancelOrphaned()` (005, FR-026); its usage rows remain
  - Done as: the scan covers every `text`, `json` and `jsonb` column of the schema; a pending address change is deleted with the account (cascade).
- [X] T045 [P] [US3] Write `apps/api/tests/contract/account-manage.test.ts`: `GET /v1/account/usage`, `POST /v1/account/email`, `POST /v1/account/email/verify` and `DELETE /v1/account`, as in [contracts/api-account.md](./contracts/api-account.md)
- [X] T046 [P] [US3] Extend `apps/api/tests/integration/admin-cli.test.ts`: `account create --email --org` links an existing organization, and a sign-in with that address then manages it (FR-012); `account list` shows no address without `--show-email`; `account delete` behaves like `DELETE /v1/account`
- [X] T047 [P] [US3] Extend `apps/web/tests/e2e/account.spec.ts`: the usage table and the remaining limits; changing the address with its code; deleting with the typed confirmation, which then shows the sign-in page

### Implementation for User Story 3

- [X] T048 [US3] Add `peek()` to `apps/api/src/quota/limiter.ts` and a read to `apps/api/src/quota/store.ts` (`MemoryStore` and `RedisStore`) that never creates a key (makes T041 pass)
  - Done as: written with T027. `read()` is optional in `QuotaStore`, like `decrement()`, so the test stubs that only count need no change.
- [X] T049 [US3] Add `usage()`, `changeEmail()`, `verifyEmailChange()` and `delete()` to `apps/api/src/account/service.ts` and the PostgreSQL store (makes T042 and T044 pass)
  - Done as: `MemoryUsageStore` in `apps/api/src/usage/record.ts` for tests; AppDeps gains `usageStore` (null without a database). `remove()` deletes without confirmation, for the CLI and the inactivity sweep; `delete()` checks the typed address.
- [X] T050 [US3] Write `apps/api/src/account/inactivity.ts`, reading the last key use from `usage_daily`, and run it from `apps/api/src/server.ts` at start-up and daily with an `unref`'d timer (makes T043 pass)
  - Done as: the API builds its own account service for the sweep, with a memory limiter, since deleting spends no quota.
- [X] T050a [US3] In `apps/api/src/account/inactivity.ts`, record the warning only when the mail server takes it and retry it on the next daily run; an account whose warning never went out is deleted on its date anyway (research R10, 2026-12-05). `apps/api/tests/unit/account/inactivity.test.ts` covers both
- [X] T051 [US3] Add the four operations to `apps/api/src/routes/v1/account.ts` (makes T045 pass)
- [X] T052 [US3] Add `account create`, `account list` and `account delete` to `apps/api/src/admin/cli.ts` (makes T046 pass)
  - Done as: `account create` validates the address and refuses an organization that already has an account; `account delete` takes an id or an address.
- [X] T053 [US3] Add the usage, address and deletion sections to `apps/web/src/islands/AccountIsland.vue`, with texts in `packages/i18n` (makes T047 pass)
  - Done as: the design system has no `danger` button, so «Borrar la cuenta» uses the default style; the typed address is the safeguard.

**Checkpoint**: escenarios 13–18 del quickstart.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: privacidad, operación, documentación y validación

- [X] T054 [P] Update `docs/privacidad.md`, **before accounts open to the public** (FR-054):
  - a section on accounts: what is stored (address, dates, sessions, challenges for 15 minutes), for how long (until deletion, or 24 months without use with a warning 30 days before), who can see it, and how to delete the account;
  - «Cookies e identificadores»: still no cookies; on the account pages only, the session token in `localStorage`, never on the tool pages;
  - the mail provider row in «Proveedores y qué registran», marked _por elegir_ like the VPS, saying it receives the address and the mail content;
  - the row in «Qué cambiará en las próximas versiones» and the header date
  - Done as: also the cookies section (the session token, only on the account pages), the mail provider row marked _por elegir_, a step in «Antes de quitar la marca de borrador», and that backups keep addresses 30 days at most.
- [X] T055 [P] Update `infrastructure/README.md`: outgoing mail (`SMTP_URL`, `MAIL_FROM`, SPF/DKIM are the provider's, Mailpit only in development), the `account` commands of the CLI, and that the backups now include addresses, kept as long as the backups
  - Done as: a «Correo de las cuentas» section with `SMTP_URL`, `MAIL_FROM`, SPF/DKIM/DMARC, Mailpit and the `account` commands; backups now keep each dump 30 days at most, so a deleted account's address leaves the backups too.
- [X] T056 [P] Add `/es/account/` and `/es/account/sign-in/` to `apps/web/lighthouserc.json`, and check `pnpm size`. If the sum of all pages passes 150 KB, measure per page in `apps/web/.size-limit.json` (the constitution's budget is per page, research R7) instead of raising the limit, and record it
  - Done as: the sum of all pages reached 154,35 KB while no page passed 150 KB, so `apps/web/.size-limit.json` was replaced by `apps/web/.size-limit.mjs`, one entry per built page with the JS it actually loads (as 001/T014 first asked). The heaviest page is Smart Cleaner, 123,55 KB; the account pages, 53,46 KB. `running: false` skips the headless timing. Lighthouse counts `/es/account/` as the sign-in page, where it lands without a session.
- [X] T057 [P] Update `apps/web/src/pages/[lang]/api.astro`: the API page documents `/v1/account` as the web's own API (sessions, not keys), and the `trial` plan column
  - Done as: a «Prueba» column in the limits table, keys can be created from the account, and a paragraph on `/v1/account` using sessions, not keys. The account operations already render from the contract.
- [X] T058 Update `CLAUDE.md`, editing only the affected sentences: the v3 part 4 state, that accounts exist (no cookies, session token in `Authorization`), Mailpit and `SMTP_URL`, and that «Cuentas con sesión» leaves the list of things that do not exist yet
- [X] T059 Run `pnpm lint`, `pnpm typecheck`, `pnpm boundaries`, `pnpm test` (with `DATABASE_URL`, `REDIS_URL`, `SMTP_URL`, `MAILPIT_URL` and `PG_TOOLS`), `pnpm test:e2e`, `pnpm build`, `pnpm size` and `pnpm lhci`, and fix any failure. Confirm `packages/core` and `packages/sdk/src/` have no new code. If Compose changed, run `infrastructure/check-selfhosted.sh`. Record the run in `specs/006-user-accounts/validation/quality-gates.md`
  - Done as: all green, recorded in `validation/quality-gates.md`. `check-selfhosted.sh` ran with `SMTP_URL=smtp://mailpit:1025` on the command line, since the API in the container runs in production mode and needs it. `headers.spec.ts` now allows the footer link to `/es/account`.
- [X] T060 Run the [quickstart.md](./quickstart.md) scenarios 1–18 and its privacy checks against `pnpm dev` with Mailpit. Time scenario 1 to 9 from opening the web to the first correct API call with an own key (SC-001: under 5 minutes). Record the results in `specs/006-user-accounts/validation/quickstart.md`
  - Done as: against the `selfhosted` profile and Mailpit, recorded in `validation/quickstart.md`; scenarios 7 and 8 by the e2e tests. It found a bug, now fixed: a pending sign-in to the old address outlived an address change (FR-050).
  - The SC-001 timing with people is in `validation/usability.md`: protocol rehearsed on 2026-11-22, first test of group B in `specs/002-v2-network-analysis/validation/session-day.md`. Pending participants.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies. T001 goes first: the architecture rows are written before any
  code
- **Foundational (Phase 2)**: depends on Setup and BLOCKS all user stories
- **US1 (Phase 3)**: depends on Foundational
- **US2 (Phase 4)**: depends on US1 (it needs a session)
- **US3 (Phase 5)**: depends on US1; independent of US2 except that both edit `service.ts`,
  `account.ts` and `AccountIsland.vue`
- **Polish (Phase 6)**: depends on the stories it covers. T059–T060 come last

### Within Each User Story

- Tests first and failing → challenge and session → service → routes → web
- The tool contract tests and `anonymous-unchanged.test.ts` stay green at every checkpoint (SC-002)

### Within Foundational

- T007 → T008 (migration); T014 → T017 (stores)
- T009 → T010 → T011 (contract, then SDK)
- T012 → T013 (plans); T015 and T016 (mail), in parallel with the chains above

### Parallel Opportunities

- Setup: T003–T006 in parallel, after T001
- Foundational: the four chains above in parallel
- US1: tests T018–T024 in parallel; then T025, T026, T032 and T033 in parallel
- US2: T035–T037 in parallel
- US3: T041–T047 in parallel
- Polish: T054–T057 in parallel

## Parallel Example: User Story 1

```bash
# Todas las pruebas de la US1 a la vez (fallan hasta implementar):
T018 apps/api/tests/unit/account/challenge.test.ts
T019 apps/api/tests/unit/account/session.test.ts
T020 apps/api/tests/unit/account/service.test.ts
T021 apps/api/tests/contract/account-auth.test.ts
T022 privacy.test.ts y observability.test.ts
T023 apps/web/tests/e2e/account.spec.ts
T024 apps/web/tests/e2e/privacy.spec.ts

# Después, en paralelo:
T025 apps/api/src/account/challenge.ts
T026 apps/api/src/account/session.ts
T032 apps/web/src/lib/account-session.ts y SignInIsland.vue
T033 las páginas de la cuenta y AccountIsland.vue
```

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Fases 1 y 2.
2. Fase 3 (US1).
3. **Parar y validar**: escenarios 1–8 del quickstart. Se crea la cuenta y se entra; las claves de
   autoservicio llegan con la US2.

### Incremental Delivery

1. Base → US1 → validar (cuenta y sesión sin cookies).
2. US2 → validar (claves propias).
3. US3 → validar (consumo, cambio de correo, borrado). Solo entonces se abren las cuentas al
   público, después de T054 (privacidad) y de elegir el proveedor de correo.

### Notes

- Ninguna tarea toca `packages/core` (FR-056).
- Ninguna dirección, código ni token va a un registro, tampoco en desarrollo: los códigos se leen en
  Mailpit o en `MemoryMailer`.
- El despliegue de esta parte va con el resto de la plataforma (001/T111–T114).
