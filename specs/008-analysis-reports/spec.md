# Feature Specification: Versión 3 de URLkit, sexta parte — informes

**Feature Branch**: `008-analysis-reports`

**Created**: 2026-11-26

**Status**: Draft

**Input**: User description: "v3: informes (hoja de ruta del README y de
specs/001-mvp-url-toolkit/spec.md). Las personas con cuenta (006) pueden generar informes a partir de
sus análisis guardados en el historial (007) y de sus lotes (005): resúmenes o documentos que se
pueden descargar o compartir. Es la parte que las specs 005 y 007 dejaron fuera." El alcance procede
también de la constitución (Principio IV: las respuestas declaran la versión de los datos aplicados
«para que un informe almacenado en el futuro siga siendo reproducible»; Principio V: no guardar URLs
salvo petición explícita) y de lo que las specs 005 y 007 dejaron fuera («informes: resúmenes,
exportación a CSV o PDF»; «resúmenes o documentos compartibles generados a partir del historial»).

## Alcance de esta especificación

Cubre **solo los informes descargables**: generar, a partir de análisis que ya existen, un documento
para personas o una tabla para hojas de cálculo, y descargarlo. Hay dos fuentes:

- **El historial** (007): una persona con cuenta genera un informe de sus entradas guardadas, todas o
  las que dejan los filtros, desde la página del historial o desde la API de la cuenta.
- **Un lote** (005): una organización con clave genera, por la API, el informe de un lote terminado
  mientras el lote exista.

Un informe **se genera al pedirlo y no se guarda**: la plataforma no conserva ninguna copia ni crea
enlaces para verlo. Compartirlo es enviar el fichero descargado, cosa que hace la persona.

Quedan fuera, para especificaciones posteriores: enlaces para compartir o ver un informe sin cuenta,
informes guardados o programados, informes de equipo, comparaciones automáticas entre análisis del
mismo enlace, gráficos, plantillas o marcas personalizadas, PDF generado por la plataforma, informes
de lotes desde la web (la web sigue sin lotes) y avisos al terminar un lote. El SDK no gana métodos
de informes en esta parte.

**Lo que no cambia**:

- Generar un informe **nunca vuelve a ejecutar un análisis**: se construye con los resultados que el
  historial o el lote ya tienen.
- Las herramientas, el historial y los lotes funcionan igual para quien no genere informes.
- Una sesión sigue sin valer en las herramientas ni en los lotes, y una clave sigue sin valer en la
  cuenta (006, 007). El informe del historial va con la sesión; el de un lote, con la clave.
- Los lotes siguen borrándose a las 24 horas de terminar (48 como mucho). El informe no alarga ese
  plazo: si el lote ya no existe, no hay informe.

**Orden de entrega**: primero el informe del historial (es el que tiene interfaz y el que pide la
hoja de ruta para personas con cuenta); después, el de los lotes.

## Clarifications

### Session 2026-11-26

- Q: ¿Cómo se comparte un informe con otra persona? → A: Solo descargándolo. El informe se genera al
  pedirlo y se descarga; la persona lo envía ella misma. La plataforma no guarda copia ni publica
  enlaces.
- Q: ¿De qué se generan los informes en esta parte? → A: Del historial, desde la cuenta (web y API
  con sesión), y de un lote terminado, desde la API con clave, mientras el lote exista.
- Q: ¿En qué formato se descarga un informe? → A: Dos formatos: un documento legible para personas
  (una página autocontenida que se lee en el navegador y se imprime o guarda como PDF desde él) y un
  CSV con una fila por análisis.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Informe del historial para enviarlo a alguien (Priority: P1)

Una analista de seguridad lleva semanas guardando en su historial los Security Analysis de enlaces
que le reenvían de su empresa. Su responsable le pide un resumen de lo que ha visto este mes. En la
página del historial filtra por la herramienta y por las fechas del mes, pulsa «Descargar informe»,
elige el documento, y la página le recuerda que el fichero contiene las URLs completas. Lo abre, ve
cuántos enlaces analizó, cuántos tenían hallazgos de severidad alta y la tabla de cada uno, y se lo
envía a su responsable.

**Why this priority**: es el valor de la funcionalidad para las personas con cuenta y la única parte
con interfaz. Sin ella, el historial solo se descarga como datos (007, FR-020).

**Independent Test**: con un historial de prueba conocido, el informe de una selección filtrada
contiene exactamente esas entradas, los totales del resumen coinciden con ellas y el fichero se abre
sin conexión. Tras generarlo, la plataforma no tiene ninguna copia del informe.

**Acceptance Scenarios**:

1. **Given** una persona con sesión e historial, **When** pide el informe con los filtros puestos,
   **Then** descarga un informe con exactamente las entradas que muestra el filtro, y lo indica en el
   propio informe (qué filtros se aplicaron).
2. **Given** el informe en documento, **When** la persona lo abre, **Then** ve primero un resumen
   (cuántas entradas, de qué herramientas y dominios, y los resultados más relevantes de cada
   herramienta) y después una tabla con una fila por entrada.
3. **Given** el informe en CSV, **When** la persona lo abre en una hoja de cálculo, **Then** ve una
   fila por entrada, con columnas estables y los resultados en códigos y en texto.
4. **Given** la confirmación de descarga, **When** la persona la ve, **Then** se le dice que el
   fichero contiene las URLs completas y que quien lo reciba las verá.
5. **Given** la web en un idioma, **When** la persona descarga el informe, **Then** el texto del
   informe está en ese idioma; los códigos son los mismos en los dos.
6. **Given** un historial vacío o un filtro sin resultados, **When** la persona busca la acción,
   **Then** no puede generar un informe vacío y se le dice por qué.

---

### User Story 2 - Informe de un lote por la API (Priority: P2)

La empresa que cada noche analiza en lote los enlaces publicados por sus clientes quiere dejar a su
equipo de soporte, que no programa, una tabla para revisar por la mañana. Cuando el lote termina, su
proceso pide a la API el informe en CSV con la misma clave con la que creó el lote y lo deja en la
carpeta compartida del equipo, junto con el documento para quien prefiera leerlo.

**Why this priority**: es lo que la 005 dejó pendiente para quien integra la API, pero quien usa
lotes ya puede construir su propia tabla con los resultados en JSON.

**Independent Test**: con un lote de prueba terminado, de 20 entradas con resultados y errores, el
CSV tiene 20 filas en el orden de envío, cada una con su resultado o su error, y el resumen cuenta
lo mismo que los resultados del lote. Tras el borrado del lote, pedir su informe responde que no
existe.

**Acceptance Scenarios**:

1. **Given** un lote terminado o cancelado de la organización, **When** su clave pide el informe en
   cualquiera de los dos formatos, **Then** recibe el informe de todas sus entradas, en el orden de
   envío, con su resultado o su error.
2. **Given** un lote que aún se está procesando, **When** se pide su informe, **Then** se rechaza con
   un error declarado que dice que el lote no ha terminado.
3. **Given** un lote cancelado, **When** se pide su informe, **Then** las entradas no analizadas
   aparecen como canceladas, no como errores ni como ausentes.
4. **Given** un lote de otra organización, borrado o caducado, **When** se pide su informe, **Then**
   se responde igual que a un lote inexistente.
5. **Given** un informe de lote, **When** se genera, **Then** el lote no cambia ni su plazo de
   borrado se alarga.

---

### Edge Cases

- **Celdas que empiezan por `=`, `+`, `-`, `@`, tabulador o retorno** (una URL o un título de página
  preparados para ejecutar una fórmula al abrir el CSV): se neutralizan, de modo que ninguna hoja de
  cálculo las interprete como fórmula.
- **Contenido hostil en el documento** (un título de página con HTML, una URL `javascript:`, un
  homógrafo): se muestra como texto, nunca como marcado ni enlace activo; el documento no ejecuta
  scripts ni carga nada de fuera.
- **Resultados que informan de un problema** (destino bloqueado por la protección SSRF, tiempo
  agotado, certificado no válido): aparecen en el informe como lo que son, resultados; en un lote,
  los errores de entrada aparecen con su código.
- **Entradas guardadas con versiones de datos distintas** (el catálogo de reglas cambió entre una y
  otra): cada fila declara las suyas, y el informe dice que mezcla versiones.
- **Códigos de mensaje deprecados** después de guardar: el informe los muestra con su texto, como el
  historial (007).
- **Informe muy grande** (un historial de 10 000 entradas, un lote de 1 000): se genera entero mientras
  no supere el máximo de entradas por informe del plan; si lo supera, se rechaza con un error que dice
  el máximo y cómo acotar la selección, nunca se recorta en silencio.
- **Una entrada se borra del historial mientras se genera su informe**: el informe refleja el
  historial en un único momento; no mezcla estados.
- **La sesión caduca o la clave se revoca** antes de pedir el informe: se rechaza como cualquier otra
  petición de la cuenta o del lote.
- **Organización desactivada**: la persona puede seguir generando informes de su historial (es
  consultar sus datos, como descargarlo en la 007); los lotes de esa organización siguen la regla de
  la 005.
- **Muchas peticiones seguidas**: se limitan por cuenta y por organización, sin afectar a las
  herramientas.
- **El documento impreso**: se lee en A4 y en carta, en blanco y negro, sin cortar columnas.

## Requirements *(mandatory)*

### Functional Requirements

**Generar**

- **FR-001**: Una persona con sesión MUST poder generar un informe de su historial: de todas sus
  entradas o de las que dejan los filtros de la 007 (herramienta, dominio registrable, fechas).
- **FR-002**: Una organización MUST poder generar, con una de sus claves, el informe de un lote suyo
  terminado o cancelado, mientras el lote exista. El informe de un lote en curso MUST rechazarse con
  un error declarado.
- **FR-003**: Generar un informe MUST NOT volver a ejecutar ningún análisis ni modificar el historial
  o el lote; se construye solo con los resultados guardados (Principio VIII).
- **FR-004**: Generar un informe MUST NOT alargar el plazo de borrado de un lote (005, FR-040).
- **FR-005**: Un informe vacío MUST NOT generarse: si la selección no tiene entradas, la petición
  MUST rechazarse con un error declarado.
- **FR-006**: Cada informe MUST tener un máximo de entradas fijado en los datos versionados del plan.
  Si la selección lo supera, la petición MUST rechazarse con un error que declare el máximo; un
  informe MUST NOT recortarse en silencio.
- **FR-007**: Generar informes MUST tener un límite de uso por cuenta y por organización, separado de
  los de las herramientas, del historial y de los lotes.

**Contenido**

- **FR-010**: Todo informe MUST declarar: su fuente (historial o lote, y en el lote su
  identificador), la selección aplicada (filtros o lote completo), la fecha de generación, el número
  de entradas, la versión del formato del informe y las versiones de datos de los resultados que
  contiene (Principio IV).
- **FR-011**: Todo informe MUST incluir un resumen con, como mínimo, el número de entradas por
  herramienta y por dominio registrable, y por herramienta sus resultados más relevantes (p. ej.,
  hallazgos por severidad en Security Analysis, el destino final en Redirect Inspector, parámetros
  eliminados en Smart Cleaner). Qué resume cada una de las diez herramientas se fija en el plan.
- **FR-012**: Todo informe MUST incluir una fila por entrada, en el orden de la fuente (el del
  historial, de la más reciente a la más antigua; el del lote, el de envío), con la URL de entrada, la
  herramienta, la fecha, su resultado resumido o su error, y sus versiones de datos.
- **FR-013**: Los totales del resumen MUST coincidir con las filas del mismo informe.
- **FR-014**: Un informe MUST contener solo lo que ya contienen sus entradas; MUST NOT añadir datos
  de la persona, de la organización ni de la petición (ni IP, ni navegador, ni correo de la cuenta).

**Formatos**

- **FR-020**: El documento MUST ser un único fichero autocontenido que se abre sin conexión en un
  navegador actual, se lee bien impreso o guardado como PDF desde el navegador, y no ejecuta scripts
  ni carga recursos externos.
- **FR-021**: El documento MUST mostrar escapado todo el contenido de los resultados; los esquemas
  peligrosos MUST NOT convertirse en enlaces activos (Principio V).
- **FR-022**: El documento MUST estar en el idioma que se pida (español o inglés) y cumplir WCAG 2.2
  AA; los códigos de los resultados MUST ser los mismos en los dos idiomas.
- **FR-023**: El CSV MUST tener una fila de cabecera con nombres de columna estables y documentados,
  una fila por entrada, los resultados en códigos y, además, en texto del idioma pedido. Sus columnas
  son contrato público: añadir una es compatible; quitar o cambiar el significado de una existente
  MUST seguir la deprecación del contrato (Principio X).
- **FR-024**: Toda celda del CSV que una hoja de cálculo pueda interpretar como fórmula MUST
  neutralizarse.
- **FR-025**: Los dos formatos MUST describir las mismas entradas con los mismos datos.

**Privacidad y separación**

- **FR-030**: Un informe MUST NOT guardarse en la plataforma: se genera y se entrega en la misma
  petición, y MUST NOT quedar copia en ningún almacenamiento, caché ni cola.
- **FR-031**: Antes de descargar un informe del historial, la web MUST decir que el fichero contiene
  las URLs completas y que quien lo reciba las verá.
- **FR-032**: El informe del historial MUST estar disponible solo con la sesión de su cuenta, por la
  web y por la API de la cuenta (Principio IV). Las claves MUST NOT dar acceso a él.
- **FR-033**: El informe de un lote MUST estar disponible solo con una clave de la organización dueña
  del lote; un lote ajeno MUST responder como inexistente.
- **FR-034**: Las URLs, los resultados y el contenido de los informes MUST NOT aparecer en logs,
  trazas, métricas ni informes de error, con la regla vigente: como mucho el dominio registrable en
  las trazas.
- **FR-035**: El núcleo de herramientas MUST NOT conocer los informes, el historial, las cuentas ni
  las sesiones (Principios IV y VIII).
- **FR-036**: `docs/privacidad.md` MUST describir que los informes no se guardan, qué contienen y que
  el fichero lleva las URLs completas, antes de abrir los informes al público.

**Interfaz**

- **FR-040**: La acción de descargar un informe MUST estar en la página del historial, junto a sus
  filtros, y dejar elegir el formato.
- **FR-041**: La acción y su confirmación MUST seguir el sistema de diseño, estar en español e
  inglés, cumplir WCAG 2.2 AA y funcionar con teclado y desde 320 px (Principio III).

### Key Entities

- **Informe**: un documento o un CSV generado al pedirlo a partir de una fuente y una selección. Tiene
  su fuente, la selección, la fecha de generación, la versión de su formato, un resumen y una fila
  por entrada. No se guarda.
- **Fuente**: el historial de una cuenta (007), con sus filtros, o un lote de una organización (005).
  El informe no la cambia.
- **Plan** (de la 003): gana el máximo de entradas por informe y el límite de informes generados.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Una persona con sesión descarga el informe de su historial filtrado con como mucho tres
  acciones desde la página del historial (descargar informe, elegir formato, confirmar).
- **SC-002**: El informe de un historial de 1 000 entradas o de un lote de 1 000 entradas se descarga
  en menos de 5 segundos en el 95 % de las peticiones.
- **SC-003**: En el 100 % de los informes de un conjunto de prueba con las diez herramientas, el
  resumen, las filas del documento y las del CSV coinciden entre sí y con la fuente.
- **SC-004**: Cero copias de un informe en cualquier almacenamiento de la plataforma después de
  generarlo, y cero cambios en el historial o en el lote, verificado por una prueba automática.
- **SC-005**: El 100 % de un conjunto de vectores hostiles (fórmulas en el CSV, HTML y scripts en
  títulos, esquemas `javascript:` y `data:`, homógrafos) se muestra como texto inerte en los dos
  formatos.
- **SC-006**: Cero URLs, resultados o contenido de informes en logs, trazas e informes de error,
  verificado por pruebas automáticas.
- **SC-007**: Al menos 9 de cada 10 participantes sin perfil técnico, ante el documento de un informe
  de 20 entradas, dicen en menos de 1 minuto y sin ayuda cuántas entradas tienen hallazgos de severidad
  alta y cuál es una de ellas.
- **SC-008**: El 100 % de las pruebas de contrato, de extremo a extremo y de privacidad existentes de
  las herramientas, las cuentas, el historial y los lotes pasan sin cambios; la página del historial
  cumple el presupuesto de JavaScript por página y las auditorías de accesibilidad, y el documento
  pasa las auditorías de accesibilidad automáticas.

## Assumptions

- **Depende de la 005, la 006 y la 007**: usa sus lotes, cuentas, sesiones e historial tal como están,
  sin cambiar sus contratos.
- **Por qué no se guarda**: al no conservar copia, el informe no crea una tercera tabla con URLs ni
  nuevos plazos de borrado; lo que contiene ya está en el historial (hasta que la persona lo borra) o
  en el lote (24–48 horas).
- **Compartir es cosa de la persona**: la plataforma no envía informes por correo ni crea enlaces. Lo
  que pase con el fichero una vez descargado queda fuera de su control, y la confirmación lo dice
  (FR-031).
- **PDF**: el documento se guarda como PDF desde el navegador. La plataforma no genera PDF, para no
  añadir esa dependencia al servidor (Principio VII).
- **Límites por defecto**: el máximo de entradas por informe es el máximo del historial o del lote del
  plan (1 000 en el plan de prueba), y 30 informes por hora por cuenta o por organización. Se fijan en
  el plan de implementación y pueden ajustarse, porque son datos versionados.
- **Idioma**: el informe del historial sale en el idioma de la web; el de un lote, en el que se pida
  (`lang`), en inglés si no se pide. Los códigos están siempre (como en la API, `?lang` añade texto,
  no lo sustituye).
- **Selección del historial**: los mismos filtros que la lista de la 007; no se eligen entradas una a
  una en esta parte.
- **Lotes desde la web**: la web sigue sin lotes, así que el informe de un lote solo se pide por la
  API.
- **Despliegue**: esta parte se valida primero en local; su despliegue va con el resto de la
  plataforma (001/T111–T114).
