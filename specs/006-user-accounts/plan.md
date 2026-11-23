# Implementation Plan: Versión 3 de URLkit, cuarta parte — cuentas y autoservicio

**Branch**: `006-user-accounts` | **Date**: 2026-11-19 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/006-user-accounts/spec.md`

## Summary

Una persona crea su cuenta en la web con su dirección de correo y entra con un código o un enlace de
un solo uso, sin contraseña. Su organización se crea con la cuenta, con el plan nuevo `trial`, y
desde la cuenta crea y revoca sus claves, ve su consumo y lo que le queda, cambia de dirección o
borra la cuenta. Las herramientas no cambian.

La sesión es un **token opaco** que la página de la cuenta guarda en `localStorage` y envía en
`Authorization` a `/v1/account`, así que la web sigue **sin ninguna cookie** ([research R1](./research.md)).
El correo sale por **SMTP** con `nodemailer`; en desarrollo lo recoge **Mailpit** (R3). Cuentas,
sesiones y retos viven en tres tablas nuevas del PostgreSQL de `apps/api` (R4). Las operaciones son
parte de `/v1`, con la etiqueta `account` y una credencial propia: una sesión no vale en las
herramientas y una clave no vale en la cuenta (R5). CORS solo admite `Authorization` desde la web en
`/v1/account` (R6). Las páginas son de Astro, con una isla Vue que solo cargan ellas (R7). El núcleo
no cambia.

## Technical Context

**Language/Version**: TypeScript en modo estricto; Node.js ≥ 24 (probado en 26.5.0). Sin Python

**Primary Dependencies**: las de la 005. Nueva, en `apps/api`: `nodemailer` (y `@types/nodemailer`
en desarrollo), el cliente SMTP (R3). Nueva en Compose, solo para desarrollo y CI: Mailpit (imagen
`axllent/mailpit`). La web no gana dependencias

**Storage**: PostgreSQL 17 (el de la 003) con tres tablas nuevas: `accounts`, `account_sessions` y
`sign_in_challenges` ([data-model.md](./data-model.md)). Valkey, para los límites de acceso. En el
navegador, solo en las páginas de la cuenta, el token de sesión en `localStorage`

**Testing**: Vitest. `AccountStore` y `Mailer` en memoria para rutas y servicio; integración contra
PostgreSQL real; contrato de `/v1/account`; privacidad (sin direcciones, códigos ni tokens en
registros); e2e con Playwright contra Mailpit, con axe (R12)

**Target Platform**: la misma. La API envía correo por SMTP a través de la red `egress`, detrás de
`egress-guard`; la web sigue siendo estática en Cloudflare Pages

**Project Type**: aplicación web (monorepo existente). La feature vive en `apps/api`,
`packages/contracts`, `packages/i18n` y `apps/web`

**Performance Goals**:

- SC-001: de abrir la web a la primera petición correcta con una clave propia en menos de 5 minutos.
- SC-008: las páginas de la cuenta, en el presupuesto de la web (carga < 1 s en 4G, JS inicial
  < 150 KB comprimido).
- Las operaciones de la cuenta responden en menos de 200 ms (p95) sin contar el envío del correo,
  que va después de responder.

**Constraints**:

- Ninguna cookie en ninguna página; ningún identificador ni lectura de `localStorage` de la cuenta en
  las páginas de las herramientas (FR-052).
- Ninguna dirección, código ni token en registros, trazas ni errores (FR-053).
- No revelar si una dirección tiene cuenta (FR-004).
- Revocar una clave o borrar la cuenta, efectivo en menos de un minuto (003, R3).
- El núcleo no conoce cuentas ni sesiones (FR-056).

**Scale/Scope**:

- 3 tablas, unas 12 operaciones en `/v1/account`, 1 plan nuevo, 2 páginas, 1 isla, 1 dependencia y
  1 servicio de desarrollo.
- De decenas a pocos miles de cuentas al principio; cada una, como mucho, con unas pocas sesiones y
  un reto vivo a la vez.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. Herramientas modulares | Ninguna herramienta cambia; la cuenta no es una herramienta ni entra en su registro | ✅ |
| II. Corrección según estándares | `Authorization: Bearer` (RFC 6750) con dos esquemas declarados; direcciones normalizadas sin reglas por proveedor (R4); errores con códigos estables | ✅ |
| III. Minimalismo funcional | Una página de cuenta con una tarea por bloque (claves, consumo, correo, borrar). Las páginas de herramientas solo ganan un enlace, sin pedir la cuenta (FR-061). Sistema de diseño, WCAG 2.2 AA, 320 px, es/en | ✅ |
| IV. API-first y SaaS | Todo lo que hace la página está en `/v1/account`, documentado en el contrato (R5). Las claves de autoservicio son las de la 003, sin versión nueva. El plan `trial` y `maxActiveKeys` son datos de la capa de planes (R8). Los procesos siguen sin estado | ✅ |
| V. Privacidad y seguridad | Ninguna cookie (R1). Solo se guarda la dirección, fechas, sesiones y retos (FR-050); la dirección anterior a un cambio no se conserva. Borrado a petición y por inactividad (FR-040, FR-042). Nada de esto en registros (R11). Límites de acceso por visitante y por dirección (R9). El proveedor de correo entra en `docs/privacidad.md` antes de abrir las cuentas (FR-054) | ✅ |
| VI. Calidad con pruebas | Pruebas primero en `account/`; integración con PostgreSQL real; contrato; e2e con Mailpit y axe (R12) | ✅ |
| VII. Simplicidad | Una dependencia pequeña (`nodemailer`) y un servicio solo de desarrollo (Mailpit), los dos justificados en R3. Sin proveedor de identidad, sin servicio nuevo, sin cookies ni equipos | ✅ |
| VIII. Adaptadores delgados | Las rutas de cuenta validan, identifican la sesión, aplican límites, invocan `account/service.ts` y responden. Cuentas y sesiones son plataforma, como las claves (`apps/api/src/account/`); el núcleo no cambia | ✅ |
| IX. Fronteras explícitas | Un solo dueño del esquema, `apps/api`. Migración `0003-accounts` con `down`. Modos de fallo declarados: 503 `mail.unavailable` si el correo no sale (spec, Edge Cases). Tipos del SDK regenerados | ✅ |
| X. Datos declarativos versionados | Plan `trial` y `maxActiveKeys` en `plans.json` con su esquema. Códigos nuevos de contrato; textos nuevos de la web en `packages/i18n`, con la prueba de paridad | ✅ |
| Restricciones (rendimiento, i18n) | Las páginas nuevas con el presupuesto de siempre (R7); textos es/en; correos en el idioma en que se pidieron | ✅ |

**Adiciones a `docs/arquitectura.md`** (no desviaciones): la tabla de la versión 3 no dice cómo se
envía el correo ni dónde vive la sesión. La primera tarea añade dos filas: envío de correo por SMTP
con `nodemailer` y la sesión como token en `Authorization`, guardado en el navegador solo en las
páginas de la cuenta. Nada de lo que el documento ya decide cambia.

**Resultado de la puerta (antes de la fase 0)**: PASA.

**Revisión tras la fase 1**: PASA.

- Las tablas solo guardan lo de FR-050. `accounts.email` es la única columna con un dato personal, y
  se borra con la fila; los retos guardan la dirección como mucho 15 minutos.
- El contrato solo añade cosas: un esquema de seguridad, unas 12 operaciones con la etiqueta
  `account`, códigos nuevos y un plan. Ninguna respuesta existente cambia.
- La CLI gana órdenes para cuentas sin abrir superficie pública.

## Project Structure

### Documentation (this feature)

```text
specs/006-user-accounts/
├── plan.md              # Este archivo
├── research.md          # Fase 0: decisiones técnicas (R1–R12)
├── data-model.md        # Fase 1: tablas, estados, planes y límites
├── quickstart.md        # Fase 1: guía de validación
├── contracts/
│   └── api-account.md   # Operaciones de /v1/account, errores, correos y órdenes de la CLI
├── checklists/
│   └── requirements.md
└── tasks.md             # Fase 2 (/speckit-tasks; no lo crea este comando)
```

### Source Code (repository root)

Solo los directorios nuevos (`+`) o modificados (`~`); el resto es el árbol de las features
anteriores.

```text
apps/api/
├── src/
│   ├── account/                         + cuentas (plataforma, no núcleo)
│   │   ├── store.ts                     + interfaz AccountStore y versión en memoria
│   │   ├── challenge.ts                 + códigos y tokens de un solo uso, resúmenes, caducidad (R2)
│   │   ├── session.ts                   + tokens uks_, verificación, caducidad por inactividad (R1)
│   │   ├── service.ts                   + entrar, verificar, claves, consumo, cambio de correo, borrado
│   │   ├── inactivity.ts                + aviso a los 23 meses y borrado a los 24 (R10)
│   │   └── mail/                        + Mailer (SMTP y en memoria) y plantillas es/en (R3)
│   ├── db/
│   │   ├── migrations/0003-accounts.ts  + accounts, account_sessions, sign_in_challenges
│   │   ├── account-store.ts             + AccountStore sobre PostgreSQL
│   │   ├── migrate.ts                   ~ registra 0003-accounts
│   │   └── schema.ts                    ~ tablas nuevas
│   ├── routes/v1/account.ts             + las operaciones de /v1/account
│   ├── routes/v1/shared.ts              ~ identifyAccount(): sesión válida, 401 o 503
│   ├── auth/verify.ts                   ~ un token uks_ en las herramientas es auth.invalid
│   ├── quota/
│   │   ├── plans.json                   ~ plan trial y maxActiveKeys (R8)
│   │   ├── plans.schema.json            ~ valida lo nuevo
│   │   ├── plans.ts                     ~ maxActiveKeysFor()
│   │   ├── limiter.ts                   ~ peek(): lo que queda sin gastar (FR-031)
│   │   └── types.ts                     ~ grupos account y account-sign-in
│   ├── privacy/logger.ts                ~ redacta direcciones y tokens uks_ (R11)
│   ├── admin/cli.ts                     ~ account create, list, link y delete (FR-012)
│   ├── app.ts                           ~ AccountStore y Mailer en AppDeps; CORS de /v1/account (R6)
│   └── server.ts                        ~ SMTP_URL, borrado de retos vencidos e inactividad diaria
├── tests/                               + unitarias, integración, contrato y privacidad de cuentas
└── package.json                         ~ nodemailer, @types/nodemailer

apps/web/
├── src/pages/[lang]/account/            + index.astro (la cuenta) y sign-in.astro (entrar)
├── src/islands/AccountIsland.vue        + claves, consumo, correo y borrado
├── src/islands/SignInIsland.vue         + pedir acceso, código y confirmación del enlace
├── src/lib/account-session.ts           + token en localStorage; nunca importado por las herramientas
├── src/layouts/Base.astro               ~ enlace «Cuenta» en la cabecera
└── tests/e2e/account.spec.ts            + con Mailpit; ~ privacy.spec.ts (Authorization solo en /account)

packages/
├── contracts/src/v1/account.ts          + esquemas de /v1/account
├── contracts/src/errors.ts              ~ códigos nuevos (contracts/api-account.md)
├── contracts/src/openapi.ts             ~ esquema accountSession y operaciones account
├── contracts/openapi.json               ~ regenerado
├── sdk/src/generated/openapi.ts         ~ regenerado, sin métodos nuevos
└── i18n/src/{es,en}.json                ~ textos de las páginas de la cuenta y de los correos

docker-compose.yml                       ~ mailpit (desarrollo y CI); SMTP_URL en api
.env.example                             ~ SMTP_URL y MAIL_FROM
.github/workflows/ci.yml                 ~ servicio Mailpit en los trabajos de pruebas y e2e
infrastructure/README.md                 ~ correo saliente, órdenes de cuenta
docs/arquitectura.md                     ~ filas de correo y sesión en la tabla de la v3
docs/privacidad.md                       ~ cuentas, almacenamiento del navegador, proveedor de correo
CLAUDE.md                                ~ estado de la v3; las cuentas existen
```

**Structure Decision**: la API sigue siendo el único dueño del esquema; cuentas y sesiones viven en
`apps/api/src/account/`, al lado de `auth/` y `batch/`. La web añade páginas e islas como las de las
herramientas. `apps/web/src/lib/account-session.ts` solo lo importan las islas de la cuenta, y una
prueba lo comprueba (FR-052). `packages/core` no cambia y `pnpm boundaries` sigue comprobándolo.

## Delivery Order

Incrementos utilizables, en el orden de la spec (Principio VII):

1. **Base**:
   - filas nuevas en `docs/arquitectura.md`;
   - Mailpit en Compose y en CI; `SMTP_URL`;
   - migración `0003-accounts`, `AccountStore`, `Mailer`;
   - plan `trial` y `maxActiveKeys`; contrato y códigos; SDK regenerado.
2. **P1, crear la cuenta y entrar**:
   - retos con código y enlace, sesiones, límites de acceso;
   - `/v1/account/sign-in`, `verify`, `sign-out`, `sign-out-all` y `GET /v1/account`;
   - páginas de entrada y de la cuenta; enlace en la cabecera.
3. **P2, claves propias**: crear, listar y revocar claves con su máximo; las sesiones no valen en
   las herramientas.
4. **P3, consumo y borrado**: consumo y límites restantes; cambio de correo; borrado a petición y por
   inactividad; órdenes de la CLI.
5. **Cierre**: `docs/privacidad.md`, `infrastructure/README.md`, quickstart, puertas de calidad y
   `CLAUDE.md`.

## Complexity Tracking

Sin infracciones de la constitución que justificar. Las piezas nuevas, `nodemailer` y Mailpit, las
exige la spec (verificar el correo y entrar con él) y se justifican en research R3. El servicio de
correo de producción es un proveedor externo por elegir, que entra en `docs/privacidad.md` antes de
abrir las cuentas.
