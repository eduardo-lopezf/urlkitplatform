# Research: planes de pago (009)

Decisiones técnicas de la séptima parte de la v3, cada una con su razón y las alternativas
descartadas. La spec fija qué; esto fija cómo.

## R1. Proveedor: Stripe, con su pago y su gestión alojados

**Decisión**: Stripe, como ya prevé `docs/arquitectura.md` (§2, «Pagos»). La persona paga en
**Stripe Checkout** (página de Stripe, modo `subscription`) y gestiona facturas, medio de pago y
cancelación en el **Customer Portal** de Stripe. URLkit solo crea sesiones de esas dos páginas y lee
el estado de la suscripción. Los impuestos los calcula Stripe Tax y las facturas las emite Stripe.

**Razón**: la tarjeta, el NIF y la dirección no pasan nunca por URLkit (FR-011), la web no carga
ningún script de terceros (Principio V: sus páginas solo navegan a las de Stripe cuando la persona lo
pide) y facturas e impuestos quedan fuera del producto (Clarifications).

**Alternativas descartadas**:

- *Stripe Elements o Payment Element en la web*: pondría un script de Stripe en nuestras páginas y
  datos de pago en nuestro origen.
- *Otro proveedor (Paddle, Lemon Squeezy como comerciante de registro)*: simplifican impuestos, pero
  la arquitectura ya eligió Stripe y Stripe Tax cubre lo que pidió la persona. Cambiarlo es una
  decisión de `docs/arquitectura.md`, no de este plan.

## R2. Sin SDK: un cliente HTTP mínimo con la versión de la API fijada

**Decisión**: `apps/api/src/billing/stripe.ts` llama a la API REST de Stripe con `fetch` (cuerpo
`application/x-www-form-urlencoded`, `Authorization: Bearer <clave secreta>`, cabecera
`Stripe-Version` fijada en una constante, `2025-03-31.basil`, y `Idempotency-Key` en las creaciones).
Solo usa estas operaciones: crear cliente, crear, leer y cerrar una sesión de Checkout (para reutilizar la
abierta, o cerrarla al borrar la cuenta), crear sesión del Portal, leer y cancelar una suscripción, y leer un precio para la
comprobación de R6. La firma de los avisos (R4) se verifica con
`node:crypto`.

**Razón**: Principio VII. El SDK `stripe` es grande y lo que usamos son seis llamadas; escribirlas da
un adaptador de unas 150 líneas con su interfaz, `BillingProvider`, que las pruebas sustituyen por una
versión en memoria. La versión fijada hace que un cambio de la API de Stripe no nos cambie el
comportamiento sin querer.

**Alternativa descartada**: *el SDK oficial*. Añade una dependencia de tiempo de ejecución para algo
pequeño; si más adelante hace falta mucho más de Stripe, se reabre aquí.

## R3. El plan sigue al estado de la suscripción, no a los avisos

**Decisión**: un aviso de Stripe nunca se aplica por su contenido. Cuando llega un aviso verificado de
los tipos que nos importan (`checkout.session.completed`, `customer.subscription.created`,
`.updated`, `.deleted`, `invoice.payment_failed`, `invoice.paid`), el servicio **lee la suscripción
actual en Stripe** y aplica ese estado. La misma función, `syncSubscription`, la usan el aviso, la
vuelta de la persona a su cuenta tras pagar y el repaso periódico (R5).

La «actual» es la conocida mientras mantiene el plan; si ha terminado o no llegó a empezar, la más
reciente del cliente, porque recontratar crea otra (T047, hallazgo 1).

| Estado de Stripe | Plan de la organización | Lo que dice la cuenta |
|---|---|---|
| `active`, `trialing` | `organization` | Activa, próximo cobro; o «cancelada, conserva el plan hasta …» si `cancel_at_period_end` |
| `past_due` | `organization` (FR-030) | Cobro fallido, próximo reintento |
| `incomplete` | sin cambio (prueba) | Pago pendiente |
| `canceled`, `unpaid`, `incomplete_expired` | `trial` (FR-022, FR-031) | Sin suscripción; puede volver a pagar |

**Razón**: así los avisos repetidos o fuera de orden no pueden dejar un estado viejo (FR-041, SC-004):
siempre gana lo que Stripe tiene ahora. No hace falta guardar qué avisos se procesaron.

**Alternativas descartadas**: *aplicar cada aviso y guardar sus identificadores*: hay que razonar el
orden (Stripe no lo garantiza) y guardar una tabla más. *Solo consultar periódicamente*: el plan
tardaría en llegar, contra FR-012.

## R4. El endpoint de avisos

**Decisión**: `POST /v1/billing/webhook`, público (Stripe tiene que llegar), declarado en el contrato
con la etiqueta `billing` y sin esquema de seguridad propio: la autenticación es la firma
`Stripe-Signature`, comprobada con el secreto del endpoint (HMAC-SHA256 de `t.cuerpo`, comparación en
tiempo constante, tolerancia de 5 minutos) **sobre el cuerpo tal como llega**, antes de interpretarlo.

- Firma ausente o no válida: `400 billing.signature-invalid`, sin efecto (FR-040).
- Tipo que no nos importa: `200` sin efecto.
- Stripe no responde al leer la suscripción: `503`, para que Stripe reintente (lo hace durante días).
- Límite de cuerpo: 256 KB. Limitado por IP como el resto (Principio V), con un grupo propio y
  holgado, `billing-webhook`: 600 por hora.

**Razón**: el aviso es solo un «algo cambió»; la verdad la da R3. Responder 503 cuando no podemos
leer convierte los reintentos de Stripe en nuestra cola, sin una propia.

## R5. Volver tras pagar y repaso periódico

**Decisión**:

- La URL de vuelta de Checkout es `/<lang>/account?billing=done`. La isla de la cuenta llama a
  `POST /v1/account/billing/sync`, que hace `syncSubscription` para su organización. Así, aunque el
  aviso no haya llegado, quien paga ve su plan al volver (SC-002, FR-042).
- Cada hora, el proceso de la API repasa las suscripciones que no están en un estado final y las
  sincroniza (como el barrido de inactividad de la 006, con `setInterval`). También las terminadas con un
  Checkout posterior que haya podido pagarse.

**Razón**: cubre los avisos perdidos sin depender de ellos.

## R6. Precio: dato del plan, comprobado contra Stripe

**Decisión**: `plans.json` gana, en el plan contratable, la sección `selfService`:
`{ "monthlyPrice": <céntimos>, "currency": "usd" }`. El identificador del precio en Stripe va en el
entorno (`STRIPE_PRICE_ORGANIZATION`), porque es distinto en modo de prueba y en producción. Al
activar los pagos, el servicio lee ese precio en Stripe y, si su importe, su moneda o su intervalo
(mensual) no coinciden con `plans.json`, o si el precio no incluye los impuestos (`tax_behavior` distinto
de `inclusive`), deja los pagos desactivados y lo registra
(`billing.price-mismatch`).

**Razón**: la página muestra el precio de `plans.json` (Principio X) y Stripe cobra el suyo; la
comprobación impide que digan cosas distintas. El valor fue **provisional** (29,00 €)
hasta el 2026-12-19, cuando la persona fijó 29 USD con los impuestos incluidos; la comprobación obliga a cambiar los dos a la vez.

**Enmienda del 2026-12-19: sin conversión a la moneda local.** Adaptive Pricing, de Stripe, presenta el
pago en la moneda del cliente con una comisión del 2–4 % a su cargo, así que Checkout mostraba un importe
distinto del anunciado (606,65 MXN por 29 USD). La sesión se crea con `adaptive_pricing[enabled]=false`. Se
fija en el código y no en el panel para que la cuenta de prueba y la real se comporten igual. Coste
aceptado: el cliente paga en dólares, con el cambio de su banco, y no hay métodos de pago que exijan la
moneda local.

## R7. Configuración y modos

**Decisión**: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` y `STRIPE_PRICE_ORGANIZATION`. Sin las tres
(o sin `DATABASE_URL`), los pagos están **desactivados, también en producción** (spec, Assumptions):
`GET /v1/account/billing` responde con `available: false` y las operaciones de pago con
`503 billing.unavailable`. Desarrollo y producción solo difieren en el `.env`. En desarrollo se usa el
modo de prueba de Stripe y, para los avisos, `stripe listen --events … --forward-to localhost:8787/v1/billing/webhook`
(herramienta de quien desarrolla, no dependencia del producto).

## R8. Lo que se guarda

**Decisión**: una tabla nueva, `subscriptions`, con una fila por organización que alguna vez pasó por
Checkout: el cliente y la suscripción en Stripe, el estado, el plan, el fin del periodo, si cancela al
final y la próxima fecha de reintento. Se borra en cascada con la organización y **con la cuenta**
(006): borrar la cuenta borra la fila después de cancelar la suscripción (R9). Ninguna columna de
medios de pago, datos fiscales, importes ni facturas (FR-060, SC-003).

**Razón**: es lo mínimo para mostrar el estado sin llamar a Stripe en cada visita, y para el repaso de
R5.

## R9. Borrar la cuenta y desactivar la organización

**Decisión**:

- `account.remove()` (la usan el borrado a petición, la CLI y el barrido de inactividad) cancela antes
  la suscripción **al momento** en Stripe, leyéndola antes allí, porque el aviso de un pago reciente puede
  no haber llegado, y después de cerrar la sesión de pago que siguiera abierta (T047, hallazgo 6). Si Stripe no responde, la cuenta no se borra y el borrado
  responde `503 billing.unavailable` (FR-024): nunca queda alguien cobrado sin cuenta. El barrido de
  inactividad lo reintenta al día siguiente. La confirmación del borrado en la web avisa de la
  cancelación.
- `org deactivate` en la CLI programa la cancelación al final del periodo y lo dice; `org set-plan`
  sobre una organización con suscripción advierte y pide `--force` (FR-051).

**Razón**: el borrado de la 006 ya desactiva la organización; aquí se añade la condición de no dejar
cobros vivos.

## R10. Volver al plan de prueba por encima de sus límites

**Decisión**: nada nuevo que construir. La 006 ya rechaza crear claves con el máximo alcanzado sin
tocar las existentes, y la 007 rechaza guardar con el historial lleno sin borrar nada. Se añaden
pruebas que fijan ese comportamiento al bajar de plan (FR-023, SC-005), y la cuenta explica por qué no
puede crear más.

## R11. Contrato

**Decisión**: operaciones nuevas, que solo añaden (Principio IX):

- `GET /v1/account/billing` — plan, plan contratable con precio, estado de la suscripción, `available`.
- `POST /v1/account/billing/checkout` — `{ url }` de Checkout; con una suscripción ya activa, la del
  Portal (FR-013), con `kind: 'portal'`.
- `POST /v1/account/billing/portal` — `{ url }` del Portal.
- `POST /v1/account/billing/sync` — sincroniza y devuelve lo mismo que el `GET`.
- `POST /v1/billing/webhook` — para Stripe (R4).

Las de la cuenta, con la sesión y el grupo `account`; crear sesiones de Checkout o del Portal, además,
con un grupo propio (`billing`, 20 por hora). Códigos nuevos: `billing.unavailable`,
`billing.organization-inactive`, `billing.signature-invalid`, `billing.no-subscription`. El SDK no
gana métodos; sus tipos se regeneran.

## R12. Pruebas

**Decisión**:

- `BillingProvider` en memoria para el servicio y las rutas: estados de suscripción, fallos y
  latencias simulados.
- Firma de los avisos con vectores propios (válida, caducada, alterada, otro secreto, sin cabecera).
- Secuencias de avisos (repetidos, fuera de orden, falsos, perdidos) que acaban en el estado de
  Stripe (SC-004).
- Doble clic y dos pestañas: una sola sesión de Checkout reutilizada, `Idempotency-Key` (SC-006).
- Bajar de plan por encima de los límites (SC-005); borrado de cuenta con suscripción.
- Integración con PostgreSQL real; prueba de que ninguna columna guarda datos de pago (SC-003).
- Una prueba contra el **modo de prueba de Stripe**, solo si `STRIPE_TEST_SECRET_KEY` está definida
  (no en CI: no hay cuenta de Stripe en CI; está documentado como la excepción de `requires.ts`).
- e2e con `/v1/account/billing` simulado: el precio, los botones, la vuelta con `?billing=done` y los
  avisos de estado; axe; ninguna página de herramienta menciona el plan de pago (FR-071).

## R13. Condiciones del servicio (enmienda del 2026-12-17)

**Decisión**:

- La aceptación la pide Stripe en su Checkout, con `consent_collection[terms_of_service]=required`:
  una casilla obligatoria antes de pagar. El enlace a nuestra página va en
  `custom_text[terms_of_service_acceptance][message]`, con la URL de la versión en el idioma de la
  sesión (`/es/terms` o `/en/terms`). Stripe guarda la aceptación con la sesión, así que URLkit no
  añade ningún dato (FR-015, R8).
- Stripe exige además una URL de condiciones en los datos públicos de la cuenta (_Public details_)
  para aceptar `consent_collection`. Es configuración del panel: va con el resto en
  `contracts/stripe.md` e `infrastructure/README.md`, también en el entorno de prueba.
- La página es `apps/web/src/pages/[lang]/terms.astro`, con el texto escrito en la propia página por
  idioma, como `about.astro`. Su fecha de entrada en vigor es una constante de la web. Mientras sea
  `null`, `getStaticPaths` no genera la página y el pie y la cuenta no muestran el enlace (FR-073).
  Ponerla, junto con el texto aprobado, es lo que publica las condiciones.
- Desde `/de/`, la API recibe `en` (014: el contrato solo habla español e inglés), así que la casilla
  enlaza a `/en/terms`. Dar alemán a la API cambiaría el contrato `/v1` para un solo enlace.

**Alternativas descartadas**:

- **Una casilla propia en la cuenta, antes de ir a Stripe**: obligaría a guardar quién aceptó qué
  versión y cuándo, un dato personal nuevo, cuando Stripe ya lo registra con el pago.
- **Solo un enlace, sin casilla**: no deja constancia de la aceptación.
- **El texto en Markdown o en el catálogo de textos**: la página de privacidad ya escribe su texto en
  la página por idioma. Un texto legal largo no es un texto de interfaz, y en el catálogo se cargaría
  en el JSON de cada página (regla 4 de `CLAUDE.md`).
- **Publicar el borrador con un aviso**: dejaría en línea un texto legal sin revisar (Clarifications).

