# Feature Specification: Versión 3 de URLkit, octava parte — reputación de enlaces

**Feature Branch**: `010-url-reputation`

**Created**: 2026-11-27

**Status**: Draft

**Input**: User description: "v3: integración con servicios de reputación (hoja de ruta del README y
de specs/001-mvp-url-toolkit/spec.md, «Versión 3 — plataforma»). Es el único punto de la hoja de ruta
de la v3 que ninguna spec trata todavía; 002 (Security Analysis), 003, 005 y 006 lo dejaron fuera de
alcance de forma explícita." El alcance procede también de la 002: Security Analysis no da veredicto
porque «sin servicios de reputación (v3), decir "seguro" podría inducir a error» (User Story 5) y
declara hoy que no consulta listas de reputación (FR-063, código `security.not-checked.reputation`).

## Alcance de esta especificación

Cubre **solo la consulta de listas de reputación de terceros** (listas de sitios de phishing, malware
y estafas que mantienen otras organizaciones) para un enlace: saber si el enlace, alguno de los saltos
de su cadena de redirecciones o su dominio aparecen en ellas, en qué lista, por qué categoría y con
qué fecha de actualización de la lista.

**Dónde aparece** (Clarifications): en los dos sitios. Es una **herramienta nueva, URL Reputation**
(la undécima, con su página y su endpoint), y sus coincidencias entran además como hallazgos en
**Security Analysis**, que deja de declarar que no consulta reputación cuando las listas se han
podido consultar.

Quedan fuera, para especificaciones posteriores: una reputación propia de URLkit (puntuaciones,
aprendizaje o listas elaboradas por el producto), denunciar enlaces a las listas desde URLkit,
avisos cuando un enlace guardado pasa a estar listado, comprobar de nuevo el historial (007) o
lotes ya terminados (005), el análisis del contenido de la página y las capturas de pantalla.

**Lo que no cambia**:

- Las herramientas siguen siendo **gratuitas, sin cuenta y sin publicidad**, con límites por
  visitante anónimo; las claves y los planes (003, 009) solo amplían los límites.
- **Sigue sin haber nota ni veredicto global** (002, FR-064). Que un enlace no aparezca en ninguna
  lista no lo convierte en «seguro», y el producto nunca lo dice así.
- Las cuatro herramientas que se ejecutan en el navegador (Smart Cleaner, URL Parser, URL Diff y
  Explain URL) siguen sin llamar a la API ni a terceros (001, FR-006).
- La versión de la API no cambia: lo nuevo es una ampliación compatible de `/v1`.

**Orden de entrega**: primero consultar un enlace y su dominio (sin eso no hay nada que mostrar);
después, incluir la cadena de redirecciones; luego, llevar las coincidencias a Security Analysis; por
último, su uso por la API, los lotes y el historial.

## Clarifications

### Session 2026-11-27

- Q: ¿Dónde aparece la reputación? → A: En los dos sitios: una herramienta nueva con página y endpoint
  propios, y sus coincidencias como hallazgos dentro de Security Analysis.
- Q: ¿Qué puede salir del servidor hacia un servicio de reputación de terceros? → A: Nada que permita
  al tercero saber qué enlace o qué dominio se comprobó. Las listas se consultan sobre una copia local
  o, si el servicio lo admite, enviando solo prefijos cortos de huellas que comparten muchas URLs.
- Q: ¿Qué listas se consultan y con qué coste? → A: Solo fuentes gratuitas cuya licencia permita el
  uso en un producto con planes de pago. Ningún servicio de pago en esta parte.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Saber si un enlace está en una lista de phishing o malware (Priority: P1)

Una persona sin perfil técnico recibe por mensaje un enlace que dice ser de su banco. Ya sabe usar
Explain URL, pero quiere saber si alguien ha denunciado ese enlace. Lo pega y ve, en lenguaje claro,
si aparece en alguna de las listas consultadas, en cuál, por qué motivo (phishing, malware, estafa) y
cuándo se actualizó la lista. Si no aparece, ve que no está en esas listas y que eso no garantiza que
sea seguro, con lo que sí y lo que no se ha comprobado.

**Why this priority**: es el valor de la funcionalidad y lo que la 002 echó en falta: la señal que una
persona no técnica más entiende («está denunciado como phishing») y que ninguna de las diez
herramientas da hoy.

**Independent Test**: comprobar un enlace de prueba que las listas publican para pruebas (o uno
presente en la lista de prueba del entorno) y otro que no aparece; el primero se muestra como listado
con su lista, categoría y fecha, y el segundo como no listado con su aviso de alcance.

**Acceptance Scenarios**:

1. **Given** un enlace presente en una lista consultada, **When** se comprueba, **Then** se muestra
   como hallazgo de gravedad alta, con el nombre de la lista, la categoría que da la lista y la fecha
   de actualización de los datos consultados.
2. **Given** un enlace que no aparece en ninguna lista, **When** se comprueba, **Then** se dice que no
   aparece en las listas consultadas, se nombran esas listas y se explica que eso no garantiza que sea
   seguro.
3. **Given** un enlace cuyo dominio registrable está listado pero cuya URL exacta no, **When** se
   comprueba, **Then** se distingue «el dominio está listado» de «esta URL está listada».
4. **Given** que una lista no responde o agota su tiempo, **When** se muestra el resultado, **Then**
   aparece lo de las demás y se dice qué lista no se pudo consultar; esa lista nunca cuenta como «no
   listado».
5. **Given** un enlace con destino interno o privado, o una entrada que no es una URL `http`/`https`,
   **When** se comprueba, **Then** se rechaza con el mismo error que ya usan las herramientas de red.
6. **Given** una persona que supera el límite gratuito, **When** intenta otra comprobación, **Then** se
   le informa del límite y de cuándo podrá volver, sin bloquear las demás herramientas.

---

### User Story 2 - Comprobar también adónde lleva el enlace (Priority: P2)

Los enlaces de phishing suelen pasar por un acortador o una redirección antes de llegar al destino
real, y las listas suelen recoger el destino, no el enlace que la persona recibió. La persona pega el
enlace acortado y ve la reputación de cada salto de la cadena, con el destino final destacado.

**Why this priority**: sin ella, un acortador limpio esconde un destino listado, que es el caso más
frecuente del phishing por mensaje. Depende de la historia 1 y reutiliza las reglas de seguimiento de
Redirect Inspector.

**Independent Test**: comprobar un enlace de prueba que redirige a un destino de prueba listado; el
salto listado aparece como tal, y el enlace inicial como no listado.

**Acceptance Scenarios**:

1. **Given** un enlace que redirige, **When** se comprueba, **Then** se siguen las redirecciones con
   las mismas reglas y límites que Redirect Inspector, y se muestra la reputación de cada salto,
   indicando cuál está listado.
2. **Given** una cadena que se interrumpe (bloqueo de seguridad, tiempo agotado, bucle), **When** se
   muestra, **Then** se da la reputación de los saltos alcanzados y se explica dónde y por qué se
   interrumpió.
3. **Given** un salto con destino interno o privado, **When** se alcanza, **Then** se bloquea como en
   Redirect Inspector y no se consulta su reputación.

---

### User Story 3 - Ver la reputación dentro de Security Analysis (Priority: P3)

La persona que ya usa Security Analysis para revisar un enlace ve ahora, entre los demás hallazgos y
ordenadas por gravedad, las coincidencias en listas de reputación, con un enlace a URL Reputation para
el detalle. El apartado «Qué no se ha comprobado» deja de nombrar la reputación cuando las listas se
han podido consultar.

**Why this priority**: es lo que la 002 dejó pendiente y donde las personas no técnicas ya buscan una
revisión completa; reutiliza la comprobación de las historias 1 y 2.

**Independent Test**: analizar en Security Analysis un enlace de prueba listado; la coincidencia
aparece como hallazgo de gravedad alta, enlazada a URL Reputation, y el alcance ya no dice que no se
consulta reputación. Con las listas desactivadas, el resultado es el de hoy.

**Acceptance Scenarios**:

1. **Given** un enlace listado, **When** se analiza en Security Analysis, **Then** la coincidencia
   aparece entre los hallazgos, ordenada por gravedad, con su lista, su categoría y un enlace a URL
   Reputation.
2. **Given** las listas consultadas con éxito, **When** se muestra el alcance, **Then** la reputación
   aparece entre lo comprobado, con las listas consultadas, y no entre lo no comprobado.
3. **Given** que ninguna lista se pudo consultar o la funcionalidad está desactivada, **When** se
   muestra el resultado, **Then** la reputación sigue apareciendo como no comprobada, con su motivo,
   igual que hoy.
4. **Given** un análisis de Security Analysis, **When** incluye la reputación, **Then** sigue contando
   como un único uso de su límite (002, FR-065) y sigue sin dar nota ni veredicto global.

---

### User Story 4 - Usarlo desde la API, en lotes y en el historial (Priority: P4)

Una desarrolladora que ya usa la API con una clave quiere filtrar los enlaces que su plataforma recibe
de sus usuarios. Llama a la comprobación de reputación por la API, o la incluye en un lote (005), y
decide con los códigos estables. Una persona con cuenta guarda el resultado en su historial (007) y lo
incluye en un informe (008).

**Why this priority**: es la parte de plataforma (Principio IV: toda capacidad de la web está en la
API), pero la funcionalidad ya da valor con las historias 1 a 3 en la web.

**Independent Test**: la misma comprobación por la web, por la API y en un lote de prueba devuelve los
mismos códigos y la misma versión de los datos consultados; guardar el resultado en el historial no
vuelve a consultar las listas.

**Acceptance Scenarios**:

1. **Given** una petición válida a la API, **When** se responde, **Then** el resultado tiene códigos
   estables por lista y por salto, la fecha o versión de los datos de cada lista y el alcance de lo
   consultado.
2. **Given** un lote con entradas de reputación, **When** se analiza, **Then** cada entrada cuenta en
   la cuota de lotes como cualquier otra herramienta y su resultado es el mismo que por la API.
3. **Given** un resultado guardado en el historial, **When** se consulta o se incluye en un informe,
   **Then** se ve tal como se obtuvo, con su fecha y la versión de los datos, sin consultar de nuevo.

---

### Edge Cases

- **Lista desactualizada**: si los datos de una lista tienen más antigüedad que la que el producto
  admite, se dice y se muestra su fecha; nunca se presentan como actuales.
- **Lista no configurada** (sin credenciales o sin datos en el entorno): la comprobación dice qué listas
  no están disponibles; si no hay ninguna, la herramienta lo explica y no da resultados vacíos como si
  fueran «no listado».
- **Falso positivo**: un sitio legítimo listado por error se muestra como listado, con la lista y la
  forma de pedir su retirada a quien la mantiene; URLkit no corrige ni oculta lo que dice una lista.
- **Listas que no coinciden**: si una lista marca el enlace y otra no, se muestran las dos respuestas
  tal cual, sin promediar ni decidir por mayoría.
- **URLs equivalentes** (mayúsculas en el host, IDN en Unicode o Punycode, barra final, parámetros de
  seguimiento, fragmento): se consultan en la forma canónica que exige cada lista, para que una
  variante no esquive un listado.
- **Host que es una dirección IP pública**: se consulta si la lista admite direcciones; si no, se dice.
- **URL con credenciales** (`usuario:clave@`): las credenciales nunca salen del servidor hacia una lista.
- **Caída de la API**: las cuatro herramientas locales siguen funcionando; la de reputación muestra un
  error de servicio no disponible.

## Requirements *(mandatory)*

### Functional Requirements

**Consulta**

- **FR-001**: La comprobación MUST consultar, para la URL y para su dominio registrable, todas las
  listas de reputación configuradas, e indicar por separado si aparece la URL exacta o solo el dominio.
- **FR-002**: Cada coincidencia MUST mostrar el nombre de la lista, la categoría tal como la da la
  lista (phishing, malware, estafa, software no deseado u otra) y la fecha de actualización de los
  datos consultados.
- **FR-003**: Una lista que falla, agota su tiempo o no está configurada MUST aparecer como «no
  consultada», con su motivo, y MUST NOT contar como «no listado».
- **FR-004**: Un resultado sin coincidencias MUST nombrar las listas consultadas y decir que no estar
  en ellas no garantiza que el enlace sea seguro. MUST NOT existir un veredicto global, ni «seguro» ni
  «peligroso» (002, FR-064).
  *Precisión (2026-12-10, sin cambiar el requisito)*: Smart Check (011) es la única excepción,
  acotada por su FR-063; esta herramienta sigue sin veredicto.
- **FR-005**: Las URLs MUST consultarse en la forma canónica que exija cada lista, de modo que las
  variantes equivalentes (mayúsculas en el host, IDN, fragmento, barra final) den el mismo resultado.
- **FR-006**: La comprobación MUST seguir las redirecciones con las mismas reglas, límites y protección
  SSRF que Redirect Inspector, y MUST consultar la reputación de cada salto alcanzado (historia 2).
- **FR-007**: Toda consulta a una lista MUST tener un tiempo de espera; una comprobación completa MUST
  terminar aunque alguna lista no responda.
- **FR-008**: Los hallazgos MUST generarse con reglas deterministas, sin modelos de IA: la misma
  respuesta de las listas produce el mismo resultado.

**Datos versionados y códigos**

- **FR-010**: Cada resultado MUST declarar, por lista, la versión o la fecha de los datos consultados,
  y la versión de los criterios con que se interpretan (Principio X).
- **FR-011**: Los resultados MUST expresarse como códigos estables con parámetros; los textos MUST
  existir en español e inglés. Los códigos de categoría MUST ser propios de URLkit, con la categoría
  original de la lista como parámetro, para que un cambio de nomenclatura de una lista no cambie el
  contrato.
- **FR-012**: La relación de listas consultadas y su forma de interpretarlas MUST ser un dato
  versionado: añadir una lista es MINOR; retirarla o cambiar cómo se interpreta su categoría es MAJOR.

**Privacidad** (Principio V)

- **FR-020**: Nada que permita a un tercero saber qué enlace, qué salto o qué dominio se comprobó MUST
  salir del servidor (Clarifications). Las listas MUST consultarse sobre una copia local de sus datos
  o, si el servicio lo admite, enviando solo prefijos cortos de huellas que compartan muchas URLs. Una
  fuente que exija recibir la URL, el dominio o una huella completa MUST NOT usarse.
- **FR-025**: Descargar o actualizar la copia local de una lista MUST NOT depender de las
  comprobaciones de las personas: ni su momento ni su contenido revelan qué se ha comprobado.
- **FR-021**: Las credenciales de una URL, y los datos de la persona (IP, cuenta, organización, clave),
  MUST NOT enviarse nunca a un servicio de reputación.
- **FR-022**: Las URLs, dominios y resultados MUST NOT guardarse ni registrarse en claro; las trazas
  llevan como máximo el dominio registrable, como en la 002. Guardar un resultado solo ocurre si la
  persona lo pide (historial, 007) o si forma parte de un lote (005), con sus plazos.
- **FR-023**: Los resultados MUST NOT guardarse en caché por URL (002, Assumptions). Una copia local de
  una lista, si la hay, no es un dato de las personas y no cuenta como caché.
- **FR-024**: `docs/privacidad.md` MUST describir, antes de abrir la funcionalidad al público, qué se
  envía a cada servicio de reputación y qué conserva cada uno, con su fila de proveedor.

**Listas y proveedores**

- **FR-030**: Las listas MUST ser solo fuentes gratuitas cuya licencia o condiciones permitan el uso en
  un producto con planes de pago (Clarifications). En esta parte no hay servicios de pago; añadir uno
  exige antes modificar esta spec.
- **FR-031**: Toda lista consultada MUST tener una licencia o unas condiciones que permitan usarla en un
  producto con planes de pago y mostrar su resultado; se comprueba antes de añadirla, igual que el
  catálogo de reglas (README, «Licencia»).
- **FR-032**: Sin la configuración de ninguna lista, la funcionalidad MUST quedar desactivada y decirlo,
  también en producción; las demás herramientas funcionan igual.

**Security Analysis** (historia 3)

- **FR-035**: Security Analysis MUST incluir las coincidencias de URL Reputation entre sus hallazgos,
  con su gravedad y un enlace a URL Reputation como herramienta de detalle (002, FR-060).
- **FR-036**: Cuando al menos una lista se haya consultado, Security Analysis MUST declarar la
  reputación entre lo comprobado, con las listas consultadas y las no consultadas. Cuando ninguna lo
  haya sido, MUST seguir declarándola no comprobada, con su motivo. El código
  `security.not-checked.reputation` conserva su significado (Principio X).
- **FR-037**: Incluir la reputación MUST NOT cambiar que un análisis de Security Analysis cuenta como un
  único uso de su límite (002, FR-065), ni introducir una nota o un veredicto (002, FR-064).

**Integración con lo existente**

- **FR-040**: La comprobación MUST estar disponible en la API pública `/v1` como ampliación compatible,
  con su propio límite por visitante anónimo y los de cada plan para las claves (003).
- **FR-041**: La comprobación MUST poder usarse en un lote (005), guardarse en el historial (007) e
  incluirse en un informe (008) como cualquier otra herramienta, sin volver a consultar las listas al
  guardar o al generar el informe.
- **FR-042**: Todo resultado de reputación MUST ofrecer «Enviar a» las demás herramientas, y las demás
  MUST ofrecer enviar a la comprobación de reputación.
- **FR-043**: Las cuatro herramientas que se ejecutan en el navegador MUST NOT consultar reputación ni
  llamar a la API por ella.

**Interfaz**

- **FR-050**: La interfaz MUST seguir el sistema de diseño, estar en español e inglés, cumplir WCAG 2.2
  AA, funcionar con teclado y desde 320 px y soportar modo claro y oscuro (Principio III).
- **FR-051**: Un enlace listado MUST mostrarse como texto, nunca como enlace activo, y el navegador de
  la persona MUST NOT cargar nada del destino.
- **FR-052**: Cada coincidencia MUST indicar cómo pedir la retirada a quien mantiene la lista, cuando la
  lista ofrece un procedimiento.

### Key Entities

- **Lista de reputación**: una fuente de terceros con nombre, categorías que publica, condiciones de
  uso, forma canónica de consulta y fecha o versión de sus datos. Forma parte de un catálogo
  versionado.
- **Consulta de reputación**: lo que se comprueba para un objetivo (una URL, un salto o un dominio
  registrable) en una lista: listado, no listado o no consultado (con motivo), y la versión de los datos.
- **Coincidencia**: una lista que contiene el objetivo, con la categoría propia de URLkit, la categoría
  original y si la coincidencia es por URL o por dominio.
- **Comprobación de reputación**: el resultado completo de un enlace: su cadena de saltos, las
  consultas de cada salto, el alcance declarado (listas consultadas y no consultadas) y las versiones
  aplicadas.
- **Hallazgo** (de la 002): las coincidencias se expresan también como hallazgos con gravedad, para que
  Security Analysis y los informes las ordenen con los demás.
- **Cuota de uso** (de la 001 y la 003): un contador más para esta comprobación.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 95 % de las comprobaciones terminan en menos de 5 segundos, cadena de redirecciones
  incluida.
- **SC-002**: En un conjunto de al menos 50 enlaces listados (los de prueba de cada lista y entradas
  recientes) y 50 no listados, el resultado coincide con lo que dice cada lista en el 100 % de los casos
  en que la lista se pudo consultar, y ninguna lista caída se muestra como «no listado».
- **SC-003**: En un conjunto de enlaces de prueba cuyo destino listado está tras uno o más saltos, el
  100 % de los saltos listados se detectan.
- **SC-004**: El 100 % de las variantes equivalentes de un enlace listado (mayúsculas, IDN, fragmento,
  barra final) dan el mismo resultado que su forma canónica.
- **SC-005**: Cero URLs, dominios, huellas completas, credenciales o datos de la persona enviados a un
  servicio de reputación (FR-020, FR-021), verificado por una prueba que inspecciona todo lo que sale
  hacia cada lista durante un conjunto de comprobaciones.
- **SC-006**: Cero URLs, dominios completos o direcciones IP de visitantes en registros, trazas o
  informes de error, verificado por pruebas automáticas.
- **SC-007**: Al menos 9 de cada 10 participantes no técnicos en una prueba de usabilidad identifican
  correctamente si un enlace de prueba está listado y entienden que «no listado» no significa
  «seguro».
- **SC-008**: Con la funcionalidad desactivada, el 100 % de las pruebas existentes de las diez
  herramientas, cuentas, lotes, historial, informes y pagos pasan sin cambios; con ella activa, solo
  cambian los hallazgos y el alcance de Security Analysis.
- **SC-009**: En un conjunto de enlaces de prueba listados, el 100 % de las coincidencias de URL
  Reputation aparecen también como hallazgos en Security Analysis, con la misma lista y categoría.

## Assumptions

- **Proveedores**: qué listas concretas se usan, y cómo se consultan, se decide en el plan con su
  comparación y sus condiciones, dentro de FR-020 y FR-030. Las dos condiciones juntas dejan fuera las
  API de consulta que reciben la URL y la API gratuita de Safe Browsing de Google, cuyo uso es solo no
  comercial; en la práctica favorecen listas descargables de licencia abierta. Si la cobertura que
  dan resulta insuficiente, ampliarla es una decisión de producto que reabre esta spec. Su fila en
  `docs/privacidad.md` se completa antes de abrir la funcionalidad al público, como la de los demás
  proveedores (001/T114).
- **Límites gratuitos**: URL Reputation arranca con los mismos límites anónimos que Redirect Inspector
  (10 por hora y 50 al día), porque también sigue redirecciones con peticiones salientes; se amplían
  cuando se conozca el coste real.
- **Antigüedad admitida**: los datos de una lista con más de 24 horas sin actualizar se presentan como
  desactualizados (Edge Cases). El umbral es un criterio versionado (FR-010) y se puede afinar en el
  plan con la frecuencia real de cada lista.
- **Gravedad**: una coincidencia por URL es un hallazgo de gravedad alta; una coincidencia solo por
  dominio, de gravedad media, porque los dominios compartidos (alojamientos, acortadores) pueden tener
  una URL listada sin que lo estén las demás. Las gravedades son criterios versionados (002, FR-010).
- **Sin reputación propia**: URLkit muestra lo que dicen las listas; no puntúa, no combina listas en una
  nota y no mantiene listas propias (Alcance).
- **Prueba con personas**: SC-007 se mide con el grupo A de la sesión de usabilidad (perfil no
  técnico), junto a la de Security Analysis (002/T098b).
- **Despliegue**: esta parte se valida primero en local, con listas en modo de prueba o con datos de
  prueba; su despliegue va con el resto de la plataforma (001/T111–T114).
