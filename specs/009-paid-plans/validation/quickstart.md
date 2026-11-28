# Validación: escenarios del quickstart (009/T045, T046)

**Fecha**: 2026-11-28. **Contra**: la API del perfil `selfhosted` en el 8787, reconstruida con el código
de la 009 (migración `0005-billing` aplicada al arrancar, contrato 1.7.0), **sin variables de Stripe**.
Los escenarios que necesitan Stripe esperan la cuenta de prueba de la persona (T047). La cuenta de
ensayo se creó entrando de verdad (código leído en Mailpit) y se borró al terminar.

| # | Escenario ([quickstart.md](../quickstart.md)) | Resultado |
|---|---|---|
| 1 | Sin variables de Stripe | ✅ `GET /v1/account/billing` → `{ available: false, plan: 'trial', organizationActive: true }`; `checkout` y `portal` → `503 billing.unavailable`; `sync` → 200 con el mismo estado. El registro dice `billing.disabled` al arrancar. En la web, la sección dice «Los planes de pago todavía no están disponibles» (`billing.spec.ts`) |
| 2 | Con las variables, la oferta con el precio | ⏳ T047. Con el proveedor en memoria: cubierto por `billing.test.ts` y `billing.spec.ts` |
| 3 | Precio de `plans.json` distinto del de Stripe | ⏳ T047. Cubierto por `service.test.ts` (importe, moneda e intervalo distintos → pagos apagados y `billing.price-mismatch`) |
| 4–14 | Checkout, tarjetas de prueba, Portal, cancelación, cobro fallido, relojes de prueba | ⏳ T047. Su comportamiento está cubierto por las pruebas con el proveedor en memoria (US1–US3) y por `billing-downgrade.test.ts` (12) contra PostgreSQL |
| 15 | Aviso sin firma o con otra | ✅ sin firma y con una firma falsa → `400 billing.signature-invalid`; un cuerpo de 300 KB → `413` |
| 16 | El plan llega sin aviso, al volver | ⏳ T047. Cubierto por `billing.test.ts` («brings the plan with sync when the webhook never arrives») |
| 17 | Borrar la cuenta con suscripción | ⏳ T047. Cubierto por `billing.test.ts` y `admin-cli.test.ts` (también cuando Stripe no responde) |
| 18 | `org list` y `org set-plan` | ✅ `org list` muestra `pago: —` en cada organización; `set-plan` sin suscripción cambia el plan sin pedir `--force`. Con suscripción, cubierto por `admin-cli.test.ts` |
| 19 | Base de datos y registros | ✅ `subscriptions` tiene exactamente las once columnas de data-model.md, ninguna de pago; los registros solo tienen `billing.disabled`, `billing.checkout`, `billing.portal` y `billing.signature-invalid`, sin la dirección, la sesión ni el cuerpo de los avisos. Con una clave, `401 auth.invalid` |

## Tiempos (SC-002, mitad local)

Con el proveedor HTTP de verdad (`createStripeProvider`) contra un servidor local que hace de Stripe,
200 avisos firmados que alternan una suscripción entre `active` y `canceled`:

| Medida | Valor |
|---|---|
| Del aviso al plan cambiado, p50 | 2,4 ms |
| p99 | 4,8 ms |
| Máximo | 48 ms |

El plan correcto en los 200. A esto se suma, para las claves, su caché de menos de un minuto (003,
FR-022), que es el minuto que permite FR-012. La mitad que falta (la latencia de Stripe hasta que manda
el aviso) se mide en T047.

## Lo que encontró

- **La imagen no se reconstruyó a la primera**: Docker no llegaba bien al registro de npm (ECONNRESET y
  tiempos agotados al instalar dependencias). El segundo intento funcionó; la API arrancó con la imagen
  vieja entre medias, sin la migración, hasta que se volvió a levantar.
