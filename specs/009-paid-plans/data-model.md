# Data Model: planes de pago (009)

## `subscriptions` (migración `0005-billing`)

Una fila por organización que alguna vez empezó un pago en Stripe Checkout. La escribe solo
`billing/service.ts`, a partir del estado que lee en Stripe (research R3).

| Columna | Tipo | Reglas |
|---|---|---|
| `organization_id` | `uuid` | Clave primaria; FK a `organizations.id`, `ON DELETE CASCADE` |
| `customer_id` | `text` | Not null, único. El cliente en Stripe (`cus_…`) |
| `subscription_id` | `text` | Nullable (antes de completar Checkout), único. La suscripción en Stripe (`sub_…`) |
| `status` | `text` | Not null. Uno de: `none`, `incomplete`, `active`, `trialing`, `past_due`, `canceled`, `unpaid`, `incomplete_expired`. `unpaid` es también la que Stripe cancela por impago (`payment_failed`) |
| `plan_id` | `text` | Not null. El plan contratado (`organization`) |
| `current_period_end` | `timestamptz` | Nullable. Fin del periodo pagado; si la suscripción ha terminado, cuándo terminó (`ended_at` de Stripe) |
| `cancel_at_period_end` | `boolean` | Not null, `false` por defecto |
| `next_retry_at` | `timestamptz` | Nullable. Próximo reintento de un cobro fallido |
| `checkout_session_id` | `text` | Nullable. La sesión de Checkout abierta, para reutilizarla (SC-006) |
| `checkout_expires_at` | `timestamptz` | Nullable |
| `synced_at` | `timestamptz` | Not null. Última lectura del estado en Stripe |

Índice: `(status)` para el repaso horario. **Ninguna** columna de tarjeta, NIF, dirección, importe o
factura (FR-060); una prueba de integración lista las columnas y lo comprueba (SC-003).

**Borrado**: en cascada con la organización; y al borrar la cuenta (006), después de cancelar la
suscripción (research R9). No va a ningún sitio más: las copias de seguridad la incluyen como al resto
de la cuenta (30 días como mucho).

## Plan de la organización

`organizations.plan_id` sigue siendo la única fuente de los límites (003). `syncSubscription` lo
cambia así (research R3):

| `status` | `organizations.plan_id` |
|---|---|
| `active`, `trialing`, `past_due` | `organization` (el `plan_id` de la suscripción) |
| `canceled`, `unpaid`, `incomplete_expired` | `trial` |
| `none`, `incomplete` | sin cambio |

Solo se cambia si es distinto del actual, y solo para organizaciones con fila en `subscriptions`: las
que el operador gestiona a mano no se tocan. El cambio se registra como `billing.plan-changed` con el
plan de antes y el de después (identificadores de plan, sin datos de Stripe).

## Plan contratable (`apps/api/src/quota/plans.json`)

| Clave | `organization` | Otros planes | Notas |
|---|---|---|---|
| `selfService.monthlyPrice` | entero, céntimos (provisional) | — | Lo muestra la cuenta; comprobado contra el precio de Stripe (research R6) |
| `selfService.currency` | `"eur"` | — | ISO 4217 en minúsculas, como Stripe |
| grupo `billing` | 20/hora | 20/hora (también `trial` y anónimo, como valor por defecto) | Crear sesiones de Checkout o del Portal |

`plans.schema.json` valida la sección; `selfServiceFor(plan)` la devuelve; `limitsOf` la excluye.

## Estado de facturación (lo que devuelve la API)

```text
BillingState {
  available: boolean                 // false sin configuración de Stripe o con el precio desajustado
  plan: string                       // el plan vigente de la organización
  offer?: { plan, monthlyPrice, currency }   // si puede contratarlo y no lo tiene
  subscription?: {
    status: 'active' | 'past_due' | 'canceling' | 'incomplete'
    currentPeriodEnd?: fecha
    nextRetryAt?: fecha
  }
  endedAt?: fecha                    // si tuvo una suscripción que terminó: vuelve a prueba sin perder nada
  endedReason?: 'payment-failed'     // si terminó por impago; sin él, se canceló (contrato 1.9.0)
  organizationActive: boolean
}
```

`canceling` es `active` con `cancel_at_period_end`. Los estados terminados no se muestran como
suscripción: la cuenta vuelve a ofrecer el plan.

## Configuración

| Variable | Para qué |
|---|---|
| `STRIPE_SECRET_KEY` | Llamadas a la API de Stripe (`sk_test_…` en desarrollo, `sk_live_…` en producción) |
| `STRIPE_WEBHOOK_SECRET` | Verificar `Stripe-Signature` (`whsec_…`) |
| `STRIPE_PRICE_ORGANIZATION` | El precio mensual del plan en Stripe (`price_…`) |

Sin las tres, o sin `DATABASE_URL`, los pagos están desactivados en cualquier entorno (research R7).
