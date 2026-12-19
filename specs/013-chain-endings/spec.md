# Feature Specification: El final de una cadena de redirecciones — cabecera `Refresh` y páginas de verificación

**Feature Branch**: `013-chain-endings`

**Created**: 2026-12-12

**Status**: Draft

**Input**: User description: "Especificar las candidatas R1 y R2 del compendio de acortadores y
redirecciones (`docs/compendio-acortadores-redirecciones.md`, anexo A): R1, que Redirect Inspector
trate la cabecera HTTP `Refresh` de una respuesta 2xx como un salto, igual que `meta refresh`; R2,
que una página de desafío anti-robots (CAPTCHA, Cloudflare Turnstile, `cf-mitigated: challenge`) al
final de la cadena no cuente como destino final sino como cadena incompleta, para que Smart Check dé
«incompleto» y no «sin señales»."

## Alcance de esta especificación

Cubre los tres casos en que una cadena de redirecciones **se da por terminada antes de llegar a
donde llegaría la persona**, y que hoy acaban en «Llegó al destino.»:

| Candidata | Qué pasa hoy | Qué cambia |
|---|---|---|
| **R1** — cabecera `Refresh` | Una respuesta `2xx` que redirige con la cabecera HTTP `Refresh` se toma por el destino final, porque solo se mira `Location` y el HTML | Se sigue como un salto más, igual que `meta refresh` |
| **R2** — página de verificación | Una página de verificación anti-robots se toma por el destino, y Smart Check juzga esa página en lugar del sitio que hay detrás | La cadena termina como **incompleta**, con su motivo, y Smart Check da «incompleto» |
| **US3** — script calculado | Una redirección por JavaScript cuyo destino solo se conoce ejecutando código se detecta, pero la cadena se da por llegada a esa página | La cadena termina como **incompleta**, como en R2 |

El origen de cada una, con sus variantes y ejemplos, está en
`docs/compendio-acortadores-redirecciones.md` (técnicas 5.2, 4.4 y 5.4, anexo A), que esta spec no
sustituye.

**Por qué ahora**: R2 es la candidata de más valor de aquel anexo, porque hoy puede producir un «sin
señales de alarma» sobre una página que no es el destino, que es exactamente lo que 011 FR-025
prohíbe. R1 es la más barata, y las dos tocan el mismo punto: cómo decide la lógica pura de Redirect
Inspector que una cadena ha terminado.

**Esta spec enmienda la 001** (Redirect Inspector, FR-030, FR-031 y FR-037) y precisa la **011**
(Smart Check, FR-025 y FR-027). No añade herramientas ni endpoints.

**Lo que no cambia**:

- **No se ejecuta código del destino** (001, FR-033): ni JavaScript, ni desafíos, ni formularios. Una
  página de verificación se reconoce; nunca se intenta superar.
- **El analizador se sigue identificando** con su `User-Agent` propio (001/T110a). Esta spec no
  intenta parecer un navegador para evitar las verificaciones: las nombra.
- **La protección SSRF no cambia** (Principio V): un salto por `Refresh` se valida como cualquier
  otro.
- **Ningún nivel significa «seguro»**, y Security Analysis y URL Reputation siguen sin nivel (011
  FR-063).
- **Nada se registra**: ni URLs, ni IPs, ni el contenido de las cabeceras leídas (Principio V).

**Queda fuera**:

- **Superar la verificación**, por cualquier medio, y cualquier servicio de resolución de CAPTCHA.
- **Un widget de verificación dentro de una página** (un formulario de acceso con un CAPTCHA, por
  ejemplo). Esa página **es** el destino y se analiza como tal; esta spec solo trata la página cuyo
  único contenido es la verificación que hay que superar para seguir (FR-021).
- **Las demás candidatas del anexo A** (R3–R7), que no tienen spec.

## Clarifications

### Session 2026-12-12

Decisiones tomadas al redactar esta spec, a partir del compendio y del código:

- Q: ¿Cómo se reconoce una página de verificación sin ejecutarla ni tener falsos positivos? → A: Por
  las **marcas que el propio proveedor declara** en la respuesta (una cabecera documentada, como
  `cf-mitigated: challenge`, o la estructura fija de su página de verificación), guardadas como
  datos versionados del catálogo, como los enlaces encubiertos (001 FR-037a). Nunca por la mera
  presencia de un widget de CAPTCHA en la página, que también está en páginas legítimas que sí son
  el destino.
- Q: ¿Una página de verificación da amarillo o «incompleto» en Smart Check? → A: «Incompleto». No es
  una señal contra el enlace (los sitios legítimos se protegen así a menudo), sino una comprobación
  que no se pudo hacer. Es la misma lógica de 011 FR-027a: lo que no se ve no es «sin señales».
- Q: ¿La cabecera `Refresh` sin dirección (`Refresh: 5`) es un salto? → A: No. Recarga la misma
  página; no lleva a ningún sitio. Se ignora, como hoy un `meta refresh` sin `url=`.
- Q: ¿Se muestra la cabecera `Refresh` como `meta refresh`? → A: No. Es otro mecanismo y la persona
  debe poder saber de dónde salió el salto: se muestra con su propio tipo (FR-011).
- Q: ¿Entra en esta spec que una redirección por script calculada, detectada pero sin destino
  legible, termine la cadena como incompleta en lugar de como destino final? → A: Sí (decisión de la
  persona). Es la US3 y FR-030. Se acepta que los sitios legítimos que redirigen así, por idioma por
  ejemplo, pasen de «sin señales» a «incompleto»: no se llegó a donde iría la persona.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - La verificación no se confunde con el destino (Priority: P1)

Alguien recibe un enlace por un mensaje y pulsa «Comprobar a dónde lleva» en Smart Check. La cadena
termina en una página de verificación anti-robots: la del proveedor de red del sitio («Verificando
que eres humano…») o una puesta por el atacante delante de su página de phishing para que ningún
analizador llegue a verla. Hoy Smart Check juzga esa página como si fuera el destino y puede decir
«sin señales de alarma». Debe decir que no pudo ver el destino, por qué, y qué dominio pidió la
verificación.

**Why this priority**: es el único caso de este anexo en que el producto puede afirmar algo falso
(«sin señales») sobre un enlace que la persona está a punto de abrir. Contradice 011 FR-025, que
reserva «sin señales» a una cadena que llegó a su destino final, y es la técnica de evasión más
común contra los analizadores de enlaces (compendio, 4.4).

**Independent Test**: seguir una URL de prueba cuya respuesta final lleva la marca de verificación
de un proveedor del catálogo, y comprobar que Smart Check da «incompleto» con su motivo y que Redirect
Inspector dice que se detuvo en una verificación.

**Acceptance Scenarios**:

1. **Given** una cadena cuya última respuesta lleva la marca de verificación de un proveedor del
   catálogo, **When** se comprueba en Smart Check, **Then** el nivel es «incompleto», el motivo dice
   que una verificación anti-robots impidió ver el destino, y se muestra como texto el dominio que la
   pidió.
2. **Given** la misma cadena, **When** se inspecciona en Redirect Inspector, **Then** el último salto
   está marcado como verificación y el final dice que se detuvo ahí, no que llegó al destino.
3. **Given** una página de acceso legítima con un widget de CAPTCHA en su formulario y sin marca de
   verificación del proveedor, **When** se comprueba, **Then** la cadena llega a su destino como hoy y
   el nivel se decide como hoy.
4. **Given** una cadena que termina en una verificación y que tiene un salto anterior en una lista de
   reputación, **When** se comprueba en Smart Check, **Then** manda el rojo de la reputación: lo que
   se sabe pesa más que lo que no se pudo ver.

---

### User Story 2 - La cabecera `Refresh` es un salto (Priority: P2)

Alguien inspecciona un enlace cuya respuesta es un `200` sin `Location` pero con la cabecera
`Refresh: 0; url=https://example.net/acceso`. El navegador de la persona iría a `example.net`; hoy
Redirect Inspector dice que llegó al primer sitio.

**Why this priority**: es un hueco real de seguimiento con un arreglo pequeño y sin datos nuevos.
Tiene menos prioridad que la US1 porque es una forma de redirección poco frecuente, mientras que las
verificaciones son ubicuas.

**Independent Test**: seguir una URL de prueba que responde `200` con la cabecera `Refresh` hacia otra
dirección y comprobar que la cadena tiene un salto más, con su tipo, y que el destino final es el de
la cabecera.

**Acceptance Scenarios**:

1. **Given** una respuesta `200` con `Refresh: 0; url=https://example.net/`, **When** se inspecciona,
   **Then** el salto se muestra con el tipo de la cabecera `Refresh` y la cadena continúa hacia
   `https://example.net/`.
2. **Given** una respuesta `200` con `Refresh: 5`, sin dirección, **When** se inspecciona, **Then** no
   hay salto y la página es el destino final.
3. **Given** una cabecera `Refresh` que apunta a una dirección privada, **When** se inspecciona,
   **Then** se bloquea igual que una redirección `302` a esa dirección.
4. **Given** una respuesta `301` con `Location` y además `Refresh`, **When** se inspecciona, **Then**
   manda `Location`, como en el navegador.

---

### User Story 3 - Una redirección por script sin destino legible no es un destino (Priority: P3)

Alguien comprueba un enlace cuya última página redirige con JavaScript calculado (`location =
atob("…")`), que es justo lo que hace la página de verificación de un atacante cuando se supera. Hoy
Redirect Inspector detecta la redirección, dice que no la ejecuta… y a continuación dice «Llegó al
destino.», y Smart Check juzga esa página. Entra en esta spec por decisión de la persona
(Clarifications): no es R1 ni R2, pero es el mismo fallo y es el caso en que acaba la verificación
puesta por un atacante.

**Why this priority**: sin ella, la US1 cubre la verificación del proveedor de red pero no la del
atacante que pone su propio widget delante de su página y redirige por script. Es la menor de las
tres porque cambia el resultado también para sitios legítimos que redirigen así (por idioma, por
ejemplo), que pasarían de «sin señales» a «incompleto».

**Independent Test**: seguir una URL de prueba que responde `200` con un script que asigna a
`location` un valor calculado, y comprobar que la cadena no dice que llegó y que Smart Check da
«incompleto».

**Acceptance Scenarios**:

1. **Given** una página `200` con `location = atob("…")` al cargar, **When** se inspecciona, **Then**
   la cadena termina como incompleta, con el salto `javascript` sin destino y el motivo de que no se
   ejecuta código.
2. **Given** una página con una asignación literal a `location`, **When** se inspecciona, **Then** se
   sigue como hoy.
3. **Given** una página con una asignación calculada solo dentro de un manejador de clic, **When** se
   inspecciona, **Then** no cuenta como redirección, como hoy, y la página es el destino.
4. **Given** una página con una asignación calculada solo dentro de una función que se asigna a una
   variable y no se llama al cargar, **When** se inspecciona, **Then** no cuenta como redirección y
   la página es el destino (precisado el 2026-12-12, FR-030).

---

### Edge Cases

- **Verificación en un salto intermedio que se resuelve sola**: si la respuesta con la marca trae
  además una redirección que se puede seguir (`Location`), se sigue y la verificación no detiene
  nada. Solo detiene la cadena una verificación que es el final.
- **Verificación con código de error**: las páginas de verificación suelen responder `403` o `503`.
  Hoy un `403` final es un destino que responde con error; con esta spec, si lleva la marca, es una
  verificación. Sin la marca, sigue siendo lo que es hoy.
- **Verificación en el primer salto**: el enlace que la persona recibió ya está detrás de una
  verificación. La cadena tiene un solo salto y termina incompleta; la fase 1 de Smart Check sigue
  valiendo.
- **El destino final es el propio proveedor de verificación** (alguien comprueba la página de un
  servicio de CAPTCHA): sin la marca de verificación en la respuesta no hay nada que cambiar.
- **`Refresh` con la sintaxis de `meta refresh`**: `0;url=…`, `0; URL='…'`, `0,url=…` y con retardo
  (`8; url=…`). Se sigue con cualquier retardo, como `meta refresh`, porque el navegador iría allí.
- **`Refresh` y `meta refresh` en la misma respuesta**: se sigue uno solo, con una precedencia fija
  (FR-012): el de retraso menor, y con el mismo retraso el `meta`, como Chrome y Safari
  (`validation/refresh.md`, 2026-12-12).
- **`Refresh` que vuelve a la misma página** o a una ya visitada: es un bucle y se informa como tal.
- **`Refresh` hacia un esquema que no es `http` ni `https`**: se bloquea como cualquier salto
  (`inspect.blocked.scheme`).
- **`Refresh` en una respuesta `4xx` o `5xx`**: se trata igual que en una `2xx` si el navegador la
  sigue; lo fija la investigación del plan (Assumptions).
- **Cadenas guardadas antes de esta spec** en el historial o en informes: conservan el resultado que
  se midió aquel día; no se reanalizan (007, 008).
- **Una regla de enlace encubierto del catálogo** (001 FR-037a) en la misma página: la regla tiene
  precedencia, como ya la tiene sobre `meta refresh`.

## Requirements *(mandatory)*

### Functional Requirements

**Comunes**

- **FR-001**: Todo lo que decide si una respuesta es un salto, una verificación o el final MUST
  decidirse en la lógica pura de Redirect Inspector, sin red, sin reloj y sin textos; el adaptador de
  red solo entrega lo que observó (001, research R13).
- **FR-002**: Los cambios MUST aplicarse a todo lo que sigue cadenas con esa lógica: Redirect
  Inspector, las herramientas de la v2 que siguen la cadena (HTTP Headers, Metadata y Security
  Analysis; TLS no la sigue, mira el host que recibe), URL Reputation, la fase 2 de Smart Check y los lotes, para que todas analicen el mismo
  final (001, FR-037a).
- **FR-003**: Cada cambio de resultado MUST tener un código estable y su texto en `packages/i18n`,
  en los dos idiomas. Los códigos MUST NOT cambiar de significado después de publicarse (Principio X).
- **FR-004**: Los cambios en el contrato público (`/v1`) MUST ser compatibles (Principio IV). Si
  añadir un valor a un enumerado publicado no lo es, el plan MUST expresarlo de otra forma.
- **FR-005**: Los compendios (`docs/compendio-acortadores-redirecciones.md` y, donde se cite,
  `docs/compendio-ataques-url.md`) MUST actualizarse con cada cambio que entre, en su fila de
  cobertura y en su candidata.

**R1 — cabecera `Refresh`**

- **FR-010**: Cuando una respuesta no tiene una redirección `3xx` con `Location`, Redirect Inspector
  MUST leer su cabecera `Refresh` y, si nombra una dirección, MUST seguirla como un salto más, con
  la misma sintaxis y la misma tolerancia que `meta refresh` (retardo cualquiera, comillas y `url=` en
  mayúsculas o minúsculas). Una cabecera sin dirección MUST NOT ser un salto.
- **FR-011**: El salto de FR-010 MUST mostrarse con **su propio tipo**, distinto de `meta refresh`,
  y MUST contar para el máximo de 20 (001, FR-031), validarse como cualquier otro salto (001, FR-032,
  FR-033) y entrar en la detección de bucles.
- **FR-012**: Si una misma respuesta tiene varias formas de redirigir, MUST seguirse una sola, en este
  orden: la regla de enlace encubierto del catálogo (001, FR-037a), la cabecera `Refresh`, `meta
  refresh`, la redirección JavaScript literal y la página intermedia (001, FR-037). El orden entre la
  cabecera y `meta refresh` MUST confirmarse contra los navegadores actuales en la investigación del
  plan. *Confirmado el 2026-12-12* (T039): entre las dos va la de retraso menor, y con el mismo
  retraso el `meta`. *Corregido el 2026-12-18* (017/T022a, por decisión de la persona; medido en
  Chrome 159, `specs/017-auto-submit-form/validation/browser-order.md`): una redirección por script al
  cargar (asignación literal o calculada a `location`, o el envío de un formulario de la 017) **va
  antes** que la cabecera y que `meta refresh`, porque la actualización declarativa espera a que el
  documento termine de cargar; salvo si va en un temporizador más largo que su retraso, o sin retraso
  literal. Con la calculada, la cadena termina como `computed-redirect` (FR-030). Hasta entonces, desde
  la 001, ganaba el `meta refresh`.
- **FR-013**: La lectura de la cabecera MUST NOT exigir leer el cuerpo de la respuesta: vale también
  para respuestas que no son HTML.

**R2 — página de verificación**

- **FR-020**: Cuando la **última** respuesta de una cadena es una página de verificación anti-robots,
  la cadena MUST terminar como **incompleta** por ese motivo, con un motivo de fin propio, y MUST NOT
  presentarse como llegada al destino.
- **FR-021**: Una respuesta MUST reconocerse como página de verificación solo por **marcas que
  declara el proveedor** que la sirve: una cabecera de respuesta documentada por él o una estructura
  fija de su página de verificación. La presencia de un widget de verificación dentro de una página
  MUST NOT bastar.
- **FR-022**: Las marcas de FR-021 MUST ser **datos versionados del catálogo de reglas**, con su
  proveedor, su fuente y su fecha de revisión, como los enlaces encubiertos. Añadir un proveedor
  MUST exigir comprobar la marca contra una respuesta real y documentar de dónde sale, y es un cambio
  MINOR del catálogo. La respuesta MUST declarar `catalogVersion`.
- **FR-023**: La primera versión del catálogo de verificaciones MUST incluir al menos Cloudflare
  (`cf-mitigated: challenge`). Los demás proveedores entran solo si su marca está documentada y
  comprobada (FR-022).
- **FR-024**: **Redirect Inspector** MUST marcar el salto como verificación, nombrar el proveedor y
  decir que se detuvo ahí porque la página exige superar una verificación que el analizador no
  intenta.
- **FR-025**: **Smart Check** MUST dar el nivel **«incompleto»** cuando la cadena termina en una
  verificación, con su motivo propio, y MUST mostrar como texto el dominio de la página que la
  pidió (como 011 FR-027a). Una fila nueva de `packages/rules/data/check/levels.json` MUST declarar
  ese efecto, con el apartado «destino». MUST NOT dar «sin señales de alarma» (011 FR-025), y los
  rojos y amarillos que ya hubiera MUST mantenerse por encima de «incompleto», como hoy.
- **FR-026**: **URL Reputation** MUST seguir buscando todos los saltos alcanzados, la página de
  verificación incluida, y MUST dar la comprobación de la cadena como incompleta, igual que con
  cualquier otro final que no es destino.
- **FR-027**: Las herramientas de la v2 que analizan la respuesta final (HTTP Headers, Metadata y
  Security Analysis) MUST decir que lo analizado es una página de verificación y no el destino, en
  lugar de presentar sus cabeceras o sus metadatos como los del sitio.

**Redirección por script sin destino legible** (US3)

- **FR-030**: Cuando la última respuesta redirige por JavaScript con un destino calculado, que se
  detecta pero no se puede leer sin ejecutar código (001, FR-033), la cadena MUST terminar como
  incompleta con un motivo propio, y Smart Check MUST dar «incompleto». La redirección literal y la
  asignación dentro de un manejador de eventos MUST seguir como hoy. *Precisado el 2026-12-12*
  (T032, `validation/challenges.md`): «al cargar» excluye también la asignación calculada dentro de
  una función que se declara o se asigna a una variable o a una propiedad, porque solo corre si
  alguien la llama y no se ejecuta código para saberlo. Sí cuentan el nivel superior del script, la
  función que se invoca a sí misma y la que se pasa como argumento (un temporizador, una promesa).

### Key Entities

- **Cadena de redirecciones**: la que ya existe en Redirect Inspector. Gana un tipo de salto
  (cabecera `Refresh`) y dos motivos de fin (verificación y redirección no legible). Las cadenas ya guardadas no cambian.
- **Marca de verificación**: dato del catálogo. Por proveedor: su nombre, la marca que lo identifica
  (cabecera o estructura de página), la fuente que la documenta y la fecha de revisión.
- **Fila de nivel**: la de `levels.json` que ya existe; se añade una por cada motivo de fin nuevo,
  con efecto «incompleto».

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 100 % de un conjunto de al menos 10 respuestas de prueba con la cabecera `Refresh`
  en sus variantes de sintaxis se sigue hasta el destino que el navegador alcanzaría, y el 100 % de
  las que no nombran dirección no produce salto.
- **SC-002**: Ninguna comprobación de Smart Check cuya cadena termine en una verificación de un
  proveedor del catálogo da «sin señales de alarma»: el 100 % da «incompleto» o un nivel más grave.
- **SC-003**: Cero páginas legítimas con un widget de verificación embebido pasan a «incompleto»
  sobre un conjunto de al menos 20 páginas de acceso y formularios reales que hoy llegan a su
  destino.
- **SC-004**: El conjunto de referencia de Smart Check (011, SC-003) se amplía con al menos un caso
  por motivo de fin nuevo, y el 100 % de sus URLs sigue obteniendo el nivel que fija la tabla de
  niveles.
- **SC-005**: Las pruebas de Redirect Inspector que existen hoy pasan sin modificarse, salvo las que
  describen exactamente el comportamiento que esta spec cambia, que se actualizan con su motivo.
- **SC-006**: La fase 2 de Smart Check sigue dentro de su presupuesto de tiempo (011, SC-002) con los
  cambios activos.
- **SC-007**: Ningún texto nuevo contiene «seguro» o «fiable», ni sus equivalentes en inglés (011,
  SC-005 sigue pasando).

## Assumptions

- **Orden de entrega**: R2 primero, por valor; R1 puede ir antes o en la misma entrega porque es
  pequeña. La US3 va con R2, porque comparte el motivo de fin «incompleto».
- **Cloudflare como primer proveedor**: es el más frecuente en los sitios que el proyecto ha
  analizado y documenta `cf-mitigated: challenge` para sus respuestas de verificación. Otros (AWS WAF,
  Akamai, DataDome, HUMAN) se valoran en la investigación del plan, con la misma exigencia de FR-022.
- **Comportamiento del navegador con `Refresh`**: se asume que Chrome, Firefox y Safari siguen la
  cabecera en respuestas `2xx`. Si la siguen también en `4xx` y `5xx`, y qué precedencia tiene frente
  a `meta refresh`, lo comprueba la investigación del plan; FR-010 y FR-012 se ajustan a lo que
  resulte.
- **Compatibilidad del contrato**: el tipo de salto y los motivos de fin son enumerados publicados en
  OpenAPI y generados en el SDK. El plan decide si un valor nuevo es compatible (FR-004) y, si lo es,
  regenera el SDK (`pnpm --filter @urlkit/sdk generate`).
- **Informes y CSV**: un motivo de fin nuevo es un valor nuevo en una columna que ya existe, no una
  columna nueva; las columnas del CSV no cambian.
- **Sin cambio de límites**: los plazos, el máximo de saltos y las cuotas siguen como están.
