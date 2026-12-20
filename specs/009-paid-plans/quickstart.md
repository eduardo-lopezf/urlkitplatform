# Quickstart: validar los planes de pago (009)

Guía para comprobar de principio a fin que la feature funciona, con Stripe en **modo de prueba**. Los
detalles de cada operación están en [contracts/api-billing.md](./contracts/api-billing.md) y
[contracts/stripe.md](./contracts/stripe.md).

## Requisitos

- La pila de desarrollo de la 008: PostgreSQL, Valkey y Mailpit con `docker compose up -d` (en esta
  máquina, `POSTGRES_PORT=5433`), y la API con `SMTP_URL` hacia Mailpit.
- **Una cuenta de Stripe en modo de prueba** (la crea la persona responsable; nadie más), con un
  producto y un precio mensual con los impuestos incluidos que coincidan con `selfService` de `plans.json`, Stripe Tax y el
  Customer Portal configurados como dice `contracts/stripe.md`.
- En `.env`: `STRIPE_SECRET_KEY` (`sk_test_…`), `STRIPE_PRICE_ORGANIZATION` y, tras el paso de abajo,
  `STRIPE_WEBHOOK_SECRET`.
- La CLI de Stripe en la máquina de desarrollo. `stripe listen --print-secret` imprime el `whsec_…`, y
  este comando reenvía los avisos (la CLI exige indicar los eventos):

  ```bash
  stripe listen --events checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,invoice.paid,invoice.payment_failed --forward-to localhost:8787/v1/billing/webhook
  ```

- `pnpm dev` (web en el 4321, API en el 8787).

Sin cuenta de Stripe, las pruebas automáticas cubren todo con el proveedor en memoria; esta guía es la
comprobación contra el Stripe real.

## Escenarios

| # | Qué hacer | Qué debe pasar |
|---|---|---|
| 1 | Sin variables de Stripe, abrir `/es/account` | La sección «Plan» dice que los planes de pago aún no están disponibles; el resto de la cuenta igual |
| 2 | Con las variables, abrir `/es/account` con una cuenta nueva | Plan de prueba, sus límites, y el plan de pago con el precio de `plans.json` |
| 3 | Cambiar el precio de `plans.json` sin cambiar el de Stripe y reiniciar | Pagos desactivados; `billing.price-mismatch` en el registro |
| 4 | «Pasar al plan de pago» | Se abre Stripe Checkout en español con el precio; pide tarjeta y datos de facturación |
| 5 | Pagar con `4242 4242 4242 4242` | Vuelta a `/es/account?billing=done`; plan `organization` y fecha del próximo cobro; en menos de un minuto |
| 6 | Llamar a una herramienta con la clave de antes | `RateLimit-Limit` del plan `organization` |
| 7 | Volver a pulsar «Pasar al plan de pago» | Abre la gestión de Stripe, no otro pago |
| 8 | Abandonar Checkout con otra cuenta | Vuelta con `?billing=cancelled`; sigue en prueba, sin cargo |
| 9 | «Gestionar la suscripción» | Customer Portal: facturas descargables, cambiar tarjeta, cancelar |
| 10 | Cancelar en el Portal | La cuenta dice «se cancela el …» y conserva el plan |
| 11 | Avanzar el reloj de prueba de Stripe (test clock) hasta el fin del periodo | La organización vuelve a `trial`; claves e historial intactos |
| 12 | Con más claves que las del plan de prueba, volver a prueba | Las claves siguen funcionando; crear una nueva se rechaza con su explicación |
| 13 | Suscribirse con `4242…`, cambiar la tarjeta de la suscripción por `pm_card_chargeCustomerFail` (la `…0341` se rechaza ya en Checkout) y avanzar a la renovación | Cobro fallido: la cuenta lo dice con el reintento; el plan sigue |
| 14 | Agotar los reintentos (test clock) | Vuelve a `trial` y la cuenta lo explica |
| 15 | Enviar un aviso sin firma o con otra firma | `400 billing.signature-invalid`; ningún plan cambia |
| 16 | Parar `stripe listen`, pagar y volver | El plan llega igual al volver (sync) |
| 17 | Borrar la cuenta con una suscripción activa | La confirmación avisa; la suscripción queda cancelada en Stripe |
| 18 | `org list` y `org set-plan` en la CLI | Columna `billing`; `set-plan` sobre quien paga pide `--force` |
| 19 | Revisar la base de datos y los registros | Ninguna tarjeta, NIF, dirección ni importe; ningún identificador de Stripe en los registros |

## Puertas de calidad

`pnpm lint`, `pnpm typecheck`, `pnpm boundaries`, `pnpm test` (con `DATABASE_URL`, `REDIS_URL`,
`SMTP_URL` y `MAILPIT_URL`; y `STRIPE_TEST_SECRET_KEY` para la prueba opcional contra Stripe),
`PW_CHANNEL=chrome pnpm test:e2e`, `pnpm build`, `pnpm size`, `pnpm lhci` e
`infrastructure/check-selfhosted.sh`.
