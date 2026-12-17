# Implementation Plan: Versión 3 de URLkit, séptima parte — planes de pago

**Branch**: `009-paid-plans` | **Date**: 2026-11-27 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/009-paid-plans/spec.md`

## Summary

Desde la página de su cuenta, una persona pasa su organización al plan `organization` pagando en
Stripe Checkout, y gestiona facturas, tarjeta y cancelación en el Customer Portal de Stripe: URLkit no
ve nunca datos de pago ([research R1](./research.md)). La API habla con Stripe con un cliente HTTP
mínimo, sin SDK (R2). El plan de la organización sigue siempre al **estado actual** de su suscripción
en Stripe, que se lee al llegar un aviso firmado, al volver la persona tras pagar y en un repaso cada
hora (R3–R5), así que avisos repetidos, desordenados o perdidos no pueden dejarlo mal.

Se guarda una fila por organización en una tabla nueva, `subscriptions`, sin datos de pago (R8). El
precio es dato de `plans.json`, comprobado contra el precio de Stripe (R6). Sin configuración de
Stripe, los pagos están desactivados, también en producción (R7). Borrar la cuenta cancela antes la
suscripción (R9). Ni el núcleo ni las herramientas cambian.

## Technical Context

**Language/Version**: TypeScript en modo estricto; Node.js ≥ 24 (probado en 26.5.0). Sin Python

**Primary Dependencies**: las de la 008, **sin ninguna nueva**. Stripe se usa por su API REST con
`fetch` y `node:crypto` (R2)

**Storage**: PostgreSQL 17 con una tabla nueva, `subscriptions`, y la migración `0005-billing`
([data-model.md](./data-model.md)). Valkey para el grupo `billing` del limitador. Nada en el navegador

**Testing**: Vitest. `BillingProvider` en memoria; vectores de firma; secuencias de avisos; integración
con PostgreSQL real; una prueba contra el modo de prueba de Stripe solo con `STRIPE_TEST_SECRET_KEY`;
e2e con `/v1/account/billing` simulado (R12)

**Target Platform**: la misma. La web estática solo enlaza a las páginas de Stripe; la API, en la imagen
de siempre, gana salida HTTPS a `api.stripe.com` (las reglas de salida ya permiten direcciones
públicas)

**Project Type**: aplicación web (monorepo existente). La feature vive en `apps/api`,
`packages/contracts`, `packages/i18n` y `apps/web`

**Performance Goals**:

- SC-002: plan aplicado en menos de un minuto desde la confirmación del pago, y al volver a la cuenta.
- La página de la cuenta no llama a Stripe para mostrarse: lee `subscriptions` (R8).
- La página de la cuenta, dentro del presupuesto por página (150 KB comprimido).

**Constraints**:

- Ningún dato de pago, fiscal ni de facturas en el almacenamiento de URLkit (FR-060, SC-003).
- Al proveedor solo van el correo y el identificador de la organización (FR-061).
- Un aviso sin firma válida no cambia nada (FR-040). Una organización, una suscripción (FR-013).
- Nada de Stripe en registros salvo el resultado de procesar cada aviso (FR-063).
- El núcleo no conoce los pagos (FR-062). Ninguna página de herramienta muestra el plan de pago (FR-071).

**Scale/Scope**:

- 1 tabla, 5 operaciones, 4 códigos, 1 sección de plan (`selfService`), 1 grupo del limitador, 3 variables
  de entorno.
- Un módulo `billing/` (cliente de Stripe, servicio, almacén), una sección nueva en la isla de la cuenta.
- Pocas organizaciones de pago al principio: el repaso horario lee todas las no terminadas.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. Herramientas modulares | Ninguna herramienta cambia; pagar solo cambia el plan de la organización | ✅ |
| II. Corrección según estándares | Firma de avisos con HMAC-SHA256 y comparación en tiempo constante, como documenta Stripe (R4). Versión de la API de Stripe fijada (R2). Códigos estables | ✅ |
| III. Minimalismo funcional | Una sección «Plan» en la cuenta: el plan, el precio y un botón; el resto lo resuelven las páginas de Stripe. Sin anuncios en las herramientas (FR-071). es/en, WCAG 2.2 AA, 320 px | ✅ |
| IV. API-first y SaaS | Es lo que el principio anticipa: planes y medición ya existen, y esta parte activa el primero de pago. Todo lo de la cuenta está en `/v1/account/billing` (R11). La lógica de pagos vive en `billing/`, fuera del núcleo. Procesos sin estado: la verdad está en Stripe y en `subscriptions` | ✅ |
| V. Privacidad y seguridad | Pago y gestión alojados en Stripe; ningún script de terceros en la web (R1). Lo que se guarda y se comparte, mínimo y documentado (R8, FR-061). Avisos solo con firma válida. Nada en registros. `docs/privacidad.md` gana su fila antes de abrir | ✅ |
| VI. Calidad con pruebas | Pruebas primero en `billing/`; secuencias de avisos y firmas como datos; integración con PostgreSQL; e2e con axe (R12). La prueba contra Stripe real es opcional por falta de cuenta en CI, y queda dicho | ✅ |
| VII. Simplicidad | Sin SDK ni dependencias (R2), sin cola propia (los reintentos de Stripe, R4), sin tabla de avisos (R3). Una tabla y un módulo | ✅ |
| VIII. Adaptadores delgados | Las rutas validan, identifican, limitan, invocan `billing/service.ts` y responden. La traducción de estados de Stripe a planes es del servicio, con sus pruebas | ✅ |
| IX. Fronteras explícitas | Un solo dueño del esquema, migración `0005-billing` con `down`. Contrato público ampliado ([contracts/api-billing.md](./contracts/api-billing.md)) y frontera con Stripe documentada ([contracts/stripe.md](./contracts/stripe.md)): llamadas, avisos y modos de fallo | ✅ |
| X. Datos declarativos versionados | Precio en `plans.json` con su esquema y comprobado contra Stripe (R6). Códigos nuevos con textos es/en | ✅ |
| Restricciones (rendimiento, i18n) | La cuenta no espera a Stripe para mostrarse (R8). Textos en los catálogos | ✅ |

**`docs/arquitectura.md`**: ya fija Stripe para «Planes y API de pago». Esta parte lo usa sin SDK; la
tarea de cierre lo precisa en esa fila. No se añade tecnología.

**Cambios en la 003 y la 006** (precisión, no desviación):

- 003: el plan de una organización puede cambiarlo, además del operador, su suscripción. La CLI
  advierte antes de pisar el plan de una organización que paga.
- 006, FR-011 («El cliente MUST NOT poder cambiar de plan en esta parte»): deja de aplicar con esta
  parte. FR-040/FR-042: borrar la cuenta cancela antes su suscripción. La primera tarea lo anota en la
  006.

**Resultado de la puerta (antes de la fase 0)**: PASA.

**Revisión tras la fase 1**: PASA.

- `subscriptions` no guarda datos de pago, fiscales ni importes; una prueba recorre sus columnas.
- El contrato solo añade cinco operaciones y cuatro códigos; `GET /v1/account` no cambia.
- El endpoint de avisos es público por necesidad y su única credencial es la firma, comprobada antes de
  leer el cuerpo como JSON.

## Project Structure

### Documentation (this feature)

```text
specs/009-paid-plans/
├── plan.md              # Este archivo
├── research.md          # Fase 0: decisiones técnicas (R1–R12)
├── data-model.md        # Fase 1: subscriptions, plan contratable, estados
├── quickstart.md        # Fase 1: guía de validación con Stripe en modo de prueba
├── contracts/
│   ├── api-billing.md   # Operaciones de /v1/account/billing y /v1/billing/webhook
│   └── stripe.md        # Lo que URLkit pide a Stripe y los avisos que acepta
├── checklists/
│   └── requirements.md
└── tasks.md             # Fase 2 (/speckit-tasks; no lo crea este comando)
```

### Source Code (repository root)

Solo los ficheros nuevos (`+`) o modificados (`~`).

```text
apps/api/
├── src/
│   ├── billing/                         + pagos (plataforma, no núcleo)
│   │   ├── provider.ts                  + interfaz BillingProvider y versión en memoria
│   │   ├── stripe.ts                    + BillingProvider sobre la API REST de Stripe (R2)
│   │   ├── signature.ts                 + verificación de Stripe-Signature (R4)
│   │   ├── store.ts                     + interfaz SubscriptionStore y versión en memoria
│   │   └── service.ts                   + estado, checkout, portal, sync, avisos, cancelación (R3, R5, R9)
│   ├── db/
│   │   ├── migrations/0005-billing.ts   + subscriptions
│   │   ├── subscription-store.ts        + SubscriptionStore sobre PostgreSQL
│   │   ├── migrate.ts                   ~ registra 0005-billing
│   │   └── schema.ts                    ~ tabla nueva
│   ├── routes/v1/billing.ts             + las cinco operaciones
│   ├── account/service.ts               ~ remove() cancela antes la suscripción (R9)
│   ├── admin/cli.ts                     ~ org list con la suscripción; avisos en set-plan y deactivate
│   ├── quota/{plans.json,plans.schema.json,plans.ts,types.ts} ~ selfService; grupo billing
│   ├── privacy/logger.ts                ~ campos permitidos de los avisos (tipo y resultado)
│   ├── server.ts                        ~ proveedor desde el entorno; repaso horario (R5)
│   └── app.ts                           ~ BillingService en AppDeps; registra las rutas
└── tests/                               + unitarias, firmas, secuencias, contrato, integración, Stripe opcional

apps/web/
├── src/islands/AccountIsland.vue        ~ sección «Plan»: precio, pasar al plan de pago, gestionar, estado
└── tests/e2e/billing.spec.ts            + la sección con /v1/account/billing simulado; axe; herramientas sin anuncios

packages/
├── contracts/src/v1/billing.ts          + esquemas de las cinco operaciones
├── contracts/src/errors.ts              ~ códigos billing.*
├── contracts/src/openapi.ts             ~ operaciones nuevas; versión del contrato
├── contracts/openapi.json               ~ regenerado
├── sdk/src/generated/openapi.ts         ~ regenerado, sin métodos nuevos
└── i18n/src/{es,en}.json                ~ textos de la sección y de los códigos

specs/003-api-keys/spec.md, specs/006-user-accounts/spec.md ~ precisiones de la 009
docs/privacidad.md                       ~ pagos: qué se comparte con Stripe, qué se guarda, su fila
docs/arquitectura.md                     ~ Stripe sin SDK
infrastructure/README.md                 ~ variables de Stripe, endpoint de avisos, reintentos configurados en Stripe
.env.example                             ~ STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_ORGANIZATION
CLAUDE.md                                ~ estado de la v3
```

**Structure Decision**: los pagos viven en `apps/api/src/billing/`, junto a `account/` y `history/`,
detrás de la interfaz `BillingProvider`, que tiene una versión de Stripe y otra en memoria. La API sigue
siendo el único dueño del esquema. En la web, solo la isla de la cuenta cambia; las páginas de las
herramientas no. `packages/core` no cambia.

## Delivery Order

Incrementos utilizables, en el orden de la spec (Principio VII):

1. **Base**:
   - precisar la 003 y la 006;
   - migración `0005-billing`, `SubscriptionStore`, `selfService` y grupo `billing`;
   - contrato, códigos y SDK regenerado;
   - `BillingProvider` (memoria y Stripe) y la verificación de firmas.
2. **P1, pasar al plan de pago**:
   - servicio: estado, checkout, sync, avisos y la tabla de estados de R3;
   - `GET /v1/account/billing`, `checkout`, `sync` y `POST /v1/billing/webhook`;
   - sección «Plan» en la cuenta; comprobación del precio (R6);
   - repaso horario.
3. **P2, gestionar**: `portal`; estado de cancelación en la cuenta; borrar la cuenta con suscripción;
   bajar de plan sin perder nada; la CLI.
4. **P3, cobros fallidos**: `past_due` y su aviso en la cuenta; vuelta al plan de prueba al perderse.
5. **Cierre**:
   - `docs/privacidad.md`, `docs/arquitectura.md`, `infrastructure/README.md`, `CLAUDE.md`;
   - protocolo de SC-007 (grupo B, modo de prueba);
   - quickstart con Stripe en modo de prueba (necesita la cuenta de prueba de la persona) y puertas.

## Enmienda del 2026-12-17: condiciones del servicio

FR-015, FR-072, FR-073 y SC-009, con research R13. Sin migración, sin cambios en el contrato `/v1` y
sin tocar `packages/core`:

- `apps/api/src/billing/stripe.ts`: la sesión de pago exige aceptar las condiciones y enlaza a la
  página en su idioma.
- `apps/web/src/lib/terms.ts`: la fecha de entrada en vigor, `null` hasta que se apruebe el texto.
- `apps/web/src/pages/[lang]/terms.astro`: la página, en los tres idiomas, que solo existe con fecha.
- `apps/web/src/layouts/Base.astro` y `apps/web/src/islands/AccountIsland.vue`: los dos enlaces, con
  sus textos en `packages/i18n` (`es`, `en` y `de`).
- El texto lo redacta Claude como borrador en `validation/terms-draft.md`, con los datos de quien
  vende que dé la persona, y solo pasa a la página cuando la persona y una revisión jurídica lo
  aprueban.

## Complexity Tracking

Sin infracciones de la constitución que justificar. El único endpoint público sin clave ni sesión que
cambia estado es el de avisos, y su credencial es la firma de Stripe (R4).
