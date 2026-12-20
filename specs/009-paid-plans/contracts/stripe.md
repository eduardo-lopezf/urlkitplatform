# Contract: frontera con Stripe

Lo que URLkit pide a Stripe y lo que acepta de él (Principio IX). Lo implementa
`apps/api/src/billing/stripe.ts`, detrás de la interfaz `BillingProvider`. Decisiones en
[research.md](../research.md), R1–R4.

## Llamadas

Todas a `https://api.stripe.com/v1`, con `Authorization: Bearer <STRIPE_SECRET_KEY>`,
`Stripe-Version: <constante del código>`, cuerpo `application/x-www-form-urlencoded`, tiempo máximo de
10 s y sin reintentos propios (quien llama decide). Las que crean llevan `Idempotency-Key`.

| Operación | Llamada | Qué se envía | Qué se usa de la respuesta |
|---|---|---|---|
| Crear cliente | `POST /customers` | `email` de la cuenta, `metadata[organization_id]` | `id` |
| Sesión de pago | `POST /checkout/sessions` | `mode=subscription`, `customer`, `line_items[0][price]=STRIPE_PRICE_ORGANIZATION`, `line_items[0][quantity]=1`, `success_url`, `cancel_url`, `locale`, `automatic_tax[enabled]=true`, `adaptive_pricing[enabled]=false` (enmienda del 2026-12-19, research R6), `customer_update[address]=auto`, `customer_update[name]=auto`, `tax_id_collection[enabled]=true`, `client_reference_id=<organización>`, `subscription_data[metadata][organization_id]`, `consent_collection[terms_of_service]=required` y `custom_text[terms_of_service_acceptance][message]` con la URL de `/<idioma>/terms` (enmienda del 2026-12-17, research R13) | `id`, `url`, `expires_at` |
| Sesión abierta | `GET /checkout/sessions/{id}` | — | `status`, `url`: se reutiliza mientras está `open` (SC-006) |
| Cerrar sesión de pago | `POST /checkout/sessions/{id}/expire` | — | — (antes de borrar una cuenta, si sigue `open`) |
| Sesión de gestión | `POST /billing_portal/sessions` | `customer`, `return_url`, `locale` | `url` |
| Leer suscripción | `GET /subscriptions/{id}` | — | `status`, `cancel_at_period_end`, `current_period_end` (del elemento), `metadata.organization_id`, `latest_invoice.next_payment_attempt` (expandido), `ended_at`, `cancellation_details.reason` |
| Suscripciones de un cliente | `GET /subscriptions?customer=…&status=all&limit=1` | — | La más reciente, cuando la conocida no mantiene el plan o aún no conocemos su `id` |
| Cancelar | `DELETE /subscriptions/{id}` (al momento) o `POST /subscriptions/{id}` con `cancel_at_period_end=true` | — | `status` |
| Leer precio | `GET /prices/{STRIPE_PRICE_ORGANIZATION}` | — | `unit_amount`, `currency`, `recurring.interval` (research R6) |

Nada más sale hacia Stripe: ni URLs, ni historiales, ni lotes, ni consumo (FR-061).

## Avisos aceptados

En `POST /v1/billing/webhook`, con `Stripe-Signature` válida (research R4). Para cualquiera de estos
tipos, el servicio localiza la organización (por `metadata.organization_id`, o por el cliente en
`subscriptions`) y llama a `syncSubscription`, que **lee la suscripción en Stripe** y aplica su estado:

- `checkout.session.completed`
- `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`
- `invoice.paid`, `invoice.payment_failed`

Cualquier otro tipo: `200` sin efecto. Un aviso de una organización desconocida: `200` sin efecto y
`billing.event-ignored` en el registro.

## Configuración en el panel de Stripe (no en el código)

Se documenta en `infrastructure/README.md`:

- un producto con un precio mensual recurrente **con los impuestos incluidos** (`tax_behavior:
  inclusive`), cuyo importe y moneda coinciden con
  `selfService` de `plans.json`;
- Stripe Tax activado con el registro fiscal de quien vende;
- el Customer Portal con: facturas, medio de pago, datos de facturación y cancelación **al final del
  periodo**; sin cambio de plan (solo hay uno);
- reintentos inteligentes de cobro y, al agotarse, **cancelar la suscripción**;
- el endpoint de avisos con los seis tipos de arriba;
- la URL de las condiciones del servicio en los datos públicos de la cuenta (_Public details_):
  `https://urlpocketknife.com/es/terms`. Sin ella, Stripe rechaza `consent_collection` y no se crea
  ninguna sesión de pago (research R13).

## Modos de fallo

| Fallo | Efecto |
|---|---|
| Stripe no responde al crear sesiones | `503 billing.unavailable`; la persona reintenta |
| Stripe no responde al procesar un aviso | `503`; Stripe reintenta el aviso |
| Stripe no responde en el repaso horario | Se registra y se reintenta en el siguiente |
| Stripe no responde al borrar una cuenta con suscripción o con un pago empezado | La cuenta no se borra; `503` (research R9) |
| Precio de Stripe distinto de `plans.json` | Pagos desactivados y `billing.price-mismatch` en el registro |
| Clave de Stripe no válida | Pagos desactivados y `billing.unavailable` en el registro, sin la clave |
