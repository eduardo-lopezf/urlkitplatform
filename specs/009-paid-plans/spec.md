# Feature Specification: Versión 3 de URLkit, séptima parte — planes de pago

**Feature Branch**: `009-paid-plans`

**Created**: 2026-11-27

**Status**: Draft

**Input**: User description: "v3: API de pago (hoja de ruta del README y de
specs/001-mvp-url-toolkit/spec.md: «API gratuita con cuota limitada; API de pago para procesamiento
masivo y automatización»). Las personas con cuenta (006) pueden pasar su organización a un plan de
pago desde la página de la cuenta, pagar, ver sus facturas y cambiar o cancelar el plan; los límites
del plan (003, 005, 007, 008) se aplican según lo que hayan pagado. Es la parte de pagos y
facturación que las specs 003 y 006 dejaron fuera." El alcance procede también de la constitución
(Principio IV: «límites de uso por plan y medición del consumo, aunque las primeras versiones solo
activen un plan gratuito»; la lógica de planes, separada del núcleo; Principio V: privacidad por
defecto) y de `docs/arquitectura.md` (pila: «Pagos — Planes y API de pago»).

## Alcance de esta especificación

Cubre **solo la suscripción de una organización a un plan de pago por autoservicio**: que una persona
con cuenta pase su organización del plan de prueba al plan de pago, pague cada mes, consulte y
descargue sus facturas, cambie su medio de pago y cancele, y que los límites de la organización sigan
en todo momento a lo que tiene pagado. Desde la enmienda del 2026-12-17, cubre también **las
condiciones del servicio**: dónde se publican y que quien paga las acepta antes de pagar. Su texto
es decisión de la persona responsable, no de esta especificación.

En esta parte hay **un único plan de pago**: el que hoy se llama `organization` (Clarifications), con
sus límites actuales. Su precio se fija como dato versionado antes de abrir los pagos.

Quedan fuera, para especificaciones posteriores: más de un plan de pago y el cambio entre niveles,
cobro por exceso de uso, créditos de prepago, facturación anual, cupones y descuentos, equipos con
varias cuentas por organización, reembolsos por autoservicio, y pagar sin cuenta (con una clave).
El SDK no gana métodos de facturación en esta parte.

**Lo que no cambia**:

- Las diez herramientas siguen siendo **gratuitas y sin cuenta**, con los límites anónimos de siempre,
  y sin publicidad. Pagar no cambia cómo funcionan; solo amplía los límites de la organización.
- Las cuentas, las claves, los lotes, el historial y los informes funcionan igual para quien no paga.
  El plan de prueba sigue siendo el de toda cuenta nueva.
- El operador sigue pudiendo asignar planes a mano con su herramienta de administración (003), para
  las organizaciones que no pagan por autoservicio.

**Orden de entrega**: primero pasar al plan de pago y que los límites cambien (sin eso no hay nada
que cobrar); después, consultar facturas, cambiar el medio de pago y cancelar; por último, los cobros
que fallan.

## Clarifications

### Session 2026-11-27

- Q: ¿Cómo se cobra la API de pago? → A: Suscripción mensual fija. El plan tiene un precio al mes y
  unos límites cerrados; al llegar al límite la API responde como hoy (límite alcanzado), sin cargos
  extra.
- Q: ¿Qué planes de pago se ofrecen en esta parte? → A: Uno, el actual `organization`, con sus
  límites. El precio se fija como dato antes de abrir los pagos; añadir planes después es añadir
  datos.
- Q: ¿Qué hay que cubrir de impuestos y facturas? → A: Lo cubre el proveedor de pagos: calcula los
  impuestos según el país, emite las facturas y guarda los datos fiscales. URLkit no guarda nada de
  eso; la cuenta enlaza a las facturas.

### Session 2026-12-17 (enmienda: condiciones del servicio)

Antes de abrir los pagos faltaban las condiciones del servicio, y la web no las publicaba en ningún
sitio ni la página de pago pedía aceptarlas.

- Q: ¿Cómo acepta las condiciones quien paga? → A: Con una casilla obligatoria en la página de pago
  del proveedor, que enlaza a nuestra página de condiciones. El proveedor registra la aceptación;
  URLkit no guarda nada nuevo.
- Q: ¿En qué idiomas se publican? → A: En los tres de la web: español, inglés y alemán estándar
  suizo (014). La traducción alemana entra en la revisión de idioma de 014/T040, que no es una
  revisión jurídica.
- Q: ¿Desde dónde se enlazan? → A: Desde el pie de todas las páginas, junto a «Privacidad», y desde
  la oferta del plan de pago en la cuenta. El enlace del pie es neutro y no anuncia el pago (FR-071).
- Q: ¿Qué se ve mientras el texto no está aprobado? → A: Nada: ni la página ni sus enlaces se
  publican hasta que el texto tiene fecha de entrada en vigor. Nunca hay en línea un texto legal sin
  revisar.

### Session 2026-12-19 (quién vende y a qué precio)

- Q: ¿Quién vende? → A: La persona responsable, como **persona física** residente en México, con RFC
  activo. No hay empresa ni hace falta para esta parte.
- Q: ¿Cuánto cuesta el plan? → A: **29 USD al mes, con los impuestos incluidos**, en lugar de los
  29,00 € provisionales más impuestos. Es lo que paga el cliente, sea cual sea su país; el impuesto
  sale de ahí.
- Q: ¿En qué moneda se cobra? → A: **Siempre en dólares**, la moneda anunciada. No se usa la conversión a
  la moneda local que ofrece Stripe (Adaptive Pricing), porque suma una comisión del 2–4 % que paga el
  cliente. Si paga con una tarjeta en otra moneda, el cambio lo pone su banco.
- Abierto: a qué países se vende y qué domicilio y teléfono se publican. Qué exige la ley mexicana en
  cada punto está en [validation/seller.md](./validation/seller.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Pasar al plan de pago (Priority: P1)

Una desarrolladora integró la API con el plan de prueba y su proceso nocturno ya choca con el límite
diario. En la página de su cuenta ve su plan actual, sus límites y, al lado, el plan de pago con su
precio al mes y sus límites. Pulsa «Pasar al plan de pago», la página del proveedor de pagos le pide
la tarjeta y los datos de facturación, paga, y al volver a su cuenta ve el plan nuevo. Su clave, la
misma de antes, tiene los límites nuevos en cuanto vuelve.

**Why this priority**: es el valor de la funcionalidad. Sin pasar al plan de pago no hay nada que
cobrar ni que gestionar.

**Independent Test**: con el proveedor de pagos en modo de prueba, una cuenta con el plan de prueba
pasa al plan de pago con una tarjeta de prueba; en menos de un minuto la organización tiene el plan
de pago, y sus claves existentes reciben los límites del plan nuevo en sus respuestas.

**Acceptance Scenarios**:

1. **Given** una cuenta con el plan de prueba, **When** abre su cuenta, **Then** ve su plan, sus
   límites y el plan de pago con su precio mensual, sus límites y lo que pasará al pagar.
2. **Given** esa cuenta, **When** pulsa «Pasar al plan de pago», **Then** va a la página del
   proveedor de pagos, que pide el medio de pago y los datos de facturación; URLkit no los ve.
3. **Given** el pago confirmado por el proveedor, **When** la persona vuelve a su cuenta, **Then** ve
   el plan de pago, la fecha del próximo cobro, y sus claves tienen los límites nuevos.
4. **Given** que la persona abandona la página del proveedor sin pagar, **When** vuelve a su cuenta,
   **Then** sigue con el plan de prueba, sin cargo, y puede intentarlo otra vez.
5. **Given** una organización desactivada por el operador, **When** su cuenta intenta pasar al plan
   de pago, **Then** no puede y se le dice por qué.

---

### User Story 2 - Gestionar la suscripción: facturas, medio de pago y cancelación (Priority: P2)

Meses después, la desarrolladora necesita las facturas para su contabilidad y cambiar la tarjeta, que
caduca. Desde su cuenta abre la gestión de la suscripción, descarga las facturas, cambia la tarjeta y
vuelve. Cuando su proyecto termina, cancela: sigue con el plan de pago hasta el final del mes pagado y
después vuelve al plan de prueba, sin perder sus claves, su historial ni sus datos.

**Why this priority**: es lo que hace aceptable pagar (facturas, control, salida fácil), pero depende
de la historia 1.

**Independent Test**: con una suscripción de prueba activa, la cuenta abre la gestión, ve sus
facturas, cancela; la organización conserva el plan de pago hasta la fecha del periodo pagado y,
pasada esa fecha (simulada), vuelve al plan de prueba con sus claves e historial intactos.

**Acceptance Scenarios**:

1. **Given** una suscripción activa, **When** la persona abre «Gestionar la suscripción», **Then**
   llega a la gestión del proveedor, donde ve y descarga sus facturas y cambia el medio de pago y los
   datos de facturación.
2. **Given** una suscripción activa, **When** la cancela, **Then** su cuenta muestra hasta qué fecha
   conserva el plan de pago y que después vuelve al plan de prueba; no se le cobra más.
3. **Given** una cancelación programada, **When** la persona la reanuda antes de esa fecha, **Then**
   la suscripción sigue como si no la hubiera cancelado.
4. **Given** el final del periodo pagado de una suscripción cancelada, **When** llega esa fecha,
   **Then** la organización vuelve al plan de prueba y nada de lo suyo se borra.
5. **Given** una persona que borra su cuenta con una suscripción activa, **When** confirma el borrado,
   **Then** la suscripción se cancela al momento, sin más cobros, y se le dice antes de confirmar.

---

### User Story 3 - Cobros que fallan (Priority: P3)

La tarjeta de la desarrolladora es rechazada en la renovación. Su cuenta le avisa de que el cobro
falló y de cuándo se reintenta, y le ofrece cambiar el medio de pago. Mientras tanto, la API sigue
funcionando con el plan de pago. Si tras los reintentos no se puede cobrar, la organización vuelve al
plan de prueba, sin perder nada, y puede volver a pagar cuando quiera.

**Why this priority**: es poco frecuente al principio y el proveedor reintenta por su cuenta, pero sin
ello una organización podría seguir con el plan de pago sin pagarlo, o perderlo sin aviso.

**Independent Test**: con una tarjeta de prueba que el proveedor rechaza, la renovación falla; la
cuenta muestra el aviso y la organización conserva el plan de pago; agotados los reintentos
(simulados), vuelve al plan de prueba.

**Acceptance Scenarios**:

1. **Given** una renovación que falla, **When** la persona abre su cuenta, **Then** ve que el cobro
   falló, cuándo se reintentará y cómo cambiar el medio de pago.
2. **Given** un cobro fallido en reintento, **When** se usa la API, **Then** sigue con los límites del
   plan de pago hasta que el proveedor dé la suscripción por perdida.
3. **Given** una suscripción que el proveedor da por perdida, **When** ocurre, **Then** la
   organización vuelve al plan de prueba y la cuenta lo explica; nada de lo suyo se borra.

---

### Edge Cases

- **Volver al plan de prueba por encima de sus límites** (20 claves activas, 5 000 entradas de
  historial, cuando el plan de prueba admite 5 y 1 000): nada se borra ni se revoca. Lo que ya existe
  sigue funcionando; no se pueden crear claves ni guardar entradas nuevas hasta quedar por debajo, y
  la cuenta lo explica.
- **Pagar con un lote en curso o con el contador del día gastado**: los límites nuevos se aplican en
  cuanto el plan cambia, también al lote en curso y a lo que queda del día.
- **El proveedor avisa dos veces del mismo hecho, o fuera de orden** (la cancelación antes que el pago):
  el plan de la organización queda siempre según el último estado de la suscripción en el proveedor,
  nunca se aplica un aviso dos veces.
- **El aviso del proveedor no llega** (la API caída al confirmar el pago): al volver la persona a su
  cuenta, o en cuanto la API vuelve, el plan se pone al día con lo que dice el proveedor; nadie paga sin
  recibir el plan.
- **Avisos falsos**: un aviso que no viene del proveedor de pagos no cambia ningún plan.
- **Doble clic en «Pasar al plan de pago»**, o dos pestañas: una organización tiene como mucho una
  suscripción; nunca se cobra dos veces.
- **El operador cambia a mano el plan de una organización que paga**: la herramienta de
  administración se lo advierte y no cancela la suscripción; el cambio manual dura hasta el siguiente
  aviso del proveedor. Para quitar el plan de pago a quien paga, se cancela la suscripción.
- **El operador desactiva una organización que paga**: la suscripción se cancela al final del periodo
  y se le dice al operador; los reembolsos los gestiona el operador en el proveedor.
- **Cambio de correo de la cuenta** (006): la dirección de facturación en el proveedor no cambia sola;
  la persona la cambia en la gestión de la suscripción.
- **Pagos desactivados** (sin configuración del proveedor): la cuenta muestra el plan y sus límites,
  y dice que los planes de pago aún no están disponibles; nada más cambia.
- **Precio cambiado después de suscribirse**: las suscripciones existentes conservan su precio hasta
  que el operador las cambie con el aviso previo que fijen las condiciones; las nuevas pagan el nuevo.
- **Condiciones cambiadas**: la página muestra solo la versión vigente y su fecha de entrada en vigor.
  Avisar a quien ya paga lo hace el operador, como digan las propias condiciones; no hay función nueva
  para ello.
- **Página de pago abierta desde `/de/`**: la API solo habla español e inglés (014), así que la casilla
  enlaza a la versión inglesa; la alemana sigue en el pie de `/de/`.

## Requirements *(mandatory)*

### Functional Requirements

**Planes y precio**

- **FR-001**: El catálogo de planes MUST declarar, como dato versionado, qué planes se pueden
  contratar por autoservicio y su precio mensual. En esta parte, solo el plan `organization`, con sus
  límites actuales.
- **FR-002**: La cuenta MUST mostrar el plan de la organización, sus límites y, si puede contratar
  otro, el plan de pago con su precio mensual, sus límites y que el precio incluye los
  impuestos (enmienda del 2026-12-19). Si el precio del proveedor no los incluye, los pagos MUST quedar
  desactivados, como cuando el importe no coincide. El pago MUST presentarse por ese importe y en esa
  moneda, sin conversión del proveedor.
- **FR-003**: Los límites de una organización (peticiones, lotes, claves, historial, informes) MUST
  ser en todo momento los de su plan vigente; cambiar de plan MUST NOT exigir claves nuevas.

**Pasar al plan de pago**

- **FR-010**: Una persona con sesión MUST poder iniciar, desde su cuenta, la suscripción de su
  organización al plan de pago, y completarla en la página del proveedor de pagos.
- **FR-011**: El medio de pago, los datos fiscales y la dirección de facturación MUST introducirse
  solo en las páginas del proveedor; URLkit MUST NOT recibirlos ni guardarlos.
- **FR-012**: La organización MUST recibir el plan de pago solo cuando el proveedor confirme el pago,
  en menos de un minuto desde la confirmación.
- **FR-013**: Una organización MUST tener como mucho una suscripción activa; iniciar otra con una
  activa MUST llevar a la gestión de la existente, nunca a un segundo cobro.
- **FR-014**: Una organización desactivada MUST NOT poder iniciar una suscripción.
- **FR-015** (enmienda del 2026-12-17): Toda página de pago del proveedor MUST exigir que la persona
  acepte las condiciones del servicio antes de pagar, con un enlace a su versión en el idioma de la
  cuenta. URLkit MUST NOT guardar la aceptación: la registra el proveedor con el pago.

**Gestionar**

- **FR-020**: La persona MUST poder abrir desde su cuenta la gestión de la suscripción del proveedor,
  donde ve y descarga sus facturas, cambia el medio de pago y los datos de facturación, y cancela o
  reanuda.
- **FR-021**: La cuenta MUST mostrar el estado de la suscripción: activa con la fecha del próximo
  cobro, cancelada con la fecha hasta la que conserva el plan, o con un cobro fallido y su próximo
  reintento.
- **FR-022**: Una cancelación MUST mantener el plan de pago hasta el final del periodo pagado y, en
  esa fecha, devolver la organización al plan de prueba.
- **FR-023**: Volver al plan de prueba, por cancelación o por impago, MUST NOT borrar ni revocar nada
  de la organización; lo que supere los límites del plan de prueba sigue existiendo y funcionando, y
  solo se impide crear más.
- **FR-024**: Borrar la cuenta (006) con una suscripción activa MUST cancelarla al momento, sin más
  cobros, y la confirmación del borrado MUST decirlo antes.

**Cobros fallidos**

- **FR-030**: Si un cobro falla, la organización MUST conservar el plan de pago mientras el proveedor
  reintenta, y la cuenta MUST avisar del fallo y de cómo cambiar el medio de pago.
- **FR-031**: Si el proveedor da la suscripción por perdida, la organización MUST volver al plan de
  prueba (con FR-023), y la cuenta MUST explicarlo y ofrecer volver a pagar.

**Avisos del proveedor**

- **FR-040**: El plan de una organización MUST cambiar solo por avisos verificados como del proveedor
  de pagos, por la consulta del estado en el proveedor o por el operador; nunca por lo que diga la
  página de la cuenta.
- **FR-041**: Procesar avisos repetidos o fuera de orden MUST dejar el plan según el estado más
  reciente de la suscripción en el proveedor, y cada aviso MUST tener efecto una sola vez.
- **FR-042**: Si un aviso se pierde, el plan MUST ponerse al día con el estado en el proveedor al
  volver la persona a su cuenta tras pagar, y periódicamente.

**Operador**

- **FR-050**: La herramienta de administración MUST mostrar, por organización, si paga por
  autoservicio y el estado de su suscripción, sin datos de pago ni fiscales.
- **FR-051**: Cambiar a mano el plan de una organización con suscripción, o desactivarla, MUST
  advertir al operador de la suscripción y de lo que pasará con ella.

**Privacidad y separación**

- **FR-060**: URLkit MUST guardar de cada suscripción solo lo necesario para aplicar el plan: el
  identificador de cliente y de suscripción en el proveedor, su estado, el plan y las fechas del
  periodo. Nada de medios de pago, datos fiscales ni facturas.
- **FR-061**: URLkit MUST enviar al proveedor solo la dirección de correo de la cuenta y el
  identificador de la organización; nunca URLs, historiales, lotes ni consumo.
- **FR-062**: Las herramientas y su núcleo MUST NOT conocer los pagos; los planes siguen viviendo
  fuera del núcleo (Principio IV).
- **FR-063**: Los identificadores del proveedor, los importes y los datos de los avisos MUST NOT
  aparecer en registros ni trazas, salvo el resultado de procesar cada aviso.
- **FR-064**: `docs/privacidad.md` MUST describir qué se comparte con el proveedor de pagos, qué guarda
  URLkit y su fila de proveedor, antes de abrir los pagos al público.
- **FR-065**: Los datos de la suscripción MUST borrarse con la cuenta (006), salvo lo que la ley obligue
  a conservar, que guarda el proveedor.
- **FR-066**: Todo lo que hace la página de la cuenta con la suscripción MUST estar en la API de la
  cuenta, con la misma sesión (Principio IV). Las claves MUST NOT dar acceso a la facturación.

**Interfaz**

- **FR-070**: Lo nuevo de la página de la cuenta MUST seguir el sistema de diseño, estar en español e
  inglés, cumplir WCAG 2.2 AA y funcionar con teclado y desde 320 px (Principio III).
- **FR-071**: Ninguna página de herramienta MUST mostrar anuncios del plan de pago ni pedir pagar
  (SC-009 de la 001).
- **FR-072** (enmienda del 2026-12-17): Las condiciones del servicio MUST publicarse en una página
  propia de la web, en español, inglés y alemán estándar suizo, con su fecha de entrada en vigor, y
  enlazarse desde el pie de todas las páginas y desde la oferta del plan de pago de la cuenta.
- **FR-073** (enmienda del 2026-12-17): Mientras el texto no tenga fecha de entrada en vigor, la web
  MUST NOT publicar la página ni sus enlaces.

### Key Entities

- **Plan contratable**: un plan del catálogo que se puede pagar por autoservicio, con su precio
  mensual. En esta parte, `organization`.
- **Suscripción**: el pago mensual de una organización a un plan, gestionado por el proveedor. URLkit
  conoce sus identificadores en el proveedor, su estado (activa, cancelada al final del periodo, con
  cobro fallido, terminada) y las fechas de su periodo. Pertenece a una organización; como mucho una
  activa.
- **Organización** (de la 003): su plan pasa a depender también de su suscripción.
- **Cuenta** (de la 006): desde ella se contrata y gestiona la suscripción de su organización.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Una persona con el plan de prueba pasa al plan de pago en menos de 3 minutos desde su
  cuenta, con como mucho dos acciones fuera de la página del proveedor.
- **SC-002**: En el 99 % de los pagos confirmados, la organización tiene el plan de pago en menos de un
  minuto, y el 100 % lo tiene al volver a la cuenta.
- **SC-003**: Cero medios de pago, datos fiscales o facturas guardados por URLkit, verificado por una
  prueba sobre todo el almacenamiento.
- **SC-004**: El 100 % de las secuencias de avisos de prueba (repetidos, fuera de orden, falsos,
  perdidos) dejan el plan igual al estado final de la suscripción en el proveedor.
- **SC-005**: El 100 % de las organizaciones que cancelan o pierden la suscripción vuelven al plan de
  prueba en la fecha que corresponde, sin perder claves, historial ni datos.
- **SC-006**: Cero cobros duplicados en las pruebas de doble clic, pestañas a la vez y reintentos.
- **SC-007**: Al menos 9 de cada 10 participantes con perfil de desarrollo encuentran el precio, pasan
  al plan de pago en modo de prueba y localizan después una factura, sin ayuda.
- **SC-008**: El 100 % de las pruebas existentes de herramientas, cuentas, lotes, historial e informes
  pasan sin cambios, y las páginas de herramientas no muestran nada del plan de pago.
- **SC-009** (enmienda del 2026-12-17): El 100 % de las páginas de pago creadas exigen aceptar las
  condiciones del servicio, verificado por las pruebas de la llamada al proveedor.

## Assumptions

- **Proveedor**: `docs/arquitectura.md` prevé Stripe para pagos. Su página de pago y su gestión de la
  suscripción alojadas resuelven FR-011 y FR-020 sin que URLkit toque datos de pago; se confirma en el
  plan, y su fila en `docs/privacidad.md` se completa antes de abrir los pagos.
- **Precio y condiciones**: el precio mensual y las condiciones del servicio (aviso previo de cambios
  de precio, reembolsos) son decisiones de la persona responsable del producto, y se fijan antes de
  abrir los pagos. La implementación se valida en el modo de prueba del proveedor. El texto de las
  condiciones lo aprueba la persona responsable, con una revisión jurídica, antes de ponerle fecha de
  entrada en vigor (FR-073).
- **Impuestos y facturas**: los calcula, emite y conserva el proveedor (Clarifications); URLkit no es
  quien guarda las facturas ni los datos fiscales.
- **Una cuenta por organización** (006): quien tiene la cuenta es quien paga. Los equipos quedan fuera.
- **Sin configuración, pagos desactivados**: también en producción, porque abrir los pagos es una
  decisión aparte del despliegue; la cuenta funciona igual sin ellos.
- **Reembolsos**: los hace el operador en el proveedor; no hay reembolso por autoservicio.
- **Prueba con personas**: SC-007 se mide con el grupo B de la sesión de usabilidad (perfil de
  desarrollo), en modo de prueba del proveedor.
- **Despliegue**: esta parte se valida primero en local, con el proveedor en modo de prueba; su
  despliegue va con el resto de la plataforma (001/T111–T114).
