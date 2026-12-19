# Feature Specification: El formulario que se envía al cargar

**Feature Branch**: `017-auto-submit-form`

**Created**: 2026-12-18

**Status**: Draft

**Input**: User description: "Formulario que se envía al cargar (candidata R5 del compendio
`docs/compendio-acortadores-redirecciones.md`, técnica 5.5). Enmienda la 001 (Redirect Inspector) y
precisa la 011 (Smart Check, fase 2), sin herramientas ni endpoints nuevos y sin ninguna petición más.
Cuando una página de la cadena contiene un formulario que un script de la propia página envía al
cargar, Redirect Inspector lo detecta en el núcleo, igual que el script calculado de la 013: informa
del salto hacia el `action` del formulario como detectado y nunca lo envía. La cadena termina como
incompleta, con un motivo de fin propio y sin destino final, y Smart Check da «incompleto». Los
valores de los campos nunca se registran, guardan ni devuelven. Se mide con sitios reales antes de
publicar, porque las pasarelas de pago y el inicio de sesión único por SAML usan formularios
autoenviados legítimos. Actualiza la fila 5.5 y la candidata R5 del compendio en la misma entrega."

## Alcance de esta especificación

| Qué pasa hoy | Qué cambia |
|---|---|
| Una página cuyo script envía un formulario en cuanto carga se toma por el destino final: Redirect Inspector dice «Llegó al destino.» y Smart Check juzga esa página, que la persona ni siquiera llega a ver | El envío se **detecta y se informa** como un salto hacia la dirección del formulario, **sin enviarlo**, y la cadena termina como **incompleta**, con su motivo |

El origen, con su ejemplo, está en `docs/compendio-acortadores-redirecciones.md` (técnica 5.5 y
candidata R5 del anexo A), que esta spec no sustituye.

**Por qué ahora**: es la última candidata sin spec de ese compendio, y la misma forma de fallo que la
013 corrigió para el script calculado: una página que se va sola se presenta como destino, y Smart
Check puede decir «sin señales de alarma» sobre ella, que es lo que prohíbe 011 FR-025. La técnica
sirve además para **llevarse datos**: el formulario puede enviar al sitio del atacante lo que la
página haya puesto en sus campos.

**Esta spec enmienda la 001** (Redirect Inspector, FR-033 y FR-037) y precisa la **011** (Smart
Check, FR-025). No añade herramientas ni endpoints, ni hace ninguna petición que no se haga hoy.

**Lo que no cambia**:

- **No se ejecuta código del destino y no se envía nada** (001, FR-033). Enviar un formulario es una
  acción, no una lectura: puede iniciar sesión, pagar o entregar datos. El formulario se lee, nunca se
  envía, ni siquiera con los campos vacíos.
- **La protección SSRF no cambia** (Principio V): como el salto no se sigue, no hay conexión nueva que
  validar.
- **Ningún nivel significa «seguro»**, y Security Analysis y URL Reputation siguen sin nivel (011
  FR-063).
- **Nada se registra**: ni URLs, ni IPs, ni nada del formulario (Principio V).

**Queda fuera**:

- **Un formulario que la persona envía** (inicio de sesión, búsqueda, pago con botón). Esa página
  **es** el destino y se analiza como hoy.
- **Ejecutar el script para saber qué formulario envía o con qué valores.** Lo que no se puede leer
  sin ejecutar código no se adivina (FR-013).
- **El marco a pantalla completa** (compendio, técnica 5.7), que no es una redirección.

## Clarifications

### Session 2026-12-18

Decisiones tomadas al redactar esta spec, a partir del compendio, de la 013 y del código:

- Q: ¿Se sigue el salto del formulario, aunque sea con una petición `GET` sin campos? → A: No. Seguirlo
  exige enviarlo, y una petición distinta de la que haría el navegador (sin campos o con otro
  método) no muestra lo que vería la persona. Se informa del destino y la cadena termina ahí.
- Q: ¿Qué nivel da Smart Check? → A: «Incompleto», como el script calculado (013 FR-030): no es una
  señal contra el enlace, porque los sitios legítimos lo usan, sino un destino que no se llegó a ver.
- Q: ¿Cuenta el envío desde el atributo `onload` de `<body>`? → A: Sí. A diferencia de `onclick`, se
  ejecuta al cargar, y es la forma más común de los formularios autoenviados (los de SAML, por
  ejemplo).
- Q: ¿Se muestran los campos del formulario? → A: No, ni sus nombres ni sus valores. Llevan a menudo
  tokens o datos de sesión (`SAMLResponse`, firmas de pago). Solo se informa del método y de la
  dirección.
- Q: ¿URL Reputation busca también la dirección del formulario, que no se llegó a visitar? → A: Sí
  (confirmado por la persona el 2026-12-18). Es a donde iría la persona, y la búsqueda es local, sin
  red (FR-022).
- Q: ¿Se acepta que los formularios autoenviados legítimos (SAML, pasarelas de pago) pasen a
  «incompleto»? → A: Sí (confirmado por la persona el 2026-12-18), con la razón de 013 FR-030, y se
  mide antes de publicar (SC-003).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Un formulario que se envía solo no es el destino (Priority: P1)

Alguien recibe un enlace por un mensaje y pulsa «Comprobar el enlace» en Smart Check. La página
a la que lleva tiene un formulario oculto que un script envía en cuanto carga, hacia otro sitio: la
persona solo vería, un instante, una página en blanco antes de llegar a ese otro sitio. Hoy Smart
Check juzga la página en blanco y puede decir «sin señales de alarma». Debe decir que la página envía
un formulario al cargar, que no lo envía, a qué sitio lo enviaría y que por eso no pudo ver el destino.

**Why this priority**: es el caso en que el producto puede afirmar algo falso («sin señales») sobre un
enlace que la persona está a punto de abrir, y el único valor de esta spec. Sin ella, el compendio
sigue marcando la técnica 5.5 como no cubierta.

**Independent Test**: seguir una URL de prueba que responde `200` con un formulario y un script que lo
envía al cargar hacia otro dominio, y comprobar que Smart Check da «incompleto» con su motivo y el
dominio del formulario, y que Redirect Inspector dice que se detuvo ahí.

**Acceptance Scenarios**:

1. **Given** una página con `<form id="f" method="post" action="https://example.net/recoger">` y
   `<script>document.getElementById("f").submit()</script>`, **When** se inspecciona en Redirect
   Inspector, **Then** el último salto es el envío del formulario, con su método (`POST`) y su
   dirección (`https://example.net/recoger`), marcado como detectado y no enviado, y el final dice que
   la cadena se detuvo porque el formulario no se envía.
2. **Given** la misma página, **When** se comprueba en Smart Check, **Then** el nivel es «incompleto»,
   el motivo dice que la página envía un formulario al cargar y que no se envía, y se muestra como
   texto el dominio al que lo enviaría (`example.net`).
3. **Given** una página con `<body onload="document.forms[0].submit()">` y un formulario, **When** se
   inspecciona, **Then** se detecta igual que en el escenario 1.
4. **Given** una página de inicio de sesión con un formulario que solo se envía al pulsar su botón,
   **When** se inspecciona, **Then** la cadena llega a su destino como hoy y el nivel se decide como
   hoy.
5. **Given** una cadena que termina en un formulario autoenviado y tiene un salto anterior en una lista
   de reputación, **When** se comprueba en Smart Check, **Then** manda el rojo de la reputación: lo
   que se sabe pesa más que lo que no se pudo ver.

---

### User Story 2 - Los campos del formulario no salen del analizador (Priority: P2)

Quien analiza un enlace cuya página envía al cargar un formulario con campos ocultos (un token de
sesión, una respuesta firmada) no debe encontrar esos valores en el resultado, ni en el historial, ni
en un informe, ni en ningún registro del servidor.

**Why this priority**: sin ella, la US1 podría exponer datos de terceros que la página traía. Va
después porque es una garantía sobre la US1, no un resultado por sí misma.

**Independent Test**: seguir una página de prueba cuyo formulario autoenviado lleva campos ocultos con
valores reconocibles, y comprobar que ninguno aparece en la respuesta, en el resultado guardado en el
historial, en el informe ni en los registros.

**Acceptance Scenarios**:

1. **Given** un formulario autoenviado con `<input type="hidden" name="SAMLResponse" value="…">`,
   **When** se inspecciona, **Then** la respuesta no contiene ni el nombre ni el valor del campo.
2. **Given** el mismo resultado guardado en el historial y exportado en un informe, **When** se
   consultan, **Then** tampoco los contienen.
3. **Given** la misma petición, **When** se revisan los registros del servidor, **Then** no contienen
   nada del formulario.

---

### Edge Cases

- **Formulario sin `action`, o con `action` vacío**: el navegador lo envía a la propia página. Se
  informa del salto hacia la dirección de la página y la cadena termina igual, como incompleta.
- **`action` relativo**: se resuelve contra la dirección de la página (y su `<base>`, si la hay), como
  el navegador.
- **`action` hacia un esquema que no es `http` ni `https`** (`javascript:`, `data:`): se informa como
  bloqueado, igual que cualquier salto con ese esquema, sin destino que mostrar.
- **Método `GET`**: el navegador añadiría los campos a la dirección. Se muestra solo la dirección del
  `action`, sin los campos (FR-015).
- **Varios formularios en la página**: cuenta el que el script envía. Si no se puede saber cuál sin
  ejecutar código (una referencia calculada), se informa del envío **sin destino**, como el script
  calculado, y la cadena termina igual.
- **El formulario apunta a un marco** (`target` con el nombre de un `<iframe>`): la página no se va;
  se envía dentro del marco. No cuenta como salto, y la página es el destino.
- **Envío dentro de un manejador de eventos** (`onclick`, `onsubmit`) **o de una función que solo se
  define**: no cuenta, con la misma regla «al cargar» de 013 FR-030.
- **Envío retrasado** (`setTimeout(() => f.submit(), 3000)`): cuenta, como cuenta un `meta refresh`
  con retardo, porque el navegador llegaría allí.
- **`<noscript>` con un botón de envío** (frecuente en las páginas de SAML): no cambia nada; lo que
  cuenta es el script.
- **La misma página redirige además por otro medio** (`Location`, `Refresh`, `meta refresh` o script
  literal): se sigue uno solo, con la precedencia de FR-012.
- **Cadenas guardadas antes de esta spec** en el historial o en informes: conservan el resultado que
  se midió aquel día; no se reanalizan (007, 008).

## Requirements *(mandatory)*

### Functional Requirements

**Comunes**

- **FR-001**: Todo lo que decide si una página envía un formulario al cargar, a dónde y qué motivo de
  fin da MUST decidirse en la lógica pura de Redirect Inspector, sin red, sin reloj y sin textos; el
  adaptador de red solo entrega lo que observó (001, research R13).
- **FR-002**: El cambio MUST aplicarse a todo lo que sigue cadenas con esa lógica: Redirect
  Inspector, las herramientas de la v2 que siguen la cadena (HTTP Headers, Metadata y Security
  Analysis), URL Reputation, la fase 2 de Smart Check y los lotes, para que todas analicen el mismo
  final (001, FR-037a).
- **FR-003**: El nuevo motivo de fin MUST tener un código estable y su texto en `packages/i18n`, en
  español e inglés, y en el alemán de la web (014). Los códigos MUST NOT cambiar de significado
  después de publicarse (Principio X).
- **FR-004**: Los cambios en el contrato público (`/v1`) MUST ser compatibles (Principio IV): un valor
  nuevo en un enumerado publicado es MINOR, como en la 013 y la 016.
- **FR-005**: El compendio `docs/compendio-acortadores-redirecciones.md` MUST actualizarse en la misma
  entrega: la fila 5.5 de la cobertura, la fila 1.5 donde cita R5 y la candidata R5 del anexo A (013
  FR-005).

**Detección**

- **FR-010**: Cuando la respuesta es una página HTML con un formulario que un script de la propia
  página envía **al cargar**, Redirect Inspector MUST informar del envío como un salto **detectado y
  no seguido**, con el método del formulario y su dirección de destino, y la cadena MUST terminar ahí
  como **incompleta**, con un motivo de fin propio y sin destino final.
- **FR-011**: Cuentan como envío al cargar, como mínimo: la llamada a `submit()` o `requestSubmit()`
  sobre un formulario que se puede identificar sin ejecutar código (por su `id`, su `name`, su
  posición en `document.forms` o una variable asignada con uno de esos), en el nivel superior de un
  script, en una función que se invoca a sí misma, en una que se pasa a un temporizador o a una
  promesa, o en el atributo `onload` de `<body>`. MUST NOT contar la llamada dentro de otros
  manejadores de eventos (`onclick`, `onsubmit`…) ni dentro de una función que solo se define, por la
  regla «al cargar» de 013 FR-030. *Precisado en el plan* (research R2): los manejadores de `load` y
  `DOMContentLoaded` sí cuentan, porque se ejecutan al cargar sin que nadie haga nada; y una llamada a
  `submit()` con argumentos no cuenta, porque registra un manejador en lugar de enviar.
- **FR-012**: Si una misma respuesta tiene varias formas de redirigir, MUST seguirse o informarse una
  sola, con la precedencia actual (001 FR-037a, 013 FR-012) y el envío del formulario en el lugar que
  ocupa en el navegador. Ese lugar MUST confirmarse contra los navegadores actuales en la
  investigación del plan, como se hizo con la cabecera `Refresh` (013, T039). *Confirmado el
  2026-12-18* (T003, Chrome 159; Safari no probado): el envío al cargar gana a `Refresh` y a `meta
  refresh` salvo si va en un temporizador más largo que su retraso, y frente a una asignación a
  `location` gana la primera en el orden del script (research R3). *Ampliado el 2026-12-18* (T022a,
  decisión de la persona): la misma regla vale para la asignación a `location`, que desde la 001
  perdía frente a `meta refresh`; enmienda 013 FR-012.
- **FR-013**: Si el script envía un formulario pero no se puede saber cuál sin ejecutar código, el
  salto MUST informarse **sin destino** y la cadena MUST terminar igual. MUST NOT adivinarse el
  formulario.
- **FR-014**: La dirección del formulario MUST resolverse como la resolvería el navegador: `action`
  relativo contra la dirección de la página y su `<base>`, y `action` ausente o vacío como la propia
  página. Un formulario cuyo `target` es un marco de la página MUST NOT contar como salto.
  *Precisado en el plan* (research R4): tampoco cuentan `target="_blank"`, porque la página no se va,
  ni `method="dialog"`, que no navega.

**Privacidad**

- **FR-015**: Del formulario solo MUST leerse lo necesario para FR-010–FR-014: el método, la
  dirección y el destino del envío. Los nombres y los valores de sus campos MUST NOT guardarse,
  registrarse, devolverse ni enviarse a ningún sitio, tampoco con el método `GET`, en el que se
  muestra solo la dirección del `action`. Una prueba MUST vigilarlo en la respuesta, en el historial,
  en los informes y en los registros.

**Resultado**

- **FR-020**: **Redirect Inspector** MUST mostrar el salto con su método y su dirección, decir que el
  formulario se detectó y no se envió, y que la cadena se detuvo porque el analizador no envía
  formularios.
- **FR-021**: **Smart Check** MUST dar el nivel **«incompleto»** cuando la cadena termina en un
  formulario autoenviado, con su motivo propio, y MUST mostrar como texto el dominio de la dirección
  del formulario, si la hay. Una fila nueva de `packages/rules/data/check/levels.json` MUST declarar
  ese efecto, en el apartado «destino». MUST NOT dar «sin señales de alarma» (011 FR-025), y los rojos
  y amarillos que ya hubiera MUST mantenerse por encima de «incompleto», como hoy.
- **FR-022**: **URL Reputation** MUST buscar en las listas, además de todos los saltos alcanzados, la
  dirección del formulario, porque es a donde iría la persona. La búsqueda es local y no envía nada
  (010). Como la página de destino no se llegó a ver, la comprobación de la cadena MUST seguir siendo
  incompleta.
- **FR-023**: Las herramientas de la v2 que analizan la respuesta final (HTTP Headers, Metadata y
  Security Analysis) MUST decir que lo analizado es una página que envía un formulario y no el
  destino, como con los demás finales que no son destino (013 FR-027).

### Key Entities

- **Cadena de redirecciones**: la que ya existe en Redirect Inspector. Gana un motivo de fin
  (formulario autoenviado) y, en el último salto, el método y la dirección del formulario. Las cadenas
  ya guardadas no cambian.
- **Fila de nivel**: la de `levels.json` que ya existe; se añade una para el motivo de fin nuevo, con
  efecto «incompleto».

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 100 % de un conjunto de al menos 12 páginas de prueba con un formulario autoenviado,
  en las variantes de FR-011 y FR-014, se detecta con el método y la dirección que usaría el navegador;
  y el 100 % de al menos 8 páginas de prueba con las variantes que no cuentan (manejador de clic,
  función que solo se define, `target` a un marco, formulario sin script) llega a su destino como hoy.
- **SC-002**: Ninguna comprobación de Smart Check cuya cadena termine en un formulario autoenviado da
  «sin señales de alarma»: el 100 % da «incompleto» o un nivel más grave.
- **SC-003**: Antes de publicar, sobre al menos 30 páginas reales con formularios que la persona envía
  (inicio de sesión, búsqueda, suscripción, pago) que hoy llegan a su destino, **ninguna** pasa a
  «incompleto». Y sobre al menos 10 páginas reales con formularios autoenviados legítimos (SAML,
  pasarelas de pago), el resultado de cada una queda registrado, para saber cuántas pasan a
  «incompleto».
- **SC-004**: El conjunto de referencia de Smart Check (011, SC-003) se amplía con al menos un caso del
  motivo de fin nuevo, y el 100 % de sus URLs sigue obteniendo el nivel que fija la tabla de niveles.
- **SC-005**: Ninguno de los nombres ni de los valores de los campos de las páginas de prueba de SC-001
  aparece en las respuestas, en el historial, en los informes ni en los registros.
- **SC-006**: Las pruebas de Redirect Inspector que existen hoy pasan sin modificarse, salvo las que
  describen exactamente el comportamiento que esta spec cambia, que se actualizan con su motivo.
- **SC-007**: La fase 2 de Smart Check sigue dentro de su presupuesto de tiempo (011, SC-002) con el
  cambio activo.
- **SC-008**: Ningún texto nuevo contiene «seguro» o «fiable», ni sus equivalentes en inglés y alemán
  (011, SC-005 sigue pasando).

## Assumptions

- **Sitios legítimos que pasan a «incompleto»**: los inicios de sesión único por SAML con envío por
  formulario y algunas pasarelas de pago envían un formulario al cargar. Con esta spec, una cadena que
  termina en una de esas páginas pasa de juzgarse sobre ella a «incompleto». Se acepta por la misma
  razón que en 013 FR-030: no se llegó a donde iría la persona. SC-003 mide cuántas son antes de
  publicar.
- **Un enlace recibido por un mensaje rara vez termina en una de esas páginas**: suelen ser pasos
  intermedios de un flujo que la persona ya inició en el navegador, no el destino de un enlace.
- **Una sola entrega**: la detección, el resultado y la privacidad van juntos; la US2 es una garantía
  de la US1 y no se publica una sin la otra.
- **Versiones**: el contrato `/v1` sube una MINOR (motivo de fin nuevo y su código) y el catálogo una
  MINOR (la fila de `levels.json`). El número lo fija el plan: la 1.14.0 del catálogo y la 1.22.0 del
  contrato se reservaron para la etapa C de la 016, que se retiró sin publicarse.
- **Compatibilidad del SDK**: el motivo de fin es un enumerado publicado en OpenAPI y generado en el
  SDK; el plan lo regenera (`pnpm --filter @urlkit/sdk generate`).
- **Informes y CSV**: el motivo de fin nuevo es un valor nuevo en la columna `stop`, que ya existe; las
  columnas del CSV no cambian (008).
- **Sin cambio de límites**: los plazos, el máximo de saltos y las cuotas siguen como están.
