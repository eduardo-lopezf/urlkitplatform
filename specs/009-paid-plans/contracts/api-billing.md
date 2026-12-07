# Contract: facturación

Operaciones nuevas de la API pública, declaradas en `packages/contracts/src/v1/billing.ts` con Zod
(Principio IX). Ningún endpoint existente cambia. Decisiones en [research.md](../research.md).

## Comunes de `/v1/account/billing`

- **Credencial, CORS, sin sesión y cuerpos de error**: como en
  [la 006](../../006-user-accounts/contracts/api-account.md#comunes). Una clave `uk_` es
  `401 auth.invalid` (FR-066).
- **Límites**: grupo `account`; `checkout` y `portal`, además, el grupo `billing`.
- **Pagos desactivados**: `GET` responde con `available: false`; las demás, `503 billing.unavailable`.

## `GET /v1/account/billing`

| Estado | Cuerpo |
|---|---|
| 200 | `BillingState` (data-model.md), con `endedAt` si una suscripción terminó y `endedReason` si fue por impago. No llama a Stripe salvo para la comprobación del precio, cada 10 minutos como mucho (research R6) |

## `POST /v1/account/billing/checkout`

Cuerpo: `{ lang: 'es' | 'en' }` (la página de Stripe y las URL de vuelta usan ese idioma).

| Estado | Cuándo | Cuerpo |
|---|---|---|
| 200 | Sin suscripción activa | `{ kind: 'checkout', url }`. La misma sesión si ya había una abierta y no ha caducado |
| 200 | Con una suscripción activa, cancelándose o con cobro fallido | `{ kind: 'portal', url }` (FR-013) |
| 403 | Organización desactivada | `billing.organization-inactive` |
| 429 | Grupo `billing` | `quota.exceeded` |
| 503 | Pagos desactivados o Stripe no responde | `billing.unavailable` |

URL de vuelta: `<WEB_ORIGIN>/<lang>/account?billing=done`; de cancelación:
`<WEB_ORIGIN>/<lang>/account?billing=cancelled`.

## `POST /v1/account/billing/portal`

Cuerpo: `{ lang }`.

| Estado | Cuándo | Cuerpo |
|---|---|---|
| 200 | La organización tiene cliente en Stripe | `{ url }` del Customer Portal, con vuelta a `/<lang>/account` |
| 404 | Nunca empezó un pago | `billing.no-subscription` |
| 429, 503 | Como en `checkout` | |

## `POST /v1/account/billing/sync`

Sin cuerpo. Lee el estado en Stripe para la organización y aplica el plan (research R3, R5).

| Estado | Cuerpo |
|---|---|
| 200 | `BillingState` actualizado (también si no hay nada que sincronizar) |
| 503 | `billing.unavailable` |

## `POST /v1/billing/webhook`

Etiqueta `billing`, sin esquema de seguridad: la credencial es la cabecera `Stripe-Signature`
(research R4). Solo para Stripe.

| Estado | Cuándo | Cuerpo |
|---|---|---|
| 200 | Aviso verificado, procesado o de un tipo que se ignora | `{ received: true }` |
| 400 | Sin firma, firma no válida o caducada | `billing.signature-invalid` |
| 413 | Cuerpo de más de 256 KB | `request.too-large` |
| 429 | Más de 600 por hora desde una IP (grupo `billing-webhook`) | `quota.exceeded`; el proveedor reintenta |
| 503 | No se pudo leer el estado en Stripe o guardar | `billing.unavailable` (Stripe reintenta) |

## Borrado de la cuenta (006, cambia su comportamiento, no su contrato)

`DELETE /v1/account` con una suscripción activa la cancela al momento antes de borrar. Si Stripe no
responde: `503 billing.unavailable` y la cuenta no se borra (research R9).

## Códigos nuevos (`packages/contracts/src/errors.ts`)

| Código | Estado | Significado |
|---|---|---|
| `billing.unavailable` | 503 | Los pagos no están disponibles o el proveedor no responde; reintenta más tarde |
| `billing.organization-inactive` | 403 | La organización está desactivada y no puede contratar |
| `billing.signature-invalid` | 400 | El aviso no viene firmado por el proveedor de pagos |
| `billing.no-subscription` | 404 | La organización nunca ha empezado un pago |

Cada código tiene su texto en `packages/i18n` (es y en) o su correspondencia en la web, como los de la
007.

## Web (`apps/web`)

En `/[lang]/account`, una sección «Plan»:

- el plan vigente y sus límites (ya mostrados por la 006);
- con `offer`: el plan de pago, su precio al mes («impuestos según tu país, al pagar») y
  «Pasar al plan de pago», que pide `checkout` y navega a la `url`;
- con `subscription`: su estado (activa hasta / próximo cobro, se cancela el …, cobro fallido y
  próximo reintento) y «Gestionar la suscripción», que pide `portal`;
- con `?billing=done`: llama a `sync` y muestra el plan nuevo; con `?billing=cancelled`, que no se ha
  cobrado nada;
- con `available: false`: «Los planes de pago todavía no están disponibles».

La confirmación de borrar la cuenta añade, si hay suscripción, que se cancelará al momento. Las
páginas de las herramientas no cambian (FR-071).

## CLI del operador

- `org list` gana la columna `billing`: `—`, `active`, `past_due`, `canceling` o `canceled`.
- `org set-plan` sobre una organización con suscripción activa advierte y exige `--force`.
- `org deactivate` sobre una organización con suscripción activa programa su cancelación al final del
  periodo y lo dice. Si el proveedor no responde, o los pagos están desactivados, no la desactiva:
  sale con código 2, como `account delete`, para que nadie quede cobrado y desactivado.
