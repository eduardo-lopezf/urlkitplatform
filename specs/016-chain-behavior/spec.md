# Feature Specification: Lo que dice el recorrido de una cadena — dominios, bucles por cookie y acortadores por su comportamiento

**Feature Branch**: `016-chain-behavior`

**Created**: 2026-12-17

**Status**: Draft

**Input**: User description: "Candidatas R3, R4 y R6 del compendio de acortadores
(`docs/compendio-acortadores-redirecciones.md`, anexo A). Tres señales informativas sobre la cadena de
redirecciones, lógica pura en el núcleo, sin red nueva ni herramientas ni endpoints nuevos. Enmienda la
001 (Redirect Inspector) y precisa la 011 (Smart Check, fase 2). R4: contar los dominios registrables
distintos que atraviesa la cadena e informarlo; no sube nivel por sí sola. R6: distinguir el bucle
causado por una cookie y decir «este sitio exige cookies» en lugar de «bucle», sin guardar, registrar ni
devolver el valor de ninguna cookie y sin seguirlas. R3: reconocer en la fase 2 un acortador que no está
en la lista por su comportamiento; informativo, nunca veredicto. Entrega por etapas, de menor a mayor
riesgo (R4, R6, R3), como la 012."

## Alcance de esta especificación

Cubre tres cosas que una cadena de redirecciones ya enseña al seguirla y que hoy el producto no dice:

| Candidata | Etapa | Qué pasa hoy | Qué cambia |
|---|---|---|---|
| **R4** — dominios de la cadena | A | Cada salto que cambia de dominio registrable lleva la marca «Cambia de sitio», pero nadie dice cuántos sitios distintos recorre la cadena entera | Redirect Inspector y Smart Check dicen cuántos dominios distintos atravesó el enlace, sin cambiar el nivel |
| **R6** — bucle por cookie | B | Un sitio que fija una cookie y redirige a sí mismo da «bucle», como uno roto o malicioso, porque el analizador no guarda cookies | Se dice que el sitio exige cookies y que por eso no se llegó al destino |
| **R3** — acortador por su comportamiento | C, **retirada el 2026-12-17** | Un acortador con dominio propio o autoalojado (`go.example.com`) no se reconoce, porque la lista es de nombres exactos | Al seguir la cadena, un salto que se comporta como acortador se marca como tal, como información |

El origen de cada una, con sus variantes y ejemplos, está en
`docs/compendio-acortadores-redirecciones.md` (técnicas 3.5, 3.4, 1.3 y 1.4, anexo A), que esta spec
no sustituye.

**Por qué ahora**: son las tres candidatas de menor riesgo que quedan del anexo A. Las tres son lógica
pura sobre la cadena que ya se recorre: no añaden red, ni peticiones, ni datos de terceros. R6 corrige
además un mensaje que hoy es engañoso para sitios legítimos («las redirecciones forman un bucle»).

**Etapas**: se entregan por separado, en este orden, y cada una es útil sola:

- **A (R4)**: la más barata; solo cuenta lo que la cadena ya calcula.
- **B (R6)**: necesita saber si una respuesta fijó una cookie, algo que el núcleo ya recibe con las
  cabeceras (013) y que hoy no mira.
- **C (R3)**: la de más riesgo de falsos positivos; se mide sobre enlaces reales antes de publicarse.
  **retirada el 2026-12-17**: la medida de SC-004 no se cumplió y la 016 sale con A y B (ver
  Clarifications).

**Esta spec enmienda la 001** (Redirect Inspector, FR-031 y FR-035) y precisa la **011** (Smart Check,
fase 2). No añade herramientas ni endpoints.

**Lo que no cambia**:

- **No se guardan ni se envían cookies** (001, Principio V): el analizador sigue sin cookies. R6 solo
  nota que una respuesta **fijó** una; nunca lee, guarda, registra ni devuelve su nombre ni su valor.
- **No se hace ninguna petición nueva**: las tres señales salen de las respuestas que la cadena ya
  recibe.
- **La protección SSRF no cambia** (Principio V).
- **Ningún nivel significa «seguro»**, y Security Analysis y URL Reputation siguen sin nivel (011
  FR-063). Ninguna de las tres señales es un veredicto.
- **La lista de acortadores conocidos no cambia** ni se amplía sola con lo que R3 reconozca: sigue
  siendo un dato del catálogo, revisado por una persona.
- **Nada se registra**: ni URLs, ni IPs, ni cabeceras (regla 5 del proyecto).

**Queda fuera**:

- **Seguir el bucle con cookies**, es decir, guardar la cookie y repetir la petición. Cambiaría lo que
  el analizador es (un cliente sin estado) y lo que cuenta como dato guardado.
- **Añadir a la lista** los acortadores que R3 reconozca, de forma automática.
- **Las demás candidatas del anexo A**: R5 (formulario que se envía al cargar), y T4 del compendio de
  seguimiento.
- **Columnas nuevas en el CSV de los informes** (008): el recuento de dominios y las marcas nuevas
  viajan en el resultado guardado, pero el formato del CSV no cambia en esta spec.

## Clarifications

### Session 2026-12-17

Decisiones tomadas al redactar esta spec, a partir del compendio y del código:

- Q: ¿Qué cuenta como «dominio distinto» en R4? → A: El dominio registrable de cada dirección pedida
  en la cadena, incluida la de origen y la última alcanzada, como la marca `domain-change` (001
  FR-035). Una dirección sin dominio registrable (una IP) cuenta por su host. `example.com` →
  `www.example.com` es un solo dominio.
- Q: ¿R4 sube el nivel de Smart Check? → A: No. Cambiar de sitio es normal (un acortador ya es un
  cambio); el recuento es contexto para la persona y nunca cambia el nivel.
- Q: ¿Cuándo es un bucle «por cookie» en R6? → A: Cuando la cadena termina en bucle y alguna de las
  respuestas que forman el bucle fijó una cookie. Sin cookie en el bucle, sigue siendo un bucle sin
  más.
- Q: ¿Qué nivel da Smart Check a un bucle por cookie? → A: «Incompleto» (decisión de la persona), como
  la verificación anti-robots de la 013: el destino no se vio por una limitación del analizador. Se
  acepta que un atacante pueda fijar una cookie para que su bucle pase de amarillo a «incompleto»:
  sigue sin ser «sin señales» y sigue diciendo que el destino no se ha visto.
- Q: ¿R3 marca solo el primer salto, como propone el compendio? → A: No: cualquier salto que cumpla
  sus condiciones (decisión de la persona), para cubrir el acortador sobre acortador (compendio, 1.7).
  El riesgo de falsos positivos lo mide SC-004.
- Q: ¿R3 mira el contenido del cuerpo de la redirección? → A: No: el analizador no lee el cuerpo de un
  `3xx` (001 FR-033) y esta spec no lo cambia. «Sin contenido propio» significa que el salto es una
  redirección HTTP inmediata, sin página intermedia.
- Q: ¿R3 vale para un acortador que ya está en la lista? → A: No: ese ya se reconoce por su nombre
  (011, fase 1). R3 solo marca lo que la lista no conoce, para no decir lo mismo dos veces.
- Q: ¿Un bucle de redirecciones por script cuenta como bucle por cookie? → A: No (decisión de la
  persona del 2026-12-17, tras T039): solo los bucles en los que todos los saltos son redirecciones
  HTTP, `3xx` o la cabecera `Refresh`, en las que la cookie vuelve con la petición siguiente. Un
  bucle con algún salto por script o `meta refresh` sigue siendo `loop`: lo más probable es que el
  analizador siga scripts condicionales que un navegador no ejecutaría juntos
  (`validation/cookie-loops.md`).
- Q: ¿Qué se hace con la etapa C, que no cumple SC-004? → A: Se retira de la 016 (decisión de la
  persona del 2026-12-17). Se implementó y midió (T054): la marca salía en 30 de 35 acortadores no
  listados (86 %), pero también en 19 de 29 enlaces legítimos (66 %, el límite era el 5 %). Casi todos
  son cambios de dominio o alias que conservan la ruta (`twitter.com/nasa` → `x.com/nasa`,
  `fb.com/help` → `facebook.com/help`), que por su forma son iguales a un acortador, y ningún ajuste de
  la ruta corta los separa (`validation/shortener-like.md`). La US3, FR-020–FR-024 y SC-004 quedan
  como registro y no se implementan; volver a R3 exige otra señal y una spec nueva.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Cuántos sitios recorre el enlace (Priority: P1) — etapa A

Alguien comprueba en Smart Check un enlace recibido por un mensaje. La cadena pasa por un acortador,
dos dominios intermedios que nadie conoce y llega a una página. Hoy solo se ve el sitio final y, en
Redirect Inspector, una marca «Cambia de sitio» en cada salto. Debe ver de un vistazo que el enlace
atravesó cuatro sitios distintos antes de llegar.

**Why this priority**: es la más barata y la que más se ve: todas las cadenas con más de un salto la
muestran. El rebote por dominios intermedios es una técnica de evasión conocida (compendio, 3.5), y
hoy la persona tiene que contar las marcas para notarlo.

**Independent Test**: seguir una cadena de prueba que atraviesa tres dominios registrables y uno
repetido con otro subdominio, y comprobar que Redirect Inspector y Smart Check dicen «3».

**Acceptance Scenarios**:

1. **Given** una cadena `a.example` → `b.example` → `www.b.example` → `c.example`, **When** se
   inspecciona, **Then** Redirect Inspector dice que pasa por 3 sitios distintos.
2. **Given** la misma cadena, **When** se comprueba en Smart Check (fase 2), **Then** el apartado
   «Dónde termina» dice que el enlace pasó por 3 sitios, y el nivel es el mismo que sin esta spec.
3. **Given** una cadena que no sale de su dominio (`example.com` → `www.example.com/inicio`), **When**
   se inspecciona, **Then** no se muestra el recuento como algo a notar (un solo sitio).
4. **Given** una cadena que termina antes de llegar (bloqueada, bucle, plazo vencido), **When** se
   inspecciona, **Then** el recuento cuenta los sitios recorridos hasta ahí y dice que la cadena no
   llegó.

---

### User Story 2 - El sitio exige cookies, no está roto (Priority: P2) — etapa B

Alguien inspecciona el enlace de una tienda o de un periódico legítimo. El sitio responde fijando una
cookie y redirigiendo a la misma dirección, para comprobar que el navegador acepta cookies. El
navegador de la persona la guarda y entra; el analizador no guarda cookies y vuelve a recibir la misma
redirección. Hoy el producto dice «las redirecciones forman un bucle», y Smart Check da amarillo. Debe
decir que el sitio exige cookies y que por eso el analizador no pudo ver el destino.

**Why this priority**: es un falso positivo honrado (compendio, 3.4): el sitio no hace nada malo y el
mensaje actual sugiere lo contrario. Corrige un texto que hoy confunde, con un coste bajo.

**Independent Test**: seguir una URL de prueba que responde con una redirección a sí misma y una
cabecera que fija una cookie, y comprobar que Redirect Inspector dice que el sitio exige cookies y que
Smart Check da «incompleto».

**Acceptance Scenarios**:

1. **Given** una respuesta que fija una cookie y redirige a su propia dirección, **When** se
   inspecciona, **Then** la cadena se detiene, y el final dice que el sitio exige cookies y que el
   destino no se ha visto, no que hay un bucle.
2. **Given** un bucle `A → B → A` en el que la respuesta de `B` fija una cookie, **When** se
   inspecciona, **Then** se trata igual que el caso anterior.
3. **Given** un bucle `A → B → A` sin ninguna cookie, **When** se inspecciona, **Then** sigue siendo un
   bucle, como hoy, con el mismo nivel en Smart Check.
4. **Given** una cadena que fija cookies en saltos que no forman parte del bucle (`X` fija una y lleva
   a `A → B → A`), **When** se inspecciona, **Then** sigue siendo un bucle sin más.
5. **Given** cualquiera de estos casos, **When** se mira la respuesta de la API, **Then** no aparece el
   nombre ni el valor de ninguna cookie.

---

### User Story 3 - Un acortador que la lista no conoce (Priority: P3) — etapa C, **retirada el 2026-12-17**

> Retirada por no cumplir SC-004 (Clarifications): esta historia queda como registro y no se
> implementa.

Alguien comprueba `https://go.tienda-ejemplo.com/xk2` en Smart Check. Es un acortador de marca
(o uno que el atacante instaló en su propio dominio), pero su nombre no está en la lista, así que la
fase 1 lo juzga por su nombre y no avisa de que el destino está oculto. Al seguir la cadena, el primer
salto es una redirección inmediata a otro sitio con una ruta corta: se comporta como un acortador. Debe
verse esa marca, como información, en Redirect Inspector y en Smart Check.

**Why this priority**: completa lo que la lista no puede cubrir (compendio, 1.3 y 1.4), pero es la que
más riesgo tiene de marcar redirecciones legítimas, así que va la última y se mide antes de
publicarse.

**Independent Test**: seguir una URL de prueba cuyo primer salto es una redirección `301` inmediata
desde una ruta corta a otro dominio registrable, y comprobar que el salto lleva la marca; y seguir una
redirección de marca legítima (`example.com/tienda` → `shop.example.com`) y comprobar que no la lleva.

**Acceptance Scenarios**:

1. **Given** un enlace no listado cuya respuesta es una redirección HTTP inmediata desde una ruta corta
   a otro dominio registrable, **When** se inspecciona, **Then** ese salto lleva la marca «se comporta
   como un acortador».
2. **Given** el mismo enlace, **When** se comprueba en Smart Check (fase 2), **Then** aparece como
   información en «destino oculto», y el nivel es el mismo que sin esta spec.
3. **Given** un enlace de un acortador que **sí** está en la lista, **When** se inspecciona, **Then** no
   lleva la marca nueva: ya se reconoce por su nombre.
4. **Given** una redirección dentro del mismo dominio registrable, o desde una ruta larga y
   descriptiva, **When** se inspecciona, **Then** no lleva la marca.
5. **Given** una página intermedia (`meta refresh`, script, enlace de salida), **When** se inspecciona,
   **Then** no lleva la marca: no es una redirección HTTP inmediata.

---

### Edge Cases

- **Cadena de un solo salto** (la dirección pedida es el destino): un sitio. No se muestra como algo a
  notar.
- **Cadena que vuelve a un dominio ya visitado** (`a` → `b` → `a`, sin bucle porque cambia la ruta):
  cuenta 2 sitios, no 3.
- **Dirección con IP** en algún salto: cuenta por su host, como un sitio más.
- **Salto bloqueado por la protección SSRF**: su dominio cuenta como recorrido (se intentó), igual que
  hoy aparece en la lista de saltos.
- **Bucle por cookie en un sitio malicioso**: un atacante puede fijar una cookie a propósito para que
  su bucle se lea como «exige cookies» y pase de amarillo a «incompleto». El resultado sigue sin ser
  «sin señales» y sigue diciendo que el destino no se ha visto.
- **Cookie fijada con la cabecera repetida o vacía**: cuenta la presencia de la cabecera, sin mirar su
  contenido.
- **Bucle que se corta por el máximo de saltos** antes de repetirse: es `max-hops`, como hoy; R6 solo
  actúa sobre un bucle detectado.
- **Acortador encadenado** (un acortador no listado que lleva a otro): cada salto se evalúa por su
  cuenta.
- **Redirección de idioma o de región** desde una ruta corta a otro dominio del mismo grupo
  (`marca.com/es` → `marca.es`): es un falso positivo posible de R3; se mide en la validación
  (SC-004) y, al ser información, no cambia el nivel.
- **Resultados guardados antes de esta spec** (historial, lotes): se muestran como se guardaron, sin
  recuento ni marcas nuevas; nunca se recalculan.

## Requirements *(mandatory)*

### Functional Requirements

**Etapa A — dominios de la cadena (R4)**

- **FR-001**: El resultado de seguir una cadena MUST incluir cuántos dominios registrables distintos
  recorrió, contando la dirección de origen y cada dirección pedida después, con la misma regla de
  dominio que la marca de cambio de sitio (001 FR-035). Una dirección sin dominio registrable cuenta
  por su host.
- **FR-002**: Redirect Inspector MUST mostrar ese recuento junto al resumen de la cadena cuando sea 2
  o más, también si la cadena no llegó a su destino.
- **FR-003**: Smart Check (fase 2) MUST mostrar el recuento en el apartado del destino cuando sea 2 o
  más, y MUST NOT cambiar el nivel por él.
- **FR-004**: Toda herramienta que ya devuelve la cadena por la API (Redirect Inspector, la sonda de
  cadena de la v2 y Smart Check) MUST devolver el recuento con el mismo nombre y significado.

**Etapa B — bucle por cookie (R6)**

- **FR-010**: Cuando una cadena termine en bucle (001 FR-031) y alguna de las respuestas que forman el
  bucle haya fijado una cookie, el resultado MUST distinguirlo del bucle sin cookie con un motivo
  propio y un código de mensaje público. Solo cuenta si todos los saltos del bucle son redirecciones
  HTTP (`3xx` o la cabecera `Refresh`); con algún salto por script o `meta refresh`, sigue siendo un
  bucle (precisado el 2026-12-17).
- **FR-011**: Redirect Inspector MUST decir, en ese caso, que el sitio exige cookies, que el
  analizador no las guarda y que por eso el destino no se ha visto.
- **FR-012**: Smart Check MUST dar «incompleto» por ese motivo, como por una verificación anti-robots
  (013): el destino no se ha visto por una limitación del analizador, no por una señal contra el
  enlace. MUST NOT dar «sin señales de alarma». Una señal roja o amarilla de otro apartado sigue
  mandando.
- **FR-013**: Para decidirlo, el núcleo MUST mirar solo si una respuesta fijó alguna cookie. El nombre
  y el valor de una cookie MUST NOT guardarse, registrarse, devolverse ni mostrarse, y MUST NOT
  enviarse en ninguna petición posterior.

**Etapa C — acortador por su comportamiento (R3)**, **retirada el 2026-12-17**: FR-020–FR-024 quedan como registro y
no se implementan (Clarifications).

- **FR-020**: Un salto MUST llevar la marca «se comporta como un acortador» cuando se cumplan todas
  estas condiciones: su dirección no está en la lista de acortadores del catálogo; la respuesta es una
  redirección HTTP con destino (`301`, `302`, `303`, `307` o `308`, las que Redirect Inspector ya
  sigue; el `303` lo añadió el plan, research R5); ese destino es de otro dominio
  registrable; y la ruta de la dirección pedida es corta, con la definición de «corta» que fije el plan
  y que se mide en SC-004.
- **FR-021**: La marca MUST aplicarse a cualquier salto de la cadena que cumpla FR-020, no solo al
  primero, para cubrir el acortador sobre acortador y el no listado que aparece tras uno listado.
- **FR-022**: Redirect Inspector MUST mostrar la marca en el salto, como la de cambio de sitio.
- **FR-023**: Smart Check (fase 2) MUST mostrarla como información en el apartado «destino oculto»,
  con efecto informativo en la tabla de niveles: MUST NOT cambiar el nivel.
- **FR-024**: Los textos de la marca MUST decir que el salto **se comporta** como un acortador, nunca
  que **es** uno, ni que el enlace sea dañino.

**Común**

- **FR-030**: Las tres señales MUST decidirse en la lógica pura que sigue la cadena, con lo que el
  adaptador de red ya entrega; MUST NOT añadirse peticiones, ni plazo, ni lectura de cuerpos.
- **FR-031**: Cada señal nueva MUST tener su texto en español, inglés y alemán estándar suizo en la
  web, y en español e inglés en la API (`?lang`), con sus códigos públicos.
- **FR-032**: Las condiciones nuevas que entran en la tabla de niveles de Smart Check (FR-012 y FR-023)
  MUST ser datos del catálogo, como las demás, con su efecto, su apartado y su herramienta.
- **FR-033**: Los resultados guardados antes de cada etapa (historial, lotes, informes) MUST mostrarse
  como se guardaron, sin el recuento ni las marcas nuevas, y MUST NOT recalcularse.

### Key Entities

- **Cadena de redirecciones** (001): gana el recuento de dominios distintos (etapa A) y, cuando
  termina en bucle, el motivo «exige cookies» (etapa B).
- **Salto** (001): gana la marca «se comporta como un acortador» (etapa C) y, solo dentro del núcleo,
  el dato de si su respuesta fijó una cookie, que no se devuelve.
- **Tabla de niveles de Smart Check** (011, catálogo): gana la condición del bucle por cookie y la del
  acortador por comportamiento.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001** (A): En el 100 % de las cadenas del corpus de pruebas, el recuento de dominios coincide
  con el que da contar a mano los dominios registrables distintos de sus saltos.
- **SC-002** (A, B, C): Ninguna de las tres señales cambia el tiempo de seguir una cadena de forma
  medible: el p95 de Redirect Inspector y de la fase 2 de Smart Check sobre la lista de referencia
  sigue dentro de los objetivos de la 001 y de la 011.
- **SC-003** (B): En el 100 % de los bucles de prueba con una cookie fijada dentro del bucle, el
  resultado dice que el sitio exige cookies; en el 100 % de los bucles sin cookie, sigue diciendo
  «bucle». Ninguna respuesta de la API ni ningún registro contiene el nombre o el valor de una cookie.
- **SC-004** (C, retirado el 2026-12-17: no se cumplió, 86 % y 66 %): Sobre un conjunto de al menos 30 acortadores reales que no están en la lista (de
  marca o autoalojados), la marca sale en al menos el 80 %; sobre un conjunto de al menos 100 enlaces
  legítimos con redirección (de marca, de idioma, de inicio de sesión), sale como mucho en el 5 %. Los
  dos conjuntos y sus cifras quedan registrados en la validación de la feature.
- **SC-005** (A, B, C): El nivel de Smart Check de todas las cadenas del corpus de la 011 que no
  terminan en bucle es el mismo antes y después de esta spec.

## Assumptions

- La regla de dominio registrable es la que ya usa la marca de cambio de sitio (001 FR-035), con la
  misma lista de sufijos públicos; esta spec no la cambia.
- El adaptador de red ya entrega al núcleo las cabeceras de cada respuesta, sin registrarlas ni
  devolverlas (013, FR-012 y research R4). Saber si se fijó una cookie no exige cambiarlo.
- El cuerpo de las respuestas `3xx` no se lee (001 FR-033), así que R3 no puede usar «sin contenido»
  más allá de «redirección HTTP inmediata». Si la validación de SC-004 mostrara que hace falta, se
  vuelve a la spec antes de leerlo.
- Cada etapa cambia el contrato `/v1` como una versión MINOR, porque solo añade campos y valores, como
  las etapas de la 012; las que añaden condiciones a la tabla de niveles suben también el catálogo de
  reglas como MINOR.
- Los conjuntos de enlaces reales de SC-004 se reúnen durante la implementación de la etapa C, como
  `validation/real-links.md` en la 015, y nunca incluyen datos personales.
- La feature actualiza en la misma entrega las filas de cobertura 1.3, 1.4, 3.4 y 3.5 y las candidatas
  R3, R4 y R6 del compendio de acortadores (013 FR-005).
