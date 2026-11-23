# Research: Versión 3, tercera parte — análisis por lotes

Cada decisión técnica con su razón y sus alternativas. La spec es [spec.md](./spec.md); el plan,
[plan.md](./plan.md). Se apoya en las decisiones de la 003 ([research](../003-api-keys/research.md)),
que no cambian.

## R1. La cola vive en PostgreSQL

- **Decisión**: los lotes, sus entradas y sus resultados se guardan en **PostgreSQL**, en tablas
  nuevas del esquema que ya posee `apps/api` (migración `0002-batches`). La propia tabla de entradas
  es la cola: un proceso de trabajo reclama entradas pendientes con
  `SELECT … FOR UPDATE SKIP LOCKED` y escribe el resultado en la misma fila.
- **Razón**:
  - FR-013 pide que un lote sobreviva al reinicio de cualquier instancia. En el Compose actual
    Valkey no tiene volumen ni persistencia, y la 003 (R1) ya lo descartó como almacén duradero.
    PostgreSQL sí lo es, y ya está en local, en CI y en el VPS.
  - Entradas, resultados y estado en un único almacén: crear un lote es una transacción, borrarlo es
    un `DELETE` en cascada y la conservación de 24 horas (FR-040) es una sola consulta. Con una cola
    aparte, las URLs vivirían en dos sitios y habría que borrarlas en los dos.
  - Sin dependencia nueva (Principio VII). El volumen está acotado por los planes (del orden de
    10 000 entradas por organización y día), muy por debajo de lo que una tabla con `SKIP LOCKED`
    reparte sin esfuerzo.
- **Desviación de `docs/arquitectura.md`**: su tabla de la versión 3 nombra «arq (Python) o BullMQ
  (Node)» como cola de trabajos. La persona eligió PostgreSQL el 2026-11-17. La tabla se enmienda en
  la primera tarea, antes que el código, como se hizo con Kysely en la 003.
- **Alternativas**: BullMQ sobre Valkey (exige activar la persistencia de Valkey con volumen y AOF,
  añade una dependencia y separa las entradas de los resultados); `pg-boss` (cola sobre PostgreSQL ya
  hecha, pero guarda los trabajos en su propio esquema, con su migrador y su conservación, y para
  una tabla de entradas es más superficie que problema); arq (Python, frontera cerrada por §11).

## R2. Un proceso de trabajo aparte, de la misma imagen

- **Decisión**: las entradas las procesa `apps/api/src/batch/worker.ts`, un proceso distinto del
  servidor HTTP pero del mismo paquete y la misma imagen. En Compose es un servicio
  `batch-worker` (perfiles `full` y `selfhosted`) con el mismo `command` cambiado, en las redes
  `internal` (PostgreSQL) y `egress` (salida), así que `egress-guard` le aplica las mismas reglas
  sin cambiarlas. `pnpm dev` lo arranca junto a la API.
- **Razón**:
  - SC-003 pide que las peticiones individuales no empeoren más de un 10 % con lotes en marcha. Las
    herramientas de red son sobre todo espera, pero Metadata y Security Analysis analizan hasta
    1 MiB de HTML, y TLS decodifica certificados. En el mismo proceso, ese trabajo compite por el
    bucle de eventos con cada petición; en otro proceso, no.
  - No es un servicio nuevo en el sentido del Principio IX: es el mismo dueño del esquema
    (`apps/api`), el mismo código y la misma imagen, como la CLI de la 003. No hay frontera ni
    contrato interno nuevos.
  - Desarrollo y producción solo difieren en `.env`: en los dos el trabajo lo hace el mismo proceso.
- **Alternativas**: dentro del proceso de la API (más simple, pero sin aislamiento para SC-003);
  `worker_threads` dentro de la API (aísla la CPU, pero las sondas y sus clientes viven en el hilo
  principal y habría que pasarlo todo por mensajes); un servicio aparte en otro lenguaje (frontera
  cerrada por §11).

## R3. Una sola forma de invocar cada herramienta

- **Decisión**: un módulo `apps/api/src/tools/invoke.ts` exporta `invokeTool(tool, input, deps)`,
  que construye el contexto de cada herramienta (catálogo, sondas, analizador HTML) y llama a su
  `run` del núcleo. Las diez rutas de `/v1` pasan a usarlo en su paso 4 y el proceso de trabajo
  también. Sin `?lang`: el resultado se guarda sin textos y se localiza al recogerlo (R9).
- **Razón**: FR-010 y FR-011 piden que cada entrada se analice exactamente igual que en su endpoint.
  La lógica ya está en el núcleo, pero el contexto que recibe cada herramienta lo arma hoy cada ruta.
  Dos sitios que arman el mismo contexto acabarían divergiendo (un plazo, un adaptador). Con un solo
  sitio, la prueba de SC-002 comprueba algo que no puede romperse por descuido.
- **Alternativas**: que el proceso de trabajo haga peticiones HTTP a su propia API (cada entrada
  pasaría por la cuota individual y la autenticación, en contra de FR-030, y sumaría latencia);
  copiar el armado del contexto en el proceso de trabajo (dos implementaciones del mismo paso).

## R4. Forma de un lote en el contrato

- **Decisión**: `POST /v1/batches` con
  `{ tool, options?, items: [ … ] }`. Cada elemento de `items` lleva los campos propios de cada
  entrada (`url`, o `a` y `b` en `diff`, o `target` en `tls` y `dns`); `options` lleva los demás
  campos de la herramienta (`mode` y `keep` en `clean`, `options` en `diff`, `scope` en `dns`). La
  entrada efectiva es `{ ...options, ...item }` y se valida con el esquema de petición de esa
  herramienta, el mismo de su endpoint.
  - `tool`, `options` o `items` no válidos (lista vacía, demasiados elementos, herramienta
    desconocida, opciones que no cumplen el esquema) rechazan la petición entera con 400
    `request.invalid` (FR-006).
  - Un elemento que, combinado con `options`, no cumple el esquema no invalida el lote: se guarda
    ya terminado con el error `request.invalid`, sin su entrada (FR-012).
  - El cuerpo admite hasta **2 MiB** (`request.too-large` por encima), frente a los 128 KiB de las
    herramientas. Con 1 000 entradas da unos 2 000 caracteres por URL de media; quien necesite URLs
    más largas manda lotes más pequeños.
- **Razón**: el cliente reutiliza los mismos objetos que ya envía a cada endpoint, y la validación es
  la del contrato publicado (Principio IX), sin esquemas paralelos. Las opciones comunes se indican
  una vez (spec, Edge Cases).
- **Alternativas**: un lote con varias herramientas (lo descartó la aclaración del 2026-11-17); subir
  un fichero CSV (formato nuevo que validar; queda para los informes); un `items` de cadenas sueltas
  (no sirve para `diff`).

## R5. Reparto del trabajo: arrendamiento, reintento y una sola respuesta por entrada

- **Decisión**:
  - El proceso de trabajo reclama entradas `pending`, o `running` con el arrendamiento vencido,
    con `FOR UPDATE SKIP LOCKED`, y las marca `running` con `lease_until = now() + 2 min` y un
    `attempt` más.
  - Al terminar escribe el resultado con `WHERE status = 'running' AND attempt = <el suyo>`: si otro
    proceso la reclamó entretanto, la escritura no afecta a ninguna fila y se descarta.
  - Una entrada que llega a 3 intentos sin resultado se cierra con `internal.error`.
  - Los contadores del lote (`done_count`, `error_count`) se actualizan en la misma transacción que
    el resultado; cuando no queda ninguna pendiente, el lote pasa a `completed` y fija su borrado.
- **Razón**: FR-013 y SC-004 piden que un reinicio no pierda entradas ni duplique resultados. El
  arrendamiento recupera lo que un proceso caído dejó a medias, y la condición sobre `attempt` impide
  que dos procesos escriban la misma entrada. Dos minutos cubren con margen el plazo más largo de
  una herramienta (Security Analysis, 10 s; Redirect Inspector, 5 s por salto).
- **Alternativas**: bloqueo de la fila durante todo el análisis (una transacción abierta por entrada
  durante segundos, y si el proceso cae, PostgreSQL tarda en liberarla); sin reintentos (un reinicio
  convertiría en error entradas que no fallaron).

## R6. Equidad entre lotes y respeto a los sitios de destino

- **Decisión**:
  - **Entre lotes (FR-014)**: el proceso de trabajo atiende los lotes activos por turnos. Cada ronda
    toma el lote servido hace más tiempo (`last_claimed_at`, con `SKIP LOCKED` sobre la fila del
    lote) y reclama de él hasta 4 entradas. Un lote de 1 000 no hace esperar al que llegó después.
  - **Concurrencia**: cada proceso analiza como mucho `BATCH_CONCURRENCY` entradas a la vez (8 por
    defecto). SC-001 y SC-003 se miden con ese valor y se ajusta con la medición.
  - **Por destino (FR-016)**: en las herramientas de red, como mucho 2 entradas a la vez por dominio
    registrable en cada proceso. Una entrada cuyo dominio está ocupado espera su turno sin bloquear a
    las demás.
- **Razón**: con un proceso de trabajo en el VPS, el límite por proceso es el límite real. Con 8 a la
  vez y unos 2 s por análisis (p95 de la 002, T098a), 1 000 entradas de Security Analysis tardan unos
  5 minutos con destinos variados, y 1 000 del mismo dominio, a 2 a la vez, unos 17: las dos dentro
  de los 30 minutos de SC-001.
- **Alternativas**: orden de llegada (un lote grande bloquea a los demás, en contra de FR-014);
  límite por destino compartido entre procesos en Valkey (coordinación que con un solo proceso no
  hace falta; se reconsidera si hay varios).

## R7. Cuota de lotes en el plan

- **Decisión**:
  - `plans.json` gana, por plan, una sección `batch` con `itemsPerDay`, `itemsPerBatch` y
    `concurrentBatches`. El plan `organization` empieza con **10 000**, **1 000** y **3**; `anonymous`
    no la tiene, así que no admite lotes (FR-031). El esquema `plans.schema.json` la valida.
  - Las entradas por día se cuentan en Valkey con el limitador existente, en un grupo nuevo `batch`
    con ventana diaria. Al crear el lote se reservan todas sus entradas de una vez (un incremento de
    N, no N incrementos); si no caben, se rechaza entero con 429 `quota.exceeded` y no se reserva
    nada (FR-032). Las cabeceras `RateLimit-*` de la creación son las de esa cuota.
  - Los lotes simultáneos (`queued` o `running`) se cuentan en PostgreSQL, dentro de la transacción
    de creación y con un bloqueo consultivo por organización, para que dos peticiones a la vez no
    superen el límite. Al superarlo: 429 `quota.exceeded` con `Retry-After: 60`.
  - Cancelar un lote no devuelve las entradas que no llegaron a analizarse.
  - Añadido al implementar (2026-11-17): las demás operaciones (listar, consultar, recoger,
    cancelar, borrar) cuentan en un grupo nuevo `batches` con ventana por hora: 3 600 en
    `organization` y 60 en `anonymous`, que solo pagan los intentos con una clave no válida
    (003, FR-027). El Principio V exige limitar la tasa de todo endpoint público, y sin este grupo
    consultar un lote no tenía límite. No es la cuota de los lotes: crear sigue contando solo
    contra `itemsPerDay`.
- **Razón**: la aclaración del 2026-11-17 separa la cuota de lotes de la individual. Reservar al crear
  cumple que un lote aceptado nunca se detenga a medias por la cuota. El limitador, sus claves y sus
  cabeceras ya existen y valen para cualquier sujeto (Principio IV); solo necesita sumar más de uno.
  El recuento de lotes simultáneos tiene que ser exacto y ya está en PostgreSQL.
- **Alternativas**: contar las entradas del día sumando los lotes en PostgreSQL (un lote borrado
  antes de tiempo dejaría de contar, y borrar daría cuota gratis); devolver las no analizadas al
  cancelar (más estado para un caso poco frecuente; puede añadirse sin cambiar el contrato).

## R8. Consumo que ve el operador

- **Decisión**: cada entrada analizada suma uno a `usage_daily` en el grupo de su herramienta, con la
  clave que creó el lote, como cualquier otro uso (FR-033). Cada lote creado suma uno en un grupo
  `batch`. La CLI gana `batch list`, que muestra los lotes existentes con su organización,
  herramienta, estado, recuentos y fechas, nunca sus entradas ni sus resultados (FR-043).
- **Razón**: el operador decide el plan viendo el consumo por herramienta, venga de donde venga. El
  grupo `batch` dice cuántos lotes hubo, porque la tabla de lotes se vacía cada 24 horas.
- **Lo que FR-043 puede prometer**: ninguna herramienta ni interfaz muestra entradas o resultados al
  operador. Quien administra el servidor tiene, técnicamente, acceso a la base de datos, como a la
  memoria del proceso. `docs/privacidad.md` lo dice así; la spec se precisó en ese sentido (ver
  plan, «Ajuste de la spec»).
- **Alternativas**: cifrar las entradas con una clave que solo conoce el cliente (exigiría al cliente
  enviarla en cada consulta y no protege de quien controla el proceso mientras analiza).

## R9. Recoger los resultados

- **Decisión**:
  - `GET /v1/batches/{id}/results?cursor=<posición>&limit=<n>` devuelve las entradas en orden de
    posición desde `cursor` (0 por defecto), hasta `limit` (100 por defecto, 500 como mucho), con su
    estado. Las terminadas llevan `result` (la respuesta 200 del endpoint) o `error` (su
    `ToolError`); las pendientes, solo la posición y el estado; las de un lote cancelado que no
    llegaron a analizarse, `skipped`. La respuesta trae `nextCursor` mientras queden posiciones.
  - `?lang=es|en` añade los textos al recoger, con `presentation/localize.ts`, como en los
    endpoints. Lo guardado son solo códigos.
- **Razón**: las entradas terminan en cualquier orden. Un cursor por posición con el estado de cada
  una es determinista: el cliente recorre el lote una vez y vuelve a pedir las que seguían
  pendientes. Guardar sin textos mantiene los resultados reproducibles y la regla de que solo la
  presentación importa `packages/i18n`.
- **Alternativas**: devolver solo las terminadas (con terminadas fuera de orden, un cursor por
  posición se saltaría las que acaban después); un único JSON con todo el lote (con 1 000 resultados
  de Security Analysis pasa de varios MiB).

## R10. Conservación y borrado

- **Decisión**:
  - Cada lote tiene `expires_at`. Al crearse vale `created_at + 48 h`: 24 horas como mucho para
    procesarse y 24 de conservación. Al terminar o cancelarse pasa a `finished_at + 24 h`, que
    nunca es posterior. La respuesta muestra siempre ese valor (FR-004).
  - Un lote que sigue sin terminar 24 horas después de crearse se cancela solo.
  - La API borra los lotes vencidos al arrancar y cada 5 minutos, como el borrado del consumo de la
    003 (R6): es idempotente y varias instancias no necesitan coordinarse. SC-005 pide que no quede
    nada una hora después del vencimiento.
  - `DELETE /v1/batches/{id}` borra el lote y, en cascada, sus entradas y resultados. Si el proceso
    de trabajo está analizando una, su escritura posterior no afecta a ninguna fila (R5).
- **Razón**: la spec pide mostrar la fecha de borrado desde la creación; un tope de 48 horas es
  verdad desde el primer momento y solo puede adelantarse. El plazo de procesamiento impide que un
  lote atascado guarde URLs sin límite.

## R11. Errores del contrato

- **Decisión**:
  - Sin `Authorization`: 401 **`auth.missing`**, con `WWW-Authenticate: Bearer`. Es el código que la
    003 dejó reservado (R8) y es el primer endpoint que exige clave. Con una cabecera no válida, 401
    `auth.invalid`, como en el resto de la API.
  - Lote que no existe, que ya se borró o que es de otra organización: 404 **`batch.not-found`**,
    con el mismo cuerpo en los tres casos (FR-025, SC-006).
  - Cancelar un lote ya terminado o cancelado: 409 **`batch.finished`**, con el lote sin cambios.
  - PostgreSQL no responde en una operación de lotes: 503 **`batch.unavailable`** con
    `Retry-After: 30` (FR-045). Las herramientas individuales no dependen de él.
  - Los tres códigos nuevos son del contrato (`packages/contracts/src/errors.ts`). El núcleo no los
    conoce. Como los demás códigos de contrato (`quota.exceeded`, `auth.*`, `request.*`), no llevan
    textos en `packages/i18n`: `?lang` solo localiza los mensajes de las herramientas (003, T012).
- **Razón**: añadir códigos y endpoints es compatible (Principio IV). `auth.unavailable` dice que la
  clave no se pudo comprobar; reutilizarlo para un fallo del almacén de lotes confundiría al cliente,
  que puede tener la clave en la caché de 30 s y aun así no poder leer su lote.

## R12. El SDK y la etiqueta de las operaciones

- **Decisión**: las operaciones de lotes se publican con la etiqueta `batches`, no `tools`. El SDK no
  gana métodos (fuera de alcance), pero sus tipos se generan del contrato, así que tras cambiar
  `openapi.json` hay que ejecutar `pnpm --filter @urlkit/sdk generate`; si no, su prueba de contrato
  falla.
- **Razón**: la prueba de cobertura del SDK (004, T014) exige un método por cada operación `tools`.
  Con otra etiqueta, añadir los lotes al contrato no obliga a escribirlos en el SDK todavía.

## R13. Pruebas

- **Decisión**:
  - Un `BatchStore` en memoria con la misma interfaz que el de PostgreSQL, para las rutas y la lógica
    del proceso de trabajo, como el `KeyStore` de la 003.
  - Integración contra PostgreSQL real (`DATABASE_URL`, obligatoria en CI): migración arriba y abajo,
    reparto con dos procesos a la vez, arrendamiento vencido tras «matar» un proceso a mitad
    (SC-004), turnos entre lotes, cancelación, borrado y conservación (SC-005).
  - Equivalencia (SC-002): para cada una de las diez herramientas, con adaptadores de red falsos, el
    resultado de una entrada coincide con la respuesta del endpoint para la misma entrada.
  - Contrato: las respuestas cumplen el esquema publicado, y los endpoints existentes no cambian.
  - Privacidad: ninguna URL de un lote en logs, trazas ni errores; ninguna fila de un lote vencido.
  - Aislamiento (SC-003, SC-001): un script fuera de CI mide el p95 de las peticiones individuales con
    y sin lotes en marcha y el tiempo de un lote de 1 000 entradas, sobre el perfil `selfhosted`.
