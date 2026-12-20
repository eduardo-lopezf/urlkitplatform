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

## Precio en USD con impuestos incluidos (2026-12-19)

**Contra**: el mismo entorno de prueba, con el precio nuevo (29,00 USD al mes, impuestos incluidos), la API y
la web en local y los avisos con `stripe listen`. Cuenta ficticia, en una base de datos aparte.

**El formulario de Checkout no se rellenó**: en un navegador automatizado no llega a cargar, y la extensión de
Chrome no estaba conectada. La suscripción se creó por la API de Stripe para el cliente que había creado la
aplicación, con una tarjeta de prueba. Los pasos 4 y 5 se repitieron después a mano («Pago desde el formulario»).

| Comprobación | Resultado |
|---|---|
| Oferta en la cuenta | ✅ «29,00 US$ al mes, impuestos incluidos» |
| Resumen de Checkout | ⚠️ Lleva el nombre nuevo y el IVA incluido, pero en pesos: 606,65 MXN, con 83,68 de IVA (hallazgo 7) |
| Factura | ✅ Pagada: total 29,00 USD = 25,00 + 4,00 de IVA (16 %) |
| Plan tras el aviso | ✅ `trial` → `organization`; límite `local` de 6000 |
| Pedir otro pago con la suscripción activa | ✅ `kind: portal` |
| Cancelar al final del periodo (por la API de Stripe) | ✅ «conservas el plan hasta el 19 ene 2027» y el plan sigue |
| Borrar la cuenta | ✅ `204` y suscripción `canceled` en Stripe |

**Hallazgo 7.** La web ofrece 29 USD y Checkout presenta la moneda local del cliente, por **Adaptive
Pricing** de Stripe. Su cambio incluye una comisión del 2–4 % que paga el cliente, así que el total puede
superar los 29 USD anunciados.

**Corregido** (2026-12-19, por decisión de la persona, prueba en rojo antes): la sesión de Checkout se crea con
`adaptive_pricing[enabled]=false`, igual en cualquier cuenta de Stripe, sin depender del panel.

### Pago desde el formulario (2026-12-19, ya con la corrección del hallazgo 7)

La persona responsable pagó en su navegador, con otra cuenta ficticia y la tarjeta de prueba 4242:

| Comprobación | Resultado |
|---|---|
| Checkout | ✅ 29,00 USD, sin conversión; condiciones del servicio aceptadas y registradas por Stripe |
| Factura | ✅ 25,00 + 4,00 de IVA incluido, con dirección en México |
| Vuelta a la web | ✅ «Pago recibido: tu plan ya está activo», plan `organization` y próximo cobro el 19 ene 2027. Nombre visible, URL Pocket Knife |
| Avisos | ✅ Los tres, `200` |
| Cancelar | ✅ Por la API de Stripe, no con el botón del portal: la web dice «conservas el plan hasta el 19 ene 2027» |
| Portal | ✅ En español, «Cancelación programada» |
| Borrar la cuenta | ✅ `204` y suscripción `canceled`; ninguna activa |

La web dice 19 de enero y el portal, 20: es el mismo instante (03:07 UTC). La cuenta de Stripe usa la zona
horaria UTC, que es la causa probable; no se ha probado a cambiarla.

### Ajustes del panel, medidos con relojes de prueba (2026-12-19)

Estos ajustes no se leen ni se cambian por la API, así que se midió su efecto en el entorno de prueba:

| Ajuste | Resultado |
|---|---|
| Antelación del aviso de renovación | ✅ `invoice.upcoming` no había salido a los 15 días de la renovación y sí a los 7 |
| Final de los reintentos | ✅ La suscripción queda `canceled` (`payment_failed`) entre 7 y 14 días después del primer impago |
| Correo de aviso al cliente | ✅ Estaba apagado; se activó en el panel el 2026-12-20 («Enviar correos electrónicos sobre las próximas renovaciones»), con el evento a 7 días. No se ha recibido ninguno: un entorno de prueba solo los envía a miembros del equipo |
| Correos de pago con tarjeta fallido y de tarjeta a punto de caducar | ✅ Activados el mismo día, para que el cliente pueda corregir la tarjeta antes de la cancelación |

La cuenta real tiene sus propios ajustes y hay que repetirlos allí.

## Cuenta real, preparada sin abrir los pagos (2026-12-20)

Por decisión de la persona, la cuenta real queda configurada, pero sus claves **no** se ponen en el
servidor: mientras falten `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` y `STRIPE_PRICE_ORGANIZATION`,
nadie puede pagar. El domicilio y el CFDI esperan al contador y al abogado (`validation/seller.md`).
Se hizo desde el panel, porque el conector de Stripe solo llega al entorno de prueba.

| Ajuste | Cómo quedó |
|---|---|
| Nombre público | «URL Pocket Knife» |
| Descriptor del extracto bancario | `URLPOCKETKNIFE`, sin descriptor corto |
| Domicilio de soporte | Lo escribió la persona el 2026-12-20 y Stripe lo aceptó sin tareas pendientes. Es público: el cliente lo ve en recibos y en la página de pago (LFPC, art. 76 Bis, III; `validation/seller.md`, fila 2) |
| Teléfono | Lo puso la persona, con el domicilio; Stripe lo exige. «Mostrar el número de teléfono en los recibos y facturas» está **apagado**, pero Stripe lo da en el extracto bancario del cliente |
| Política de privacidad | `https://urlpocketknife.com/es/about/`, donde está el texto de privacidad (`/es/privacy` no existe) |
| Condiciones del servicio | Sin URL: `/terms` no está publicada (T047f–T047h) |
| Producto y precio | «URL Pocket Knife Organization», categoría SaaS de uso comercial (`txcd_10103001`); precio de 29 USD al mes con los impuestos **incluidos** (`price_1UorX6LAsROOhkQIXzE2sTar`) |
| Impuestos | «Incluir impuestos en los precios»: Sí. Sin registro fiscal: su tipo lo decide el contador, y sin él Stripe Tax no calcula el IVA |
| Correos a clientes | Próximas renovaciones (7 días), pago con tarjeta fallido y tarjeta a punto de caducar |
| Reintentos | Al agotarse, cancelar la suscripción (venía así) |
| Customer Portal | Datos del cliente (nombre, correo, dirección de facturación, teléfono e identificador fiscal), medio de pago, facturas y cancelación al final del periodo; sin cambio de plan ni pausa |
| Avisos | `https://api.urlpocketknife.com/v1/billing/webhook`, con los seis tipos de `infrastructure/README.md`, carga completa («snapshot») y la versión de API predeterminada: la API solo lee `data.object.customer`. Su secreto no se ha copiado ni mostrado |
| Zona horaria | Ciudad de México (venía así) |

Para abrir los pagos faltan el registro fiscal, las condiciones del servicio y lo pendiente de
`validation/seller.md`; después, las tres variables en el `.env` del servidor.
