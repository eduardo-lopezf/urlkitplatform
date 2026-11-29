# Validación: escenarios del quickstart (009/T045, T046)

**Fecha**: 2026-11-28. **Contra**: la API del perfil `selfhosted` en el 8787, reconstruida con el código
de la 009 (migración `0005-billing` aplicada al arrancar, contrato 1.7.0), **sin variables de Stripe**.
Los escenarios que necesitan Stripe (⏳) se ejecutaron después, en
[T047](#t047-contra-stripe-en-modo-de-prueba), salvo el 3, que no se ha probado contra Stripe. La cuenta de
ensayo se creó entrando de verdad (código leído en Mailpit) y se borró al terminar.

| # | Escenario ([quickstart.md](../quickstart.md)) | Resultado |
|---|---|---|
| 1 | Sin variables de Stripe | ✅ `GET /v1/account/billing` → `{ available: false, plan: 'trial', organizationActive: true }`; `checkout` y `portal` → `503 billing.unavailable`; `sync` → 200 con el mismo estado. El registro dice `billing.disabled` al arrancar. En la web, la sección dice «Los planes de pago todavía no están disponibles» (`billing.spec.ts`) |
| 2 | Con las variables, la oferta con el precio | ⏳ T047. Con el proveedor en memoria: cubierto por `billing.test.ts` y `billing.spec.ts` |
| 3 | Precio de `plans.json` distinto del de Stripe | Sin probar contra Stripe (T047 no lo incluye). Cubierto por `service.test.ts` (importe, moneda e intervalo distintos → pagos apagados y `billing.price-mismatch`) |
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

## T047: contra Stripe en modo de prueba

**Fecha**: 2026-11-28 (UTC). **Contra**: un entorno de prueba de Stripe de la persona responsable (cuenta de
México, precio de 29,00 EUR sin impuestos incluidos, Stripe Tax con registro de México y Customer Portal
predeterminado), la misma imagen de la API del perfil `selfhosted` recreada con las tres variables, la web
de desarrollo en el 4321 y los avisos con `stripe listen`. Cuentas ficticias `t047-…@example.com`,
códigos leídos en Mailpit y tarjetas de prueba publicadas por Stripe. No se movió dinero.

| # | Resultado |
|---|---|
| 2 | ✅ Plan `trial`, límites y oferta de 29,00 € al mes más impuestos |
| 4 | ✅ Checkout en español: 29,00 € + IVA 16 % (4,64 €) = 33,64 €; pide tarjeta y datos de facturación |
| 5 | ✅ Vuelta con «Pago recibido: tu plan ya está activo», plan `organization` y próximo cobro el 28 dic 2026. Los tres avisos, `200` |
| 6 | ✅ `RateLimit-Limit` de `/v1/parse` con la misma clave: 1200 → 6000 |
| 7 | ✅ Por la API: `checkout` con suscripción activa devuelve `kind: portal`. La web ya solo ofrece «Gestionar la suscripción» |
| 8 | ✅ «No se ha cobrado nada» al volver y la cuenta B sigue en `trial`. La sesión abandonada se reutiliza después. (El navegador tenía la sesión de A: el mensaje se vio con A y el plan de B se leyó por la API) |
| 9 | ✅ Portal en español con la factura pagada, medio de pago, datos de facturación y cancelar. Hay enlace a la factura, pero no se descargó. El portal de prueba no permite editar el identificador fiscal |
| 10 | ✅ Cancelada en el portal: «conservas el plan hasta el 28 dic 2026» y el plan sigue |
| 11 | ✅ Con reloj de prueba, pasado el periodo: `canceled` en Stripe, `trial` en URLkit, historial intacto. La cancelación se programó por la API de Stripe, porque el portal ya se había probado en el 10 |
| 12 | ✅ Con 8 claves activas y un máximo de 5: las 8 siguen, la de prueba responde con el límite `trial` (1200) y crear otra da `409 account.key-limit` |
| 13 | ✅ con otra tarjeta: `4000 0000 0000 0341` **se rechaza ya en Checkout**, así que no sirve para suscribirse. Se pagó con la 4242 y se cambió por `pm_card_chargeCustomerFail` antes de renovar. `past_due`, plan conservado y fecha del reintento por la API; el texto de la web en ese estado no se miró |
| 14 | ⚠️ Agotados los reintentos, Stripe cancela (`payment_failed`) y el plan vuelve a `trial`. La cuenta lo dice, pero con una fecha equivocada y sin nombrar el impago (hallazgo 3) |
| 16 | ✅ Sin `stripe listen`, el plan llega al volver de pagar, por `sync`. ⚠️ Hallazgo 4 |
| 17 | ✅ Con la suscripción activa: la confirmación avisa de la cancelación, la cuenta se borra y Stripe la da por `canceled`. No se cumple tras recontratar (hallazgo 1) |

El reloj de prueba solo se asigna al crear el cliente, y a los clientes los crea la API. Para el 11–14 se
creó antes el cliente con su reloj y se insertó su fila en `subscriptions` (estado `none`); el resto del
recorrido es el real.

SC-002, la mitad que faltaba: de la creación del evento en Stripe al aviso procesado, entre 1 y 2 s en los
pagos de A y C (Stripe da la hora en segundos). No es una medida estadística.

Los registros de la API de la sesión no contienen claves, identificadores de Stripe, direcciones ni tarjetas.

### Hallazgos

1. **Recontratar no funciona, y se cobra.** Grave. Con una suscripción anterior terminada, `handleEvent` y
   `syncOrganization` siguen leyendo la `subscription_id` antigua, porque nunca se sustituye. La cuenta C
   pagó otra vez (`active` y factura pagada en Stripe) y siguió en `trial`, también tras `sync`; el repaso
   horario omite los estados finales. La API le ofreció después **otro pago** (contra FR-013), y al borrar
   la cuenta (`204`) la suscripción nueva **siguió activa** (contra FR-024). También incumple el «volver a
   pagar» de FR-031. Ninguna prueba cubría este caso.
2. **Sesión ya completada.** La clave de idempotencia de Checkout solo cambia cada 10 minutos: pedir otra
   sesión en la misma ventana en que se completó la anterior devuelve la ya pagada. Se vio adelantando el
   reloj; en la realidad exige terminar la suscripción en esos minutos.
3. **Fecha de fin equivocada tras un impago.** Stripe terminó la suscripción el 13 feb 2027 (`ended_at`) y la
   cuenta dice que terminó el 27 feb (`currentPeriodEnd` es el 28 en UTC), el fin del periodo no pagado.
4. **Plan desactualizado al volver de pagar.** Tras `sync`, la tarjeta «Tu cuenta» sigue diciendo `trial`
   mientras la sección «Plan» dice `organization`, si el aviso no ha llegado antes.
5. **Falta URL Reputation** en los «Límites de uso» de la cuenta (`GET /v1/account` no devuelve su grupo).

Al terminar se borraron las cuentas y los relojes de prueba; en Stripe quedan los clientes de prueba de A y
B con su suscripción cancelada.

### Corrección del hallazgo 1 (2026-11-28)

La suscripción conocida solo se sigue mientras mantiene el plan; si no, se lee la más reciente del cliente.
Además, antes de ofrecer otro pago y antes de borrar la cuenta se lee Stripe, y el repaso horario incluye
las terminadas con un Checkout posterior pendiente. Nueve pruebas en rojo antes del cambio y en verde
después (`service.test.ts`, `events.test.ts` y el comportamiento del almacén, también contra PostgreSQL).

Repetido con la imagen reconstruida y la cuenta E. El primer ciclo se creó y canceló por la API de Stripe;
la segunda suscripción se pagó en Checkout:

| Comprobación | Antes | Ahora |
|---|---|---|
| Plan tras recontratar | `trial` | ✅ `organization`, y la clave pasa a 6000 |
| Pedir otro pago (FR-013) | Otro Checkout | ✅ `kind: portal` |
| Borrar la cuenta (FR-024) | La nueva seguía activa | ✅ `204` y las dos `canceled` en Stripe |

La web estaba parada, así que la vuelta a `?billing=done` no se vio en esta repetición; el plan llegó con
el aviso.

### Corrección de los hallazgos 2–5 (2026-11-29 UTC)

Pruebas en rojo antes de cada cambio (la del 4, en e2e, se escribió antes pero no se ejecutó en rojo) y
repetición con la imagen reconstruida (contrato 1.9.0), cuentas F (con reloj) y G (por la web, sin
`stripe listen`):

| Hallazgo | Corrección | Comprobado |
|---|---|---|
| 2 | La clave de idempotencia incluye la suscripción y la sesión anteriores | ✅ G: pagar, cancelar en Stripe y volver a pedir en la misma ventana da una sesión nueva y abierta |
| 3 | `current_period_end` guarda `ended_at` al terminar; la cancelada por impago queda `unpaid` y la API da `endedReason` | ✅ F: `endedAt` igual al `ended_at` de Stripe y `payment-failed`. El texto nuevo, en e2e |
| 4 | Si el plan cambia al cargar, la web vuelve a leer la cuenta | ✅ G: al volver de pagar, la tarjeta dice `organization` |
| 5 | `reputation` entre los límites que muestra la cuenta | ✅ 30 por hora y 150 al día, en la API y en la web |

**Hallazgo 6.** Borrar una cuenta no cierra su sesión de Checkout abierta: la de G seguía `open` en
Stripe después del `204`. Si alguien la pagara, habría una suscripción sin cuenta (contra FR-024). No se
probó a pagarla; se cerró a mano.

**Corregido** (2026-11-29 UTC, pruebas en rojo antes): antes de borrar se cierra la sesión que siga abierta y
después se lee la suscripción, para no perder un pago hecho entre medias. Si Stripe no responde, la cuenta
no se borra. Repetido con la imagen reconstruida y la cuenta H: `open` antes del borrado, `204`, y `expired`
después.

Al terminar se borraron las cuentas y los relojes, y no queda ninguna suscripción activa.
