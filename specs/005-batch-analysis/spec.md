# Feature Specification: Versión 3 de URLkit, tercera parte — análisis por lotes

**Feature Branch**: `005-batch-analysis`

**Created**: 2026-11-17

**Status**: Draft

**Input**: User description: "Análisis por lotes (v3): permitir a una organización con clave de API
enviar una lista de URLs para analizarlas con las herramientas de URLkit en un solo trabajo y
recoger los resultados después." El alcance procede de la hoja de ruta del `README.md` (v3:
análisis por lotes), de `docs/arquitectura.md` §2 (versión 3: cola de trabajos) y de la primera
parte de la v3 (`specs/003-api-keys`), de la que depende.

## Alcance de esta especificación

Cubre **solo el análisis por lotes a través de la API**: una organización con clave envía una lista
de URLs para una herramienta, la plataforma las analiza por su cuenta y la organización recoge los
resultados cuando quiera, dentro de un plazo. Es la primera vez que el producto guarda, durante un
tiempo limitado, URLs enviadas por un cliente, y lo hace porque el cliente lo pide explícitamente al
crear el lote (Principio V).

Quedan fuera, para especificaciones posteriores: informes (resúmenes, exportación a CSV o PDF),
historial de análisis, avisos al terminar (webhooks o correos), lotes desde la web, cuentas con
sesión, pagos, reputación de sitios y lotes programados o recurrentes. El SDK de TypeScript
(`packages/sdk`) no gana métodos de lotes en esta parte.

**Lo que no cambia**: las diez herramientas siguen respondiendo igual en sus endpoints de siempre;
el uso anónimo y la web no cambian; quien no use lotes no ve ninguna diferencia.

**Orden de entrega**: primero crear un lote y recoger sus resultados (sin eso no hay nada que
probar); después, seguir su avance, cancelarlo y borrarlo; por último, que los lotes de unas
organizaciones no perjudiquen al resto del servicio.

## Clarifications

### Session 2026-11-17

- Q: ¿Qué herramientas se pueden usar en un lote? → A: Las diez de la API `/v1`, una sola por
  lote.
- Q: ¿Cómo cuentan los lotes contra la cuota del plan? → A: Con una cuota propia: cada plan fija
  cuántas entradas puede procesar una organización en lotes por día, aparte de los límites por hora y
  día de las peticiones individuales. Un lote no gasta esos límites ni queda frenado por ellos.
- Q: ¿Cuánto se conservan las entradas y los resultados de un lote? → A: 24 horas desde que termina
  o se cancela; después se borran solos. La organización puede borrarlo antes.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Enviar una lista de URLs y recoger los resultados (Priority: P1)

Una empresa revisa cada noche los enlaces que publican sus clientes. En lugar de hacer cientos de
peticiones una a una y gestionar ella misma los límites y los reintentos, envía a la API una sola
petición con la lista de URLs y la herramienta que quiere aplicar (por ejemplo, Security Analysis).
La API le devuelve enseguida un identificador de lote. Más tarde, con ese identificador, la empresa
recoge el resultado de cada URL, en el mismo orden en que las envió.

**Why this priority**: es el valor completo de la funcionalidad. Todo lo demás (seguimiento,
cancelación, equidad) mejora la experiencia, pero sin crear y recoger no hay producto.

**Independent Test**: con una clave válida se crea un lote de 20 URLs para una herramienta; cuando
el lote termina, se recogen 20 resultados en el orden de envío, y cada uno coincide con lo que
devuelve el endpoint de esa herramienta para la misma URL.

**Acceptance Scenarios**:

1. **Given** una organización con clave, **When** envía una lista de URLs y una herramienta, **Then**
   la API responde de inmediato, sin esperar al análisis, con un identificador de lote y su estado
   inicial.
2. **Given** un lote terminado, **When** la organización pide sus resultados, **Then** recibe un
   resultado por cada URL enviada, en el mismo orden y con su posición, aunque haya URLs repetidas.
3. **Given** un lote terminado, **When** se compara el resultado de una URL con el de la misma
   petición al endpoint de la herramienta, **Then** tiene la misma forma, los mismos códigos de
   mensaje y declara la misma versión de catálogo cuando aplica.
4. **Given** un lote con URLs que la herramienta rechaza (mal formadas, destinos privados bloqueados
   por la protección SSRF, tiempos agotados), **When** termina, **Then** esas URLs tienen su error
   con el mismo código que daría el endpoint, y las demás tienen su resultado: un fallo no hace
   fallar el lote.
5. **Given** una petición sin clave, **When** intenta crear un lote, **Then** se rechaza con un error
   de autenticación: los lotes son solo para organizaciones.
6. **Given** una petición mal formada (lista vacía, más URLs de las que admite el plan, herramienta
   que no existe), **When** llega, **Then** se rechaza entera con un error de validación y no se crea
   ningún lote.

---

### User Story 2 - Seguir el avance, cancelar y borrar un lote (Priority: P2)

Mientras el lote se procesa, la empresa consulta cuántas URLs van analizadas y puede ir recogiendo
los resultados ya disponibles. Si se ha equivocado de lista, cancela el lote. Cuando ya tiene los
resultados, lo borra para que la plataforma no guarde sus URLs ni un minuto más de lo necesario.

**Why this priority**: hace usable un trabajo que puede durar minutos y da al cliente el control
sobre sus datos, pero el lote ya funciona sin ello. Depende de la historia 1.

**Independent Test**: se crea un lote grande; mientras avanza, su estado muestra el progreso y los
resultados parciales se pueden recoger; se cancela y las URLs pendientes quedan sin analizar; se
borra y, desde ese momento, consultarlo devuelve que no existe.

**Acceptance Scenarios**:

1. **Given** un lote en curso, **When** la organización consulta su estado, **Then** ve el total de
   URLs, cuántas están terminadas, cuántas con error y cuántas pendientes, y la fecha en que se
   borrará solo.
2. **Given** un lote en curso, **When** la organización pide sus resultados, **Then** recibe los ya
   terminados, con su posición, y puede pedir los siguientes más tarde.
3. **Given** un lote en curso, **When** la organización lo cancela, **Then** no se analiza ninguna URL
   más, los resultados ya obtenidos siguen disponibles y el lote queda como cancelado.
4. **Given** un lote en cualquier estado, **When** la organización lo borra, **Then** sus URLs y sus
   resultados desaparecen y cualquier consulta posterior devuelve que no existe.
5. **Given** un lote cuyo plazo de conservación ha vencido, **When** alguien lo consulta, **Then**
   devuelve que no existe: se ha borrado solo, sin intervención de nadie.
6. **Given** una organización con varios lotes, **When** los lista, **Then** ve los suyos que siguen
   existiendo, con su estado y su herramienta, sin las URLs.

---

### User Story 3 - Lotes que no perjudican al resto del servicio (Priority: P3)

Varias organizaciones lanzan lotes grandes a la vez. Cada una avanza a un ritmo razonable, ninguna
acapara la plataforma y quien usa las herramientas de una en una, con o sin clave, no nota que hay
lotes en marcha. Si la API se reinicia a mitad de un lote, el lote sigue donde estaba.

**Why this priority**: es imprescindible antes de abrir los lotes a varios clientes, pero no hace
falta para comprobar con un solo cliente que crear, seguir y recoger funcionan.

**Independent Test**: dos organizaciones lanzan a la vez un lote del tamaño máximo; las dos avanzan
y terminan; durante la prueba, el tiempo de respuesta de las peticiones individuales no empeora más
de lo que fija SC-003; se reinicia la API a mitad y los dos lotes terminan con todas sus URLs
resueltas.

**Acceptance Scenarios**:

1. **Given** dos organizaciones con lotes en curso, **When** se procesan, **Then** las dos avanzan a
   la vez; el lote que llegó antes no bloquea al otro hasta terminar.
2. **Given** lotes en curso, **When** alguien usa una herramienta de una en una, **Then** su petición
   se atiende con el tiempo de respuesta habitual.
3. **Given** un lote en curso, **When** la API se reinicia, **Then** el lote continúa después del
   reinicio, ninguna URL se pierde y ninguna aparece dos veces en los resultados.
4. **Given** que una organización alcanza su límite de lotes simultáneos o su cuota diaria de
   entradas en lotes, **When** intenta crear otro, **Then** se rechaza con el error de cuota y el
   tiempo de espera indicado, y sus lotes en curso siguen avanzando.
5. **Given** una organización con lotes en curso, **When** usa las herramientas de una en una,
   **Then** sus límites por hora y día de las peticiones individuales no han disminuido por los
   lotes.

---

### Edge Cases

- **URL repetida en la lista**: se analiza en cada posición; el resultado de cada posición es
  independiente. La plataforma no deduplica, porque el cliente puede querer comparar.
- **El mismo destino muchas veces** (cientos de URLs del mismo sitio): la plataforma no lanza contra
  un mismo sitio más peticiones simultáneas de las que haría un uso razonable, para no convertir un
  lote en un ataque contra un tercero.
- **Destino que tarda o no responde**: cada URL respeta los mismos tiempos de espera que en el
  endpoint de la herramienta; una URL lenta no retrasa sin límite al resto del lote.
- **Organización desactivada o clave revocada con un lote en curso**: el lote se detiene, como si se
  cancelara; mientras la organización siga desactivada nadie puede recogerlo, y se borra al vencer su
  plazo como cualquier otro.
- **Lote de otra organización**: consultarlo, recogerlo, cancelarlo o borrarlo con una clave de otra
  organización responde igual que si no existiera, sin revelar que existe.
- **Cancelar o borrar un lote ya terminado o ya cancelado**: cancelar no cambia nada y lo indica;
  borrar funciona siempre que el lote exista.
- **El almacenamiento de lotes no está disponible**: crear o consultar lotes recibe un error
  temporal; las herramientas individuales y el uso anónimo siguen funcionando.
- **Herramientas que comparan dos URLs** (URL Diff): cada elemento del lote es un par, no una URL
  suelta.
- **Opciones de la herramienta** (por ejemplo, el modo de limpieza de Smart Cleaner): se indican una
  vez para todo el lote y se aplican igual a cada URL.

## Requirements *(mandatory)*

### Functional Requirements

**Crear un lote**

- **FR-001**: Una organización con clave válida MUST poder crear un lote indicando una herramienta de
  la API `/v1`, sus opciones (las mismas que acepta el endpoint de esa herramienta) y una lista de
  entradas, en una sola petición.
- **FR-002**: Un lote MUST poder usar cualquiera de las diez herramientas de la API `/v1` (Smart
  Cleaner, URL Parser, URL Diff, Explain URL, Redirect Inspector, HTTP Headers, Metadata, TLS, DNS y
  Security Analysis). Un lote aplica una sola herramienta.
- **FR-003**: Cada entrada MUST tener la misma forma que la entrada del endpoint de la herramienta
  (una URL, o un par de URLs en URL Diff).
- **FR-004**: La creación MUST responder sin esperar al análisis, con el identificador del lote, su
  estado y la fecha en que se borrará solo.
- **FR-005**: Una petición sin clave MUST rechazarse con un error de autenticación declarado en el
  contrato; una clave no válida, con `auth.invalid`, como en el resto de la API.
- **FR-006**: Una petición con la lista vacía, con más entradas de las que admite el plan de la
  organización, con una herramienta no admitida o con opciones no válidas MUST rechazarse entera con
  un error de validación, sin crear el lote. Una entrada individual mal formada no invalida el lote:
  falla sola (FR-012).

**Procesar**

- **FR-010**: Cada entrada MUST analizarse exactamente igual que en el endpoint de su herramienta:
  mismo resultado, mismos códigos de mensaje, misma versión de catálogo declarada y la misma
  protección SSRF completa, con los mismos límites de tiempo, saltos y tamaño (Principio V).
- **FR-011**: La lógica de cada herramienta MUST ser la misma que la de su endpoint, sin una segunda
  implementación (Principios I y VIII). El lote solo organiza el trabajo.
- **FR-012**: El fallo de una entrada MUST registrarse como el error de esa entrada, con el código
  que daría el endpoint, sin detener ni hacer fallar el resto del lote.
- **FR-013**: El procesamiento MUST sobrevivir al reinicio de cualquier instancia de la API: tras el
  reinicio, el lote continúa, ninguna entrada se pierde y cada entrada tiene un único resultado.
- **FR-014**: Los lotes de varias organizaciones MUST avanzar a la vez; uno no puede bloquear a los
  demás hasta terminar.
- **FR-015**: Los lotes MUST NOT degradar el servicio de las peticiones individuales, con o sin clave,
  más allá de lo que fija SC-003.
- **FR-016**: La plataforma MUST limitar las peticiones simultáneas a un mismo sitio de destino
  procedentes de lotes, para que un lote no pueda usarse para saturar a un tercero.

**Seguir, recoger, cancelar y borrar**

- **FR-020**: La organización MUST poder consultar el estado de un lote suyo: en cola, en curso,
  terminado o cancelado; el total de entradas, cuántas tienen resultado, cuántas error y cuántas
  están pendientes; y la fecha de borrado.
- **FR-021**: La organización MUST poder recoger los resultados por partes, en el orden de envío y
  con la posición de cada entrada, tanto con el lote en curso (los ya terminados) como terminado.
- **FR-022**: La organización MUST poder cancelar un lote en cola o en curso: no se analiza ninguna
  entrada más y los resultados ya obtenidos siguen disponibles hasta su borrado.
- **FR-023**: La organización MUST poder borrar un lote en cualquier estado; desde ese momento sus
  entradas y resultados dejan de existir y no se pueden recuperar.
- **FR-024**: La organización MUST poder listar sus lotes existentes, con su estado, herramienta y
  fechas, sin las entradas.
- **FR-025**: Un lote MUST ser visible solo para su organización, con cualquiera de sus claves
  activas. Con otra organización, cualquier operación MUST responder igual que con un lote que no
  existe.
- **FR-026**: Si la organización se desactiva o todas sus claves se revocan, sus lotes en curso MUST
  detenerse como si se cancelaran.

**Cuotas**

- **FR-030**: Los lotes MUST tener una cuota propia en el plan de la organización: un número máximo de
  entradas procesadas en lotes por día, común a todas las herramientas y a todas las claves de la
  organización. Las entradas de un lote MUST NOT gastar los límites por hora y día de las peticiones
  individuales, ni quedar frenadas por ellos.
- **FR-031**: Cada plan MUST fijar esa cuota diaria, el número máximo de entradas por lote y de lotes
  simultáneos por organización, como datos declarativos y versionados igual que el resto del plan
  (003, FR-021). Ningún plan concede lotes ilimitados; el plan anónimo no admite lotes.
- **FR-032**: Un lote cuyas entradas superen lo que queda de la cuota diaria, o que supere el límite
  de lotes simultáneos, MUST rechazarse al crearlo, entero, con el error de cuota ya declarado
  (`quota.exceeded`), el tiempo de espera y las mismas cabeceras de límite de uso que el resto de la
  API. Un lote aceptado MUST poder terminar sin que la cuota lo detenga a medias.
- **FR-033**: Los recuentos de consumo que ve el operador (003, FR-030) MUST incluir los usos hechos
  desde lotes, por herramienta, como cualquier otro uso; siguen siendo solo números.

**Privacidad, conservación y operación**

- **FR-040**: Las entradas y los resultados de un lote MUST conservarse como mucho 24 horas desde que
  el lote termina o se cancela, y MUST borrarse solos al vencer ese plazo, sin intervención del
  operador.
- **FR-041**: Guardar las URLs de un lote MUST ser consecuencia explícita de crearlo: la
  documentación de la API MUST decirlo junto al endpoint, y ninguna otra parte del producto MUST
  guardar URLs (Principio V).
- **FR-042**: Las entradas y los resultados de los lotes MUST NOT aparecer en logs, trazas, métricas
  ni informes de error. Como máximo, las trazas llevan el dominio registrable, como en el resto de la
  API.
- **FR-043**: Ninguna herramienta ni interfaz, tampoco la de administración, MUST mostrar al
  operador las entradas ni los resultados de un lote; el operador solo ve recuentos (cuántos lotes,
  cuántas entradas, por organización y herramienta). Precisado en el plan: quien administra el
  servidor tiene acceso técnico a la base de datos, y `docs/privacidad.md` MUST decirlo.
- **FR-044**: `docs/privacidad.md` MUST describir qué se guarda de un lote, durante cuánto tiempo,
  quién puede verlo y cómo borrarlo antes, antes de activar los lotes para un tercero.
- **FR-045**: Si el almacenamiento de lotes no está disponible, las operaciones de lotes MUST recibir
  un error temporal y las herramientas individuales MUST seguir funcionando.
- **FR-046**: El núcleo de herramientas MUST NOT conocer lotes, organizaciones ni planes: los lotes
  viven fuera de él e invocan las mismas funciones que los endpoints (Principios IV y VIII).
- **FR-047**: Las operaciones de lotes MUST formar parte del contrato público `/v1`, documentadas con
  sus errores y sus modos de fallo, sin cambiar ningún endpoint existente (Principios IV y IX).

### Key Entities

- **Lote**: trabajo de una organización sobre una herramienta. Tiene identificador, organización
  dueña, la clave con que se creó (su identificador corto), herramienta, opciones, estado, recuentos
  de avance, fechas de creación, fin y borrado previsto.
- **Entrada del lote**: lo que se envió en una posición (una URL o un par de URLs). Se guarda solo
  mientras existe el lote.
- **Resultado de entrada**: el resultado o el error de una entrada, con la misma forma que la
  respuesta del endpoint de la herramienta, su posición y la versión de catálogo aplicada. Se guarda
  solo mientras existe el lote.
- **Límites de lotes del plan**: entradas por lote, lotes simultáneos y entradas por día en lotes;
  parte de los datos versionados del plan.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un lote del tamaño máximo del plan de organizaciones con la herramienta más lenta
  (Security Analysis) termina en menos de 30 minutos en el 95 % de las ejecuciones, con una sola
  organización usando lotes.
- **SC-002**: El 100 % de los resultados de un lote de prueba coinciden con la respuesta del endpoint
  de su herramienta para la misma entrada: idénticos en las herramientas locales, y con la misma forma
  y los mismos códigos en las de red ante destinos estables.
- **SC-003**: Mientras dos organizaciones procesan lotes del tamaño máximo, el tiempo de respuesta de
  las peticiones individuales no empeora más de un 10 % en el percentil 95 respecto al mismo
  escenario sin lotes.
- **SC-004**: Tras reiniciar la API a mitad de un lote, el 100 % de sus entradas terminan con un único
  resultado o error.
- **SC-005**: Cero entradas o resultados de lotes en el almacenamiento una hora después de vencer su
  plazo o de borrarse, y cero URLs de lotes en logs, trazas e informes de error, verificado por
  pruebas automáticas.
- **SC-006**: En el 100 % de los intentos, una organización no puede consultar, recoger, cancelar ni
  borrar un lote de otra, ni deducir que existe.
- **SC-007**: Una persona que integra la API crea su primer lote y recoge sus resultados en menos de
  10 minutos siguiendo solo la documentación de la API.

## Assumptions

- **Depende de la 003**: los lotes usan las organizaciones, claves, planes y recuentos de consumo de
  `specs/003-api-keys` y no cambian su comportamiento.
- **Recogida por consulta**: la organización consulta el estado y recoge los resultados cuando
  quiere. No hay avisos al terminar: un aviso a una dirección del cliente sería una petición saliente
  más, con su protección SSRF, y se especifica aparte si se pide.
- **Tamaño por defecto**: el plan de organizaciones admite del orden de 1 000 entradas por lote y unos
  pocos lotes simultáneos; los valores concretos se fijan en el plan de implementación y pueden
  ajustarse, porque los planes son datos versionados.
- **Sin deduplicación ni caché**: cada entrada se analiza en el momento; la plataforma no reutiliza
  resultados de otros lotes ni de otras organizaciones.
- **Reintentos al crear**: si el cliente repite por error la petición de creación, obtiene dos lotes.
  Una clave de idempotencia puede añadirse después sin cambiar el contrato de forma incompatible.
- **Sin interfaz web**: los lotes son solo de la API; la web sigue siendo anónima (003, FR-014). El
  Principio IV pide que lo que hace la web esté en la API, no lo contrario.
- **Cola de trabajos**: `docs/arquitectura.md` §2 prevé una cola para los lotes (BullMQ en Node, al
  ser `apps/api` el servicio dueño). La tecnología y dónde se guardan las entradas se deciden en el
  plan, de acuerdo con el Principio VII.
- **Despliegue**: esta parte se valida primero en local; su despliegue va con el resto de la
  plataforma (001/T111–T114).
