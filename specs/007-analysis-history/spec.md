# Feature Specification: Versión 3 de URLkit, quinta parte — historial personal

**Feature Branch**: `007-analysis-history`

**Created**: 2026-11-24

**Status**: Draft

**Input**: User description: "v3: historial personal opcional con cuenta (hoja de ruta del README y
de specs/001-mvp-url-toolkit/spec.md). Las personas con cuenta (006) pueden guardar, de forma
opcional, los análisis que hacen para volver a consultarlos." El alcance procede también de la
constitución (Principio V: guardar URLs solo si la persona lo pide explícitamente, «p. ej.,
historial guardado»; Principio IV: un informe almacenado debe seguir siendo reproducible) y de
`docs/privacidad.md` («guardar algo será opcional y explícito»).

## Alcance de esta especificación

Cubre **solo el historial personal**: que una persona con cuenta guarde, análisis a análisis, el
resultado de cualquiera de las diez herramientas en la web, y después lo consulte, lo vuelva a
abrir, lo descargue y lo borre desde su cuenta.

Quedan fuera, para especificaciones posteriores: informes (resúmenes o documentos compartibles
generados a partir del historial), guardar desde la API con una clave o desde los lotes,
compartir entradas con otras personas, historial de equipo, guardado automático, etiquetas o
notas, y avisos o comparaciones automáticas entre análisis del mismo enlace. El SDK no gana
métodos de historial en esta parte.

**Lo que no cambia**:

- Las diez herramientas siguen funcionando **sin cuenta** y, con sesión, **igual que sin ella**
  mientras la persona no pulse «Guardar». Sin esa acción no se guarda nada ni sale ningún
  identificador de la página.
- Las cuatro herramientas locales siguen sin llamar a la API para analizar. Guardar un resultado
  suyo es la única vez que su URL llega al servidor, y solo porque la persona lo pide.
- La API de las herramientas se sigue usando sin cuenta o con clave, como definen la 001 y la 003.
  Una clave no da acceso al historial, y una sesión sigue sin valer en las herramientas (006).

**Orden de entrega**: primero guardar y ver la lista (sin eso no hay nada que consultar); después,
abrir una entrada y volver a analizar; por último, buscar, descargar y borrar.

**Relación con la 006**: esta parte precisa FR-052 y SC-003 de la 006. Las páginas de las
herramientas siguen sin cookies ni identificadores, con una única excepción: la acción explícita
de guardar envía la sesión, solo a la cuenta y solo en esa petición (FR-002, FR-050). La 006 se
actualiza en el mismo cambio que esta especificación entre en el plan.

## Clarifications

### Session 2026-11-24

- Q: ¿Cómo se guarda un análisis en el historial? → A: Con un botón en cada resultado. La sesión
  solo sale de la página al pulsarlo; no hay guardado automático.
- Q: ¿Cuánto tiempo se conserva un análisis guardado? → A: Hasta que la persona lo borra, borra la
  cuenta o la cuenta se borra por inactividad (006, FR-042). No hay caducidad por entrada; el plan
  fija un máximo de entradas.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Guardar un análisis y verlo en la cuenta (Priority: P1)

Un analista de seguridad recibe un enlace sospechoso, lo pasa por Security Analysis y quiere
conservar lo que vio hoy, porque el sitio puede cambiar mañana. Con la sesión abierta, pulsa
«Guardar en el historial» bajo el resultado; la página le recuerda que se guardará la URL
completa, confirma, y la entrada aparece en su cuenta con la fecha y la herramienta.

**Why this priority**: es el valor de la funcionalidad. Sin guardar no hay historial que consultar.

**Independent Test**: con una cuenta de prueba, se analiza una URL en cada una de las diez
herramientas, se guarda cada resultado y la cuenta lista las diez entradas, de la más reciente a la
más antigua. Mientras no se pulsa «Guardar», las páginas no envían la sesión en ninguna petición.

**Acceptance Scenarios**:

1. **Given** una persona con sesión y un resultado en pantalla, **When** pulsa «Guardar en el
   historial» y confirma, **Then** la entrada queda guardada y la página lo indica sin perder el
   resultado.
2. **Given** una persona con sesión, **When** analiza sin pulsar «Guardar», **Then** no se guarda
   nada y ninguna petición de la página lleva la sesión ni otro identificador.
3. **Given** una persona sin sesión, **When** ve un resultado, **Then** la página no ofrece guardar
   o, si lo ofrece, explica que hace falta una cuenta sin interrumpir la tarea ni pedir que la cree.
4. **Given** una herramienta local (Smart Cleaner, URL Parser, URL Diff o Explain URL), **When** la
   persona guarda su resultado, **Then** antes de confirmar se le avisa de que la URL se enviará y
   guardará en el servidor, cosa que no ocurre al usar la herramienta.
5. **Given** un historial lleno, **When** la persona intenta guardar otra entrada, **Then** se le
   dice que ha llegado al máximo de su plan y que borre alguna antes; no se borra nada por ella.

---

### User Story 2 - Volver a consultar un análisis guardado (Priority: P2)

Semanas después, el analista abre su historial, elige la entrada y ve el resultado tal como era el
día que lo guardó, con la fecha y las versiones de reglas y comprobaciones aplicadas. Para saber si
algo ha cambiado, pulsa «Volver a analizar» y la herramienta se abre con la misma URL y las mismas
opciones.

**Why this priority**: es la razón de guardar, pero depende de la historia 1.

**Independent Test**: se guarda un resultado, se cambia después la versión del catálogo de reglas
en el entorno de prueba, y la entrada se sigue mostrando idéntica a la original, con su versión.
«Volver a analizar» abre la herramienta con la URL sin enviarla al servidor al abrirla.

**Acceptance Scenarios**:

1. **Given** una entrada guardada, **When** la persona la abre, **Then** ve el resultado como se
   mostró al guardarlo, con la fecha, la herramienta, las opciones usadas y las versiones aplicadas.
2. **Given** una entrada guardada en un idioma, **When** la persona la abre con la web en el otro,
   **Then** el resultado se muestra en el idioma actual.
3. **Given** una entrada, **When** pulsa «Volver a analizar», **Then** se abre la herramienta con la
   misma URL y opciones, y el análisis nuevo no sustituye a la entrada guardada.
4. **Given** una entrada cuya URL contiene caracteres de riesgo (un esquema `javascript:`, un
   homógrafo), **When** se muestra, **Then** se ve como texto, nunca como un enlace activo, igual que
   en la herramienta.

---

### User Story 3 - Buscar, descargar y borrar (Priority: P3)

Con cientos de entradas, el analista filtra por herramienta y por dominio para encontrar lo que
guardó de un sitio. Antes de dejar la empresa descarga todo su historial en un fichero y después lo
borra entero. Otro día borra una sola entrada que guardó por error.

**Why this priority**: completa el control de la persona sobre sus datos, pero guardar y consultar
ya son útiles sin ello.

**Independent Test**: con un historial de prueba conocido, los filtros devuelven exactamente las
entradas esperadas; el fichero descargado contiene todas las entradas; tras borrar una entrada o
todas, sus URLs ya no están en ningún almacenamiento activo de la plataforma.

**Acceptance Scenarios**:

1. **Given** un historial con entradas de varias herramientas y dominios, **When** la persona filtra
   por herramienta, por dominio o por fechas, **Then** ve solo las entradas que cumplen el filtro.
2. **Given** un historial, **When** la persona lo descarga, **Then** recibe un fichero legible por
   máquina con todas sus entradas, cada una con su resultado, sus opciones y sus versiones.
3. **Given** una entrada, **When** la persona la borra, **Then** desaparece al momento de la lista y
   de todo almacenamiento activo.
4. **Given** un historial, **When** la persona pide borrarlo entero y lo confirma, **Then**
   desaparecen todas sus entradas y la cuenta sigue existiendo.
5. **Given** una cuenta con historial, **When** se borra la cuenta, a petición o por inactividad,
   **Then** su historial se borra con ella (006, FR-040 y FR-042).

---

### Edge Cases

- **La sesión caducó entre el análisis y «Guardar»**: no se guarda nada; la página indica que hay que
  entrar de nuevo y el resultado sigue en pantalla para guardarlo después.
- **Resultados que informan de un problema** (destino bloqueado por la protección SSRF, tiempo
  agotado en una comprobación, certificado no válido): se pueden guardar, porque son resultados.
  Los errores de entrada (una URL que no se puede analizar) no generan resultado y no se guardan.
- **La misma URL guardada varias veces**: cada vez es una entrada distinta, porque cada una es una
  foto de un momento.
- **Códigos de mensaje deprecados** después de guardar: la entrada se sigue mostrando con su texto;
  un código publicado no desaparece sin deprecación (Principio X).
- **URL muy larga o resultado muy grande** (Security Analysis con muchas redirecciones): se guarda
  entero mientras no supere el tamaño máximo por entrada; si lo supera, se rechaza con un error
  claro, nunca se guarda recortado en silencio.
- **Organización desactivada por el operador**: la persona puede ver, descargar y borrar su
  historial, pero no guardar entradas nuevas.
- **Dos pestañas guardando a la vez** cerca del máximo: el máximo se respeta; una de las dos recibe el
  aviso de historial lleno.
- **Cambio de correo de la cuenta** (006, FR-007): el historial no cambia.
- **Doble clic en «Guardar»**: se guarda una sola entrada.
- **Cuentas desactivadas** (sin servicio de correo o sin base de datos fuera de producción, 006): el
  botón aparece, como el enlace a la cuenta, pero al confirmar la página dice que el historial no
  está disponible; las herramientas funcionan como siempre. (Precisado en el plan, research R2: la
  web es estática y no sabe si la API tiene cuentas.)
- **Muchas peticiones de guardado seguidas**: se limitan por cuenta, sin afectar a las herramientas.

## Requirements *(mandatory)*

### Functional Requirements

**Guardar**

- **FR-001**: Una persona con sesión MUST poder guardar en su historial el resultado de cualquiera de
  las diez herramientas en la web, con una acción explícita sobre ese resultado y una confirmación
  que diga que se guardará la URL completa.
- **FR-002**: Las páginas de las herramientas MUST NOT enviar la sesión ni ningún otro identificador
  salvo en la petición de guardar que la persona acaba de confirmar, y esa petición MUST ir solo a la
  cuenta, nunca a la API de las herramientas. Ningún resultado MUST guardarse sin esa acción: no hay
  guardado automático.
- **FR-003**: Para las herramientas locales, la confirmación MUST decir además que la URL saldrá del
  navegador, cosa que la herramienta no hace al usarla.
- **FR-004**: Cada entrada MUST guardar la herramienta, la URL de entrada, las opciones usadas, el
  resultado tal como lo devolvió la herramienta (sus códigos y parámetros, no el texto mostrado), las
  versiones de datos que declare el resultado (como `catalogVersion`) y la fecha de guardado.
- **FR-005**: Se MUST poder guardar cualquier resultado que la herramienta muestre, también los que
  informan de un problema del enlace; los errores de entrada no se guardan.
- **FR-006**: Cada historial MUST tener un máximo de entradas y cada entrada un tamaño máximo,
  fijados en los datos versionados del plan. Al llegar al máximo, guardar MUST rechazarse con un
  error declarado, y la plataforma MUST NOT borrar entradas por su cuenta.
- **FR-007**: Guardar MUST tener un límite de uso por cuenta, separado de los de las herramientas.
- **FR-008**: Una organización desactivada MUST NOT poder guardar entradas nuevas; su cuenta MUST
  poder seguir consultando, descargando y borrando el historial.

**Consultar**

- **FR-010**: La persona MUST poder ver su historial en la cuenta, de la entrada más reciente a la más
  antigua, con la herramienta, el dominio registrable, la fecha y un resumen de cada una.
- **FR-011**: Al abrir una entrada, la persona MUST ver el resultado como se mostró al guardarlo, en
  el idioma actual de la web, junto con la fecha, las opciones y las versiones aplicadas. Mostrar una
  entrada MUST NOT volver a ejecutar el análisis.
- **FR-012**: Una entrada MUST ofrecer «Volver a analizar», que abre la herramienta con la misma URL y
  opciones sin enviar la URL al servidor al abrirla (como los enlaces compartibles de la 001) y sin
  modificar la entrada.
- **FR-013**: La persona MUST poder filtrar el historial por herramienta, por dominio registrable y
  por intervalo de fechas.
- **FR-014**: El contenido de las entradas MUST mostrarse escapado; los esquemas peligrosos MUST NOT
  convertirse en enlaces activos (Principio V).
- **FR-015**: El historial MUST estar disponible por la API de la cuenta, con la misma sesión que la
  web (Principio IV, como la gestión de claves de la 006). Las claves de API MUST NOT dar acceso a él.

**Descargar y borrar**

- **FR-020**: La persona MUST poder descargar todo su historial en un fichero legible por máquina,
  con todos los datos de FR-004 de cada entrada.
- **FR-021**: La persona MUST poder borrar una entrada, o todo el historial con una confirmación
  explícita. Lo borrado MUST desaparecer al momento de todo almacenamiento activo.
- **FR-022**: Borrar la cuenta, a petición o por inactividad, MUST borrar su historial con ella
  (006, FR-040 y FR-042).
- **FR-023**: Las copias de seguridad que incluyan el historial MUST conservarse como mucho 30 días,
  como las de las cuentas, para que lo borrado desaparezca también de ellas en ese plazo.

**Privacidad y separación**

- **FR-030**: El historial MUST pertenecer a la cuenta y solo su dueña MUST poder verlo. La
  herramienta de administración del operador MUST NOT mostrar el contenido de las entradas; como
  mucho, cuántas tiene cada cuenta.
- **FR-031**: Las URLs, los resultados y las opciones del historial MUST NOT aparecer en logs,
  trazas, métricas ni informes de error, con la regla vigente: como mucho el dominio registrable en
  las trazas.
- **FR-032**: Guardar MUST NOT cambiar el análisis: el resultado guardado es el que la herramienta ya
  produjo; el núcleo de herramientas MUST NOT conocer el historial, las cuentas ni las sesiones
  (Principios IV y VIII).
- **FR-033**: `docs/privacidad.md` MUST describir qué se guarda en el historial, durante cuánto
  tiempo, quién lo ve, cómo se descarga y cómo se borra, y actualizar «Qué no se guarda nunca» y la
  comprobación de cabeceras con la excepción de FR-002, antes de abrir el historial al público.
- **FR-034**: Ninguna entrada MUST guardar datos de la persona más allá de lo que ella envió a la
  herramienta: ni su IP, ni su navegador, ni nada de la petición de guardar.

**Interfaz**

- **FR-040**: La acción de guardar y las páginas del historial MUST seguir el sistema de diseño,
  estar en español e inglés, cumplir WCAG 2.2 AA, funcionar con teclado y desde 320 px (Principio
  III).
- **FR-041**: La acción de guardar MUST NOT ocultar ni retrasar el resultado, ni mostrarse como
  ventana emergente sin que la persona la pida (Principio III).

### Key Entities

- **Entrada del historial**: un resultado guardado. Tiene la herramienta, la URL de entrada, las
  opciones, el resultado en códigos y parámetros, las versiones de datos aplicadas, el dominio
  registrable (para filtrar) y la fecha. Pertenece a una cuenta y no cambia después de guardarse.
- **Cuenta** (de la 006): gana su historial, que se borra con ella.
- **Plan** (de la 003): gana el máximo de entradas por historial, el tamaño máximo por entrada y el
  límite de guardados.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Una persona con sesión guarda un resultado con como mucho dos acciones (guardar y
  confirmar) desde que lo ve, en cualquiera de las diez herramientas.
- **SC-002**: Cero peticiones con la sesión u otro identificador desde las páginas de las
  herramientas, salvo la de guardar confirmada, verificado por pruebas automáticas con sesión y sin
  ella.
- **SC-003**: El 100 % de las entradas de una prueba con las diez herramientas se muestran con el
  mismo resultado, opciones y versiones que tenían al guardarse, también después de cambiar la
  versión del catálogo de reglas.
- **SC-004**: Tras borrar una entrada, todo el historial o la cuenta, la URL no aparece en ningún
  almacenamiento activo de la plataforma, verificado por una prueba automática.
- **SC-005**: Cero URLs, resultados u opciones del historial en logs, trazas e informes de error,
  verificado por pruebas automáticas.
- **SC-006**: El 100 % de las pruebas de contrato, de extremo a extremo y de privacidad existentes de
  las herramientas y de las cuentas pasan sin cambios, salvo las de la 006 que esta parte precisa.
- **SC-007**: Al menos 9 de cada 10 participantes encuentran un análisis guardado entre al menos 20
  entradas y lo vuelven a abrir en menos de 1 minuto, sin ayuda.
- **SC-008**: Las páginas de las herramientas, con la acción de guardar, y las del historial cumplen
  el presupuesto de JavaScript por página y las auditorías de accesibilidad automáticas del resto de
  la web.

## Assumptions

- **Depende de la 006**: el historial usa sus cuentas, sesiones y borrado, y precisa su FR-052 y
  SC-003 (ver «Relación con la 006»).
- **Solo desde la web**: guardar desde la API con una clave o guardar los resultados de los lotes
  queda fuera; quien integra la API puede guardar sus propios resultados. Consultar y borrar sí están
  en la API de la cuenta (FR-015).
- **Límites por defecto**: 1 000 entradas por historial y 256 KB por entrada en el plan de prueba, y
  60 guardados por hora. Se fijan en el plan de implementación y pueden ajustarse, porque son datos
  versionados.
- **El resultado guardado lo produce la herramienta** y la página lo envía tal como lo recibió o
  calculó; la plataforma valida su forma contra el contrato de esa herramienta, pero no lo vuelve a
  calcular ni puede garantizar que la persona no lo haya alterado en su propio navegador. Es un
  archivo personal, no una certificación.
- **Cifrado**: cómo se protege el historial en reposo se decide en el plan; esta parte no exige
  cifrado de extremo a extremo, porque la plataforma tiene que poder mostrar las entradas.
- **Copias de seguridad**: el historial va en las copias, como las cuentas, con su plazo máximo de 30
  días (FR-023); a diferencia de los lotes, que se excluyen porque duran como mucho 48 horas.
- **Descarga**: un único fichero con todo el historial, en un formato legible por máquina que fija el
  plan; no hay importación en esta parte.
- **Despliegue**: esta parte se valida primero en local; su despliegue va con el resto de la
  plataforma (001/T111–T114).
