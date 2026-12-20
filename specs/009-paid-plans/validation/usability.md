# Contratar el plan de pago y encontrar una factura (009, SC-007)

**Estado**: protocolo preparado. Su material se comprobó contra Stripe en modo de prueba en T047
(2026-11-28); el protocolo completo, sin ensayar (ver «Ensayo previo»). Pendiente de ejecutar con personas.

**Criterio** (spec, SC-007): al menos 9 de cada 10 participantes con perfil de desarrollo encuentran
el precio, pasan al plan de pago en modo de prueba y localizan después una factura, sin ayuda. Con el
grupo B de [`session-day.md`](../../002-v2-network-analysis/validation/session-day.md) (de 1 a 3
personas), el criterio se lee como «todas».

Las pruebas automáticas comprueban la sección «Plan», el paso a Stripe y la vuelta
(`apps/web/tests/e2e/billing.spec.ts`), y todo el comportamiento de la API con un proveedor en memoria.
Lo que se mide aquí es lo que no miden: que alguien que integra la API, sin explicaciones, entienda qué
compra, se fíe de pagar en otra página y vuelva a encontrar su factura.

## Protocolo

- **Participantes**: las personas del grupo B, al final de su sesión, después de la prueba de lotes.
  Ya tienen cuenta (la de la prueba de cuentas) y una clave.
- **Material**: la página de su cuenta abierta (`/es/account` o `/en/account`), y una tarjeta de prueba
  de Stripe escrita en un papel: `4242 4242 4242 4242`, cualquier fecha futura y cualquier CVC.
- **Lo único que se dice de palabra**: «Tu proceso necesita más límite. Pasa tu organización al plan
  de pago con esta tarjeta de prueba. Después, busca la factura de ese pago.» En inglés: «Your job needs
  higher limits. Move your organization to the paid plan with this test card. Then find the invoice for
  that payment.» No se dice dónde está ni que el pago se hace en Stripe.
- **Medida**: tres tiempos desde que la persona ve su cuenta: hasta que dice el precio en voz alta,
  hasta que vuelve a la cuenta con el plan de pago activo, y hasta que tiene abierta la factura en la
  página de gestión de Stripe.
- **Registro**: los tres tiempos, si dudó al salir a la página de Stripe (y qué dijo), si entendió que
  el precio ya incluye los impuestos, si buscó la factura en la cuenta de URLkit antes que en «Gestionar la
  suscripción», y comentarios literales.
- **Éxito**: las tres cosas, sin ayuda. Si alguien no lo consigue, se anota la causa y se corrige la
  sección antes de abrir los pagos.

## Preparación

La API de la sesión con Stripe en modo de prueba: en `.env`, `STRIPE_SECRET_KEY` (`sk_test_…`),
`STRIPE_PRICE_ORGANIZATION` (un precio de prueba con el importe de `selfService` en `plans.json`) y el
`STRIPE_WEBHOOK_SECRET` que imprime:

```bash
stripe listen --events checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,invoice.paid,invoice.payment_failed --forward-to localhost:8787/v1/billing/webhook
```

En el panel de Stripe (modo de prueba), el Customer Portal configurado como dice
[`contracts/stripe.md`](../contracts/stripe.md), con las facturas visibles.

**Después de cada participante**, cancela su suscripción de prueba (o borra su cuenta, que la cancela)
y comprueba en `org list` que su organización vuelve a `trial`:

```bash
docker compose exec -T api node apps/api/src/admin/cli.ts account delete b1@ejemplo.test
```

## Ensayo previo sin participantes

El protocolo no se ha ensayado de principio a fin. T047 ([`quickstart.md`](./quickstart.md)) comprobó
su material contra Stripe en modo de prueba, en español:

| Material | Escenario | Resultado |
|---|---|---|
| La sección muestra el precio | 2 | ✅ 29,00 € al mes más impuestos |
| Checkout se abre en el idioma de la página | 4 | ✅ En español; en inglés no se miró |
| Con la tarjeta de prueba, la vuelta muestra «Pago recibido» | 5 | ✅ |
| El Portal muestra la factura | 9 | ✅ Con su enlace; no se descargó |
| Al borrar la cuenta, la suscripción queda cancelada | 17 | ✅ También tras recontratar, ya corregido |

Falta, antes de la sesión: el recorrido en inglés y abrir la factura.

## Resultados

| Participante | Idioma | Precio (s) | Plan activo (s) | Factura (s) | Dudas al salir a Stripe | Comentarios | Éxito |
|---|---|---|---|---|---|---|---|
| — | — | — | — | — | — | — | Pendiente |
