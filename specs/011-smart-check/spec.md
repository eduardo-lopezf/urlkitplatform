# Feature Specification: Smart Check — comprobación sencilla de un enlace recibido

**Feature Branch**: `011-smart-check`

**Created**: 2026-12-10

**Status**: Draft

**Input**: User description: "Smart Check: herramienta en la página de inicio para personas no
técnicas que reciben un enlace por WhatsApp, SMS o correo. Fase 1 local al pegar (dominio real,
señales de engaño, parámetros de seguimiento con versión limpia, acortadores, esquemas peligrosos),
sustituye la tarjeta de sugerencia actual. Fase 2 solo con botón explícito "Comprobar a dónde lleva"
(redirecciones, destino final, reputación, TLS), con aviso de que comprobar implica visitar el
enlace. Resultado en semáforo asimétrico: rojo (evidencia concreta, p. ej. en lista de reputación) y
amarillo (señales de engaño u ocultación, o reputación no consultada) se afirman; el nivel bueno es
"sin señales de alarma" con aviso fijo, nunca "seguro", y solo tras la fase 2 con reputación
consultada. Lista breve en lenguaje llano y recomendación de herramienta existente para el detalle
(Smart Cleaner, Redirect Inspector, Explain URL, URL Reputation, Security Analysis, URL Diff con dos
URLs). Herramienta registrada con lógica en el núcleo, correspondencia hallazgo→nivel como datos
versionados en el catálogo de reglas, endpoint propio en /v1 que cuenta como un uso, página propia
/[lang]/check además de incrustada en la página de inicio. Precisa como excepción acotada 002 FR-064
y 010 FR-004. Entrega en dos partes: primero solo la fase 1."

## Alcance de esta especificación

Cubre **Smart Check**, la duodécima herramienta: una comprobación pensada para personas sin perfil
técnico que reciben un enlace por un mensaje (WhatsApp, SMS, correo) y quieren saber, antes de
abrirlo, si hay motivos para desconfiar. Responde en lenguaje llano con un **nivel** (ver
«Niveles»), una **lista breve** de lo comprobado y unas **recomendaciones** de las herramientas que
dan el detalle. No inventa comprobaciones: reúne y traduce lo que ya hacen Smart Cleaner, Explain
URL, Redirect Inspector, URL Reputation y la comprobación del certificado.

**Dónde aparece**: es la **acción principal de la página de inicio**, donde sustituye a la tarjeta
de sugerencia actual (001/T097), y tiene además **su propia página**, para poder enlazarla y
compartirla. La cuadrícula de herramientas de la página de inicio no cambia. *(Enmendado el
2026-12-13: la cuadrícula se quitó; ver FR-062.)*

**Dos fases**:

- **Fase 1, sin red**: al pegar el enlace, en el navegador, lo que se sabe sin visitarlo (001,
  FR-006).
- **Fase 2, con red**: solo cuando la persona pulsa «Comprobar a dónde lleva», con un aviso previo de
  que comprobar implica visitar el enlace desde el servidor.

**Niveles** (semáforo asimétrico, Clarifications):

| Nivel | Cuándo | Qué afirma |
|---|---|---|
| **Rojo** («No lo abras») | Hay evidencia concreta de peligro o de engaño deliberado (FR-032) | El motivo concreto, con su fuente |
| **Amarillo** («Ten cuidado») | Hay señales de engaño u ocultación, o la cadena se bloquea (destino interno o privado, bucle) | Cada señal, en lenguaje llano |
| **Pendiente** («Falta comprobar a dónde lleva») | Tras la fase 1, sin señales rojas ni amarillas | Que la URL en sí no muestra señales y que el destino no se ha comprobado |
| **Incompleto** («No pudimos comprobarlo todo») | Tras la fase 2, sin señales rojas ni amarillas, pero sin haber podido consultar ninguna lista de reputación o sin llegar al destino (tiempo agotado, sin respuesta, dominio que no resuelve) | Qué no se pudo comprobar y por qué; nunca verde |
| **Sin señales de alarma** (verde) | Tras la fase 2 completa, con la reputación consultada, sin señales rojas ni amarillas | Que no se encontraron señales, **con el aviso fijo** de que eso no garantiza que sea seguro |

El producto **nunca dice «seguro»**: el nivel bueno es una ausencia de señales, no una garantía.

**Excepción acotada a 002 FR-064 y 010 FR-004**: esas reglas prohíben un veredicto global. Smart
Check es la única herramienta que resume en un nivel, y lo hace dentro de los límites de FR-020 a
FR-025 de esta spec. Security Analysis y URL Reputation **no cambian**: siguen sin nivel, sin nota y
sin veredicto.

Quedan fuera, para especificaciones posteriores: compartir un enlace a Smart Check desde la hoja de
compartir del móvil (instalar la web como aplicación), analizar el texto del mensaje (quién lo envía,
el tono, la urgencia), la antigüedad del dominio, las capturas de pantalla del destino, guardar Smart
Check en el historial (007), usarlo en lotes (005) o en informes (008), y avisos posteriores si el
enlace pasa a estar listado.

**Lo que no cambia**:

- Gratis, sin cuenta y sin publicidad, con límites por visitante anónimo (001, FR-001 y FR-002).
- La página de inicio sigue sin enviar nada a la red sin una acción explícita de la persona.
- Las once herramientas actuales, sus contratos y sus códigos.
- La versión de la API: lo nuevo es una ampliación compatible de `/v1`.

**Orden de entrega** (Clarifications): **primera parte, la fase 1** (historias 1, 2 y 4: sin red,
sin servidor nuevo, sustituye la tarjeta de sugerencia); **segunda parte, la fase 2** (historia 3:
comprobación con red, nivel «sin señales de alarma»). En la primera parte no hay botón «Comprobar a
dónde lleva»: el nivel «Falta comprobar a dónde lleva» remite a Redirect Inspector, que ya revela el
destino, y el botón aparece con la segunda parte.

## Clarifications

### Session 2026-12-10

Decisiones tomadas en la conversación que dio origen a esta spec:

- Q: ¿Página propia o dentro de la página de inicio? → A: En los dos sitios. Es la acción principal
  de la página de inicio, que la incrusta, y tiene página propia para enlazarla.
- Q: ¿Sustituye a la tarjeta de sugerencia de la página de inicio o convive con ella? → A: La
  sustituye. Sus sugerencias (Smart Cleaner, URL Diff, Redirect Inspector) pasan a ser
  recomendaciones de Smart Check.
- Q: ¿La parte con red se lanza sola al pegar? → A: No. Solo con el botón «Comprobar a dónde lleva»,
  por la regla de la página de inicio y porque visitar un enlace puede consumirlo o delatar que se
  abrió.
- Q: ¿Puede decir «seguro»? → A: No. Semáforo asimétrico: rojo y amarillo afirman algo concreto; el
  nivel bueno es «sin señales de alarma», con aviso fijo, y solo tras la fase 2 con la reputación
  consultada. Es una excepción acotada a 002 FR-064 y 010 FR-004, que no cambia Security Analysis
  ni URL Reputation.
- Q: ¿Qué se entrega primero? → A: La fase 1, que no necesita servidor nuevo.

Aclaraciones posteriores (`speckit-clarify`):

- Q: ¿Qué señales de la propia URL, detectadas sin visitarla, bastan para el nivel rojo? → A: El
  esquema peligroso, el homógrafo (dominio entero en otro alfabeto que imita uno latino), la mezcla
  de alfabetos en un nombre del dominio y cualquier texto antes de `@`. Las demás señales de la URL
  (IP en lugar de nombre, codificación excesiva o doble) dan amarillo.
- Q: Si en la fase 2 no se pudo consultar ninguna lista de reputación, ¿qué nivel se muestra? → A: Un
  nivel neutro aparte, «Incompleto» («No pudimos comprobarlo todo»), que dice qué falta. Nunca verde;
  si hay señales rojas o amarillas, manda la más grave. Que falle una comprobación no es una señal
  del enlace.
- Q: Si una lista recoge el dominio del enlace pero no la URL exacta, ¿qué nivel se muestra? → A:
  Rojo, salvo que el dominio sea una plataforma compartida conocida (alojamiento, formularios,
  documentos), que da amarillo. Esas plataformas son una lista versionada del catálogo de reglas.
- Q: ¿Las señales débiles de Explain URL (extensión de dominio de abuso, puerto inusual, URL anidada)
  cambian el nivel? → A: Solo la extensión de dominio de abuso da amarillo; el puerto inusual y la URL
  anidada son informativos y no cambian el nivel.
- Q: Si en la fase 2 la cadena no llega al destino por un fallo de la comprobación (tiempo agotado,
  servidor que no responde, dominio que no resuelve), ¿qué nivel se muestra? → A: «Incompleto», con
  el motivo, como la reputación no consultada. El bloqueo por destino interno o privado y el bucle de
  redirecciones siguen siendo amarillos, porque son conducta del enlace.

### Session 2026-12-11

Surgidas al probar un enlace de paso de Google hacia `correos-entrega.xyz`, que mostraba «Sitio real:
google.com» y, más abajo, «Te lleva a correos-entrega.xyz», con el nivel «Falta comprobar a dónde
lleva»:

- Q: Con un enlace de paso del catálogo, ¿qué dominio se muestra como sitio real? → A: El del destino
  que lleva dentro, que es donde llega la persona. La plataforma del enlace de paso se dice debajo («a
  través de un enlace de paso de Google»), nunca como sitio real (FR-011, FR-072).
- Q: ¿Las señales del destino de un enlace de paso cambian el nivel en la fase 1? → A: Sí, con el
  mismo efecto que tendrían en el enlace pegado, y el motivo dice que están en el destino (FR-015).
  Si no, envolver un enlace malo en uno de Google bastaba para que no saliera ningún aviso.

### Session 2026-12-12

Surgidas al probar `https://lili.ly/1a93d519`, un acortador que lleva a un sitio de encuestas cuyo
subdominio ya no existe. La fase 1 no decía en el título que era un acortador; la fase 2 decía «No
llegamos a ninguna página» y «Pasa por 1 redirecciones antes de llegar», sin decir a qué dirección
llevaba, cuando Redirect Inspector sí la mostraba:

- Q: ¿Qué título lleva la fase 1 de un acortador conocido? → A: «Enlace acortado. Falta comprobar la
  dirección de destino», en lugar del título general de «falta comprobar» (FR-044). El nivel no
  cambia.
- Q: Si la cadena se corta porque el destino no responde, ¿qué se muestra? → A: «El destino no
  responde» como título, el dominio y la última dirección a la que llevaba la cadena, como en
  Redirect Inspector, y el nivel sigue siendo «incompleto» (FR-027a).
- Q: ¿Qué se ofrece cuando el destino sí responde? → A: Un botón «Comprobar seguridad» que abre
  Security Analysis con la dirección final ya escrita, sin ejecutarlo hasta que la persona lo pulse
  (FR-042). Security Analysis no gana un color ni un veredicto (FR-063). Con «sin señales de
  alarma», además, botones a Smart Cleaner con la dirección final y a Redirect Inspector con el
  enlace recibido (FR-045).

### Session 2026-12-16

Surgidas al probar `https://github.com/Taewan-P/gpt_mobile`, un enlace sin ninguna señal. La fase 1
decía «Falta comprobar a dónde lleva», cuando la dirección ya dice a dónde lleva; el botón prometía
solo eso, aunque la comprobación también mira si el enlace funciona y si está en listas de fraudes;
y tras ella se ofrecía Smart Cleaner sin nada que limpiar:

- Q: ¿Qué título lleva la fase 1 de un enlace que no es un acortador conocido? → A: «Sin señales de
  alarma en la dirección. Falta comprobar el enlace» (FR-046). Dice lo que ya se sabe y lo que falta;
  el nivel sigue siendo el mismo, y nunca dice que el enlace sea seguro (FR-036).
- Q: ¿Cómo se llama el botón de la fase 2? → A: «Comprobar el enlace», y el aviso de al lado dice qué
  hace: ver si funciona, a dónde lleva y si aparece en listas de fraudes (FR-020, FR-021).
- Q: ¿Cuándo se ofrece Smart Cleaner tras la fase 2? → A: Solo si la dirección final lleva datos de
  seguimiento según el catálogo, en modo `safe`, con la versión ya limpia (FR-045).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Saber al instante qué dice el propio enlace (Priority: P1)

Una persona recibe por SMS «Su paquete está retenido, pague las tasas aquí: https://…». Copia el
mensaje entero y lo pega en la página de inicio. Sin pulsar nada más ve, en lenguaje llano: a qué
sitio pertenece de verdad el enlace (aunque aparente otro), si tiene señales de engaño, si lleva
datos de seguimiento (con la versión limpia para copiar) y si es un enlace acortado que esconde su
destino. Ve un nivel (rojo, amarillo o «falta comprobar a dónde lleva») y qué hacer a continuación.

**Why this priority**: es lo que más ayuda con menos riesgo: no visita el enlace, no gasta límites,
funciona sin servidor y es la primera parte que se entrega. Sustituye a la tarjeta de sugerencia,
así que la página de inicio no pierde nada.

**Independent Test**: pegar un conjunto de enlaces de prueba en la página de inicio, sin conexión con
la API, y comprobar que cada uno muestra el dominio real, sus señales, su nivel y sus
recomendaciones esperadas, sin ninguna petición de red.

**Acceptance Scenarios**:

1. **Given** un mensaje de texto con un único enlace, **When** se pega, **Then** se extrae el enlace
   y se comprueba ese enlace, mostrando cuál se ha extraído.
2. **Given** un enlace cuyo texto aparenta un sitio pero pertenece a otro (texto antes de `@`,
   letras de otro alfabeto que imitan las latinas), **When** se comprueba,
   **Then** se destaca el dominio real frente al aparente, se explica la diferencia en una frase; si
   el engaño es texto antes de `@`, un homógrafo o una mezcla de alfabetos, el nivel es rojo (FR-032).
3. **Given** un enlace con parámetros de seguimiento, **When** se comprueba, **Then** se dice
   cuántos lleva y de qué plataformas, y se ofrece la versión limpia con copiar en un clic; eso no
   cambia el nivel.
4. **Given** un enlace de un acortador conocido o un enlace encubierto, **When** se comprueba,
   **Then** se dice que su destino no se ve en la URL y se remite a Redirect Inspector; desde la
   segunda parte de la entrega, se ofrece además «Comprobar a dónde lleva».
5. **Given** un envoltorio reconocido por el catálogo (por ejemplo, un enlace de salida de un
   buscador o una red social con el destino en un parámetro), **When** se comprueba, **Then** se
   muestra, sin red, el destino que lleva; su dominio registrable es el sitio real, con la plataforma
   del enlace de paso debajo, y sus señales cuentan para el nivel (por ejemplo, un destino `.xyz`
   da amarillo).
6. **Given** un enlace sin señales rojas ni amarillas, **When** se comprueba en la fase 1, **Then**
   el nivel es «Falta comprobar a dónde lleva», nunca «sin señales de alarma».
7. **Given** un esquema `javascript:` o `data:`, **When** se comprueba, **Then** el nivel es rojo y
   el contenido nunca se muestra como enlace activo.
8. **Given** cualquier resultado de la fase 1, **When** se muestra, **Then** no se ha hecho ninguna
   petición de red con el enlace.

---

### User Story 2 - Saber qué herramienta da el detalle (Priority: P2)

La persona quiere saber más sobre una de las señales. Bajo la lista breve, Smart Check recomienda la
herramienta que da el detalle de lo que ha encontrado (no una lista de todas) y la abre con el enlace
ya puesto.

**Why this priority**: convierte Smart Check en la puerta de entrada al resto de la colección y
mantiene lo que la tarjeta de sugerencia ya hacía (pegar dos URLs lleva a URL Diff).

**Independent Test**: para cada tipo de hallazgo de un conjunto de prueba, comprobar que aparece la
recomendación esperada y que al seguirla la herramienta se abre con el enlace como entrada.

**Acceptance Scenarios**:

1. **Given** un resultado con hallazgos, **When** se muestra, **Then** se recomiendan como mucho tres
   herramientas, elegidas por los hallazgos, cada una con una frase que dice qué aporta, más el enlace
   a Security Analysis como «análisis completo».
2. **Given** una recomendación de una herramienta de red, **When** se sigue, **Then** la herramienta
   se abre con el enlace como entrada pero no ejecuta nada hasta que la persona lo pida.
3. **Given** una entrada que son exactamente dos URLs y nada más, **When** se pega en la página de
   inicio, **Then** se recomienda URL Diff, como hasta ahora, en lugar de comprobar un enlace.
4. **Given** un mensaje con varios enlaces y texto, **When** se pega, **Then** se muestran los enlaces
   encontrados y la persona elige cuál comprobar.

---

### User Story 3 - Comprobar a dónde lleva el enlace (Priority: P3)

La persona pulsa «Comprobar a dónde lleva». Antes de hacerlo lee una línea que dice que la comprobación
visita el enlace desde el servidor de URL Pocket Knife. Después ve a qué sitio lleva realmente,
cuántas redirecciones hay por el camino, si alguna parte del camino aparece en una lista de phishing o
malware, si la conexión del destino es cifrada y su certificado válido, y el nivel final.

**Why this priority**: da el nivel completo y es la única vía al nivel «sin señales de alarma». Es la
segunda parte de la entrega porque necesita servidor, gasta límites y depende de la historia 1.

**Independent Test**: comprobar enlaces de prueba que redirigen a un destino listado, a un destino
`http`, a un destino con certificado inválido, a un destino que no responde y a uno sin problemas;
cada uno da el nivel y la lista esperados.

**Acceptance Scenarios**:

1. **Given** un enlace cuyo destino o alguno de sus saltos aparece en una lista de reputación,
   **When** se comprueba, **Then** el nivel es rojo y se dice en qué lista, por qué categoría y con
   qué fecha de actualización.
2. **Given** un enlace que lleva a otro sitio, **When** se comprueba, **Then** el dominio del destino
   final se destaca como «Te lleva a…», junto al del enlace recibido.
3. **Given** un destino sin cifrar, con certificado inválido, o una cadena bloqueada (destino interno
   o privado, bucle), **When** se comprueba, **Then** el nivel es como mínimo amarillo, con el motivo.
   Si la cadena no llega al destino por tiempo agotado, falta de respuesta o un dominio que no
   resuelve, y no hay otras señales, el nivel es «Incompleto», con el motivo.
4. **Given** que la reputación no se pudo consultar (desactivada o sin listas disponibles) y no hay
   señales rojas ni amarillas, **When** se comprueba, **Then** el nivel es «Incompleto» y se dice que
   no se pudo comprobar si el enlace está denunciado; con señales rojas o amarillas, manda la más
   grave.
5. **Given** una comprobación completa, con la reputación consultada y sin señales rojas ni
   amarillas, **When** se muestra, **Then** el nivel es «sin señales de alarma» con el aviso fijo, y
   nunca aparece la palabra «seguro» ni un botón para abrir el enlace.
6. **Given** una persona que supera el límite gratuito, **When** pulsa el botón, **Then** se le dice
   cuándo podrá volver, y el resultado de la fase 1 sigue visible.
7. **Given** que la API no responde, **When** se pulsa el botón, **Then** se mantiene el resultado de
   la fase 1 y se dice que la comprobación del destino no está disponible.

---

### User Story 4 - Saber qué hacer según el resultado (Priority: P4)

Además de la lista, la persona ve dos o tres consejos fijos según el nivel: qué hacer si es rojo (no
abrirlo; si ya lo abrió y escribió datos, qué pasos dar), si es amarillo (confirmar con quien lo
envía por otro canal) o si no hay señales (no escribir contraseñas ni datos de pago si no esperaba el
mensaje).

**Why this priority**: para una persona no técnica, el nivel sin consejo deja la pregunta abierta.
Son textos fijos por nivel, así que se entregan con la fase 1 y crecen con la fase 2.

**Independent Test**: para cada nivel, comprobar que aparecen sus consejos en los dos idiomas.

**Acceptance Scenarios**:

1. **Given** cualquier nivel, **When** se muestra, **Then** aparecen sus consejos, iguales para todos
   los enlaces de ese nivel.
2. **Given** el nivel rojo, **When** se muestra, **Then** los consejos incluyen qué hacer si ya se
   abrió el enlace o se escribieron datos.

### Edge Cases

- **Mensaje sin enlaces** (solo texto): se dice que no se encontró ningún enlace y cómo copiarlo.
- **Dominio legítimo en otro alfabeto** que el detector toma por homógrafo o por mezcla de
  alfabetos: sale rojo (FR-032). El motivo dice qué letras imitan a otras y se recomienda Explain URL
  para ver el dominio en las dos formas; el texto no afirma que sea fraude.
- **Enlace sin esquema** (`www.ejemplo.com/pago`, frecuente en SMS): se extrae como `https://` y se
  dice que se ha completado así.
- **Enlace malo dentro de un enlace de paso** (`google.com/url?q=https://correos-entrega.xyz/…`): el
  sitio real es el del destino y sus señales cuentan para el nivel (FR-011, FR-015); la plataforma
  del enlace de paso no lo hace parecer legítimo.
- **Enlace sin esquema ni `www.` dentro de un mensaje** (`correos-es.top/p?id=8`): **hueco abierto**
  (2026-12-11). Hoy no se extrae (ver Assumptions, «Extracción de enlaces»). Si el mensaje trae
  además un enlace legítimo, Smart Check comprueba solo ese y presenta un resultado como si fuera el
  único enlace: con el SMS de prueba «Tu paquete está retenido. Paga 1,99€ en correos-es.top/p?id=8
  o llama. Más info: https://www.correos.es» se comprueba `https://www.correos.es` y el enlace del
  pago queda fuera. [NEEDS CLARIFICATION: cómo detectar estos enlaces, o avisar de ellos, sin
  confundir palabras con dominios. Opciones en Assumptions, «Extracción de enlaces».]
- **Enlace cortado** por el propio mensaje (puntos suspensivos, saltos de línea, signos de puntuación
  pegados al final): la puntuación final se descarta; si el enlace sigue siendo inválido, se dice y
  se muestra qué se intentó leer.
- **Enlace con datos personales** (un token, un correo en un parámetro): Smart Check no los detecta;
  la fase 2 visita el enlace original, no el limpio, y el aviso previo lo dice (ver Assumptions).
- **Enlace de un solo uso** (restablecer contraseña, acceso sin contraseña): el aviso previo a la fase
  2 dice que comprobar puede gastarlo.
- **Dominio que no resuelve o no responde**: la cadena se da por interrumpida y, sin otras señales, el
  nivel es «Incompleto» («no pudimos ver a dónde lleva»), sin presentarlo como una prueba de fraude.
- **Destino interno o privado** en algún salto: se bloquea como en Redirect Inspector y el nivel es
  amarillo.
- **Sitio legítimo listado por error**: se muestra rojo con la lista y cómo pedir su retirada (010,
  FR-052); Smart Check no corrige lo que dice una lista.
- **Lista de reputación desactualizada**: cuenta como consultada, pero se muestra su fecha (010,
  Edge Cases).
- **Redirección a otro dominio legítimo** (un acortador, un servicio de envíos que redirige a su
  web): no es una señal por sí misma; se muestra «Te lleva a…» para que la persona lo compare con lo
  que esperaba.
- **Entrada muy larga** o con muchos enlaces: se aplican los mismos límites de tamaño que las demás
  herramientas; si hay más enlaces de los que se muestran, se dice.
- **Página de inicio sin JavaScript**: se mantiene lo que la página de inicio ofrece hoy en ese caso.

## Requirements *(mandatory)*

### Functional Requirements

**Entrada**

- **FR-001**: Smart Check MUST aceptar una URL o un texto que contenga URLs, pegado, escrito o
  recibido en un enlace compartible (001, FR-003), y MUST extraer de él los enlaces `http`/`https`,
  incluidos los que empiezan por `www.` sin esquema, que se completan con `https://`.
- **FR-002**: Con un solo enlace, MUST comprobarlo y mostrar cuál se extrajo. Con varios, MUST
  mostrarlos y dejar elegir cuál comprobar. Si la entrada son exactamente dos URLs y nada más, MUST
  recomendar URL Diff, como la tarjeta de sugerencia actual.
- **FR-003**: La extracción MUST ser determinista y MUST NOT usar modelos de IA.

**Fase 1, sin red**

- **FR-010**: La fase 1 MUST ejecutarse en el navegador, sin ninguna petición de red con el enlace
  (001, FR-006), al pegar o escribir.
- **FR-011**: MUST mostrar el dominio registrable real del enlace (con un enlace de paso del catálogo,
  el de su destino, con la plataforma del enlace de paso debajo; Clarifications 2026-12-11) y, si el
  enlace aparenta otro
  (texto antes de `@`, homógrafos, mezcla de alfabetos), la diferencia en lenguaje llano, usando las
  señales de Explain URL (001, FR-051 y FR-052). Un subdominio que contiene el nombre de otro sitio
  (`banco.ejemplo-pagos.xyz`) no es una señal propia: lo cubre destacar el dominio registrable real.
- **FR-012**: MUST indicar los parámetros de seguimiento reconocidos por el catálogo (número y
  plataformas) y ofrecer la versión limpia de Smart Cleaner, en modo `safe`, con copiar en un clic.
  El seguimiento MUST NOT cambiar el nivel. *(Precisado el 2026-12-20)*: cuenta también el
  seguimiento de un fragmento con forma de consulta, que Smart Cleaner ya quita; el nivel sigue sin
  cambiar (`specs/018-fragment-tracking`, FR-040).
- **FR-013**: MUST indicar si el enlace es de un acortador conocido o un enlace encubierto (001,
  FR-037a y FR-054a), y que su destino solo se conoce siguiéndolo (Redirect Inspector en la primera
  parte de la entrega; la fase 2 después). Si es un envoltorio del catálogo, MUST mostrar sin red el
  destino que lleva y su dominio registrable, como Smart Cleaner y Explain URL (001, FR-011 y
  FR-051a).
- **FR-014**: El nivel tras la fase 1 MUST ser rojo, amarillo o «falta comprobar a dónde lleva»; MUST
  NOT ser «sin señales de alarma».
- **FR-015**: Con un enlace de paso del catálogo, la fase 1 MUST evaluar también su destino (el más
  interno, si hay varios anidados, como lo extrae Smart Cleaner) con las mismas filas de la tabla de
  niveles que el enlace pegado, y MUST decir en cada motivo si está en el enlace pegado o en su
  destino. Si el destino es un acortador o un enlace encubierto, MUST decirse como en FR-013.
  (Clarifications 2026-12-11.)

**Fase 2, con red** (segunda parte de la entrega)

- **FR-020**: La fase 2 MUST ejecutarse solo cuando la persona pulsa «Comprobar el enlace» (hasta el
  2026-12-16, «Comprobar a dónde lleva»), en la
  página de inicio y en la página propia, también cuando la entrada llegó por un enlace compartible.
- **FR-021**: Junto al botón MUST aparecer, antes de pulsarlo, que comprobar visita el enlace desde el
  servidor de URL Pocket Knife para ver si funciona, a dónde lleva y si aparece en listas de fraudes,
  que un enlace de un solo uso puede dejar de funcionar y que quien lo envió podría saber que se ha
  visitado (no quién).
- **FR-022**: MUST seguir las redirecciones con las mismas reglas, límites y protección SSRF que
  Redirect Inspector, y MUST destacar el dominio del destino final («Te lleva a…»).
- **FR-023**: MUST consultar la reputación de cada salto alcanzado como URL Reputation (010, FR-001 a
  FR-008 y FR-020 a FR-023), con las mismas garantías de privacidad: nada del enlace sale hacia las
  listas.
- **FR-024**: MUST comprobar si el destino final usa conexión cifrada y si su certificado es válido.
- **FR-025**: El nivel «sin señales de alarma» MUST darse solo si la cadena llegó a un destino final,
  al menos una lista de reputación se consultó y no hay señales rojas ni amarillas. Las listas no
  consultadas MUST nombrarse.
- **FR-026**: Una fase 2 MUST contar como un único uso de su propio límite, aunque ejecute varias
  comprobaciones (como 002, FR-065), y superar ese límite MUST NOT bloquear la fase 1 ni las demás
  herramientas.
- **FR-027**: Si la fase 2 falla o no está disponible, MUST mantenerse el resultado de la fase 1 y
  decirse qué no se pudo comprobar y por qué.
- **FR-027a**: Si la cadena se corta porque el destino no responde (el nombre no existe, no se pudo
  conectar o tardó demasiado), el título MUST ser «El destino no responde» y MUST mostrarse el
  dominio y la última dirección a la que llevaba la cadena, como texto (FR-050). El nivel sigue
  siendo «incompleto» (FR-025). El número de redirecciones MUST NOT decir que llegó.

**Niveles**

- **FR-030**: El nivel MUST derivarse con reglas deterministas de los hallazgos de las herramientas
  que Smart Check reúne (FR-011 a FR-013 y FR-022 a FR-024), sin modelos de IA: el mismo enlace y las
  mismas respuestas dan el mismo nivel.
- **FR-031**: La correspondencia entre cada hallazgo y su efecto (rojo, amarillo, informativo o sin
  efecto) MUST ser un dato versionado del catálogo de reglas (Principio X), y cada resultado MUST
  declarar la versión aplicada. Añadir un hallazgo a la tabla es MINOR; cambiar el efecto de uno ya
  publicado es MAJOR.
- **FR-032**: El rojo MUST reservarse para evidencia concreta o engaño deliberado (Clarifications):
  una coincidencia en una lista de reputación por URL, un esquema peligroso (`javascript:`, `data:`),
  un homógrafo (un nombre del dominio escrito entero en otro alfabeto que imita uno latino), la mezcla
  de alfabetos en un nombre del dominio y cualquier texto antes de `@` (credenciales o un dominio
  aparente). Una coincidencia solo por dominio MUST ser roja, salvo que el dominio esté en la lista de
  plataformas compartidas (FR-038), en cuyo caso MUST ser amarilla, con un motivo que diga que en ese
  sitio se han denunciado otras páginas.
- **FR-033**: El amarillo MUST darse por las demás señales de engaño u ocultación de la URL (host
  como dirección IP, codificación excesiva o doble, extensión de dominio del catálogo de abuso), por
  una cadena bloqueada (destino interno o privado, bucle de redirecciones) y por un destino sin cifrar o con certificado inválido. El
  puerto inusual y la URL anidada MUST ser informativos: se muestran en la lista breve y no cambian el
  nivel (Clarifications).
- **FR-034**: Las cabeceras de seguridad, los metadatos y el DNS MUST NOT intervenir en el nivel.
- **FR-035**: Cada nivel MUST mostrar sus motivos: todos los hallazgos rojos y amarillos que lo
  explican, cada uno en una frase de lenguaje llano.
- **FR-036**: El texto de un resultado MUST NOT decir que un enlace es «seguro», «fiable» ni
  equivalentes, en ningún idioma. El nivel «sin señales de alarma» MUST llevar siempre un aviso fijo
  de que eso no garantiza que sea seguro y de que no escriba contraseñas ni datos de pago si no
  esperaba el mensaje.
- **FR-037**: Si en la fase 2 no se pudo consultar ninguna lista de reputación, o la cadena no llegó
  al destino por tiempo agotado, falta de respuesta o un dominio que no resuelve, y no hay señales
  rojas ni amarillas, el nivel MUST ser «Incompleto» («No pudimos comprobarlo todo»), con lo que no se pudo
  comprobar y por qué (Clarifications). «Incompleto» MUST NOT darse en la fase 1 ni sustituir a un
  rojo o a un amarillo.
- **FR-038**: Las plataformas compartidas (dominios registrables donde terceros publican páginas
  propias: alojamientos, formularios, documentos, páginas de enlaces) MUST ser una lista versionada
  del catálogo de reglas, con el motivo de cada entrada (Principio X). Añadir una plataforma es
  MINOR; retirarla es MAJOR. Solo afecta al nivel de Smart Check: URL Reputation y Security Analysis
  siguen mostrando la coincidencia con su gravedad de la 010.

**Lista breve, recomendaciones y consejos**

- **FR-040**: Cada resultado MUST incluir una lista breve de lo comprobado en lenguaje llano, con el
  estado de cada punto (sin problema, aviso, problema o no comprobado). En la fase 1, lo que solo
  comprueba la fase 2 MUST aparecer como no comprobado.
- **FR-041**: MUST recomendar como mucho tres herramientas según los hallazgos (seguimiento → Smart
  Cleaner; acortador, envoltorio o redirecciones → Redirect Inspector; dominio engañoso o señales de
  la URL → Explain URL; coincidencia en una lista → URL Reputation), más Security Analysis como
  «análisis completo». La correspondencia hallazgo → herramienta MUST formar parte del dato
  versionado de FR-031.
- **FR-042**: Una recomendación MUST abrir la herramienta con el enlace como entrada, por el mismo
  mecanismo de enlace compartible que no envía la URL al servidor al abrirlo (001, Assumptions). Una
  herramienta de red abierta así MUST NOT ejecutarse hasta que la persona lo pida.
- **FR-043**: Cada nivel MUST mostrar sus consejos fijos (historia 4), iguales para todos los enlaces
  de ese nivel, en español e inglés.
- **FR-044**: En la fase 1, si el enlace recibido es un acortador conocido, el título MUST ser
  «Enlace acortado. Falta comprobar la dirección de destino». Es un texto, no un nivel nuevo.
- **FR-046**: En la fase 1, si el nivel es «falta comprobar» y el enlace no es un acortador conocido,
  el título MUST ser «Sin señales de alarma en la dirección. Falta comprobar el enlace». Es un texto,
  no un nivel nuevo, y no sustituye el aviso de FR-036 de la fase 2.
- **FR-045**: Si la fase 2 llega a un destino final, MUST mostrarse bajo «Dónde termina» un botón
  «Comprobar seguridad» que abre Security Analysis con la dirección final (FR-042). Con el nivel «sin
  señales de alarma» MUST mostrarse además un botón a Redirect Inspector, con el enlace recibido, si
  hubo redirecciones, y uno a Smart Cleaner, con la dirección final, solo si esa dirección lleva datos
  de seguimiento según el catálogo en modo `safe` (precisado el 2026-12-16). Una herramienta ofrecida como
  botón no se repite en «Para saber más». Ningún botón dice ni da a entender que el enlace es
  seguro (FR-036).

**Privacidad y seguridad** (Principio V)

- **FR-050**: El enlace comprobado, el destino final y la versión limpia MUST mostrarse como texto,
  nunca como enlace activo, y Smart Check MUST NOT ofrecer un botón para abrir el enlace en ningún
  nivel. El navegador de la persona MUST NOT cargar nada del destino.
- **FR-051**: Las URLs y los resultados MUST NOT guardarse ni registrarse en claro; las trazas llevan
  como máximo el dominio registrable (002 y 010, FR-022). Smart Check MUST NOT guardar resultados en
  caché por URL.
- **FR-052**: El texto pegado que no forma parte del enlace elegido MUST NOT salir del navegador,
  tampoco en la fase 2.
- **FR-053**: La fase 2 MUST visitar el enlace tal como se recibió, no su versión limpia, y MUST NOT
  añadirle nada.

**Integración con lo existente**

- **FR-060**: Smart Check MUST registrarse como una herramienta más (Principio I), con su lógica en el
  núcleo y sus textos en los catálogos de idioma.
- **FR-061**: MUST estar disponible en la API pública `/v1` como ampliación compatible (Principio IV):
  la fase 1 sola, para la primera parte, y la comprobación completa, para la segunda, con códigos
  estables, `catalogVersion` y su propio límite por visitante anónimo y por plan (003).
- **FR-062**: La página de inicio MUST incrustar Smart Check en el lugar de la tarjeta de sugerencia
  y conservar debajo la cuadrícula de herramientas. Smart Check MUST tener además su propia página en
  los dos idiomas, con enlace compartible. *(Enmendado el 2026-12-13, por decisión de la persona)*: la
  página de inicio ya no tiene las cuadrículas «Todas las herramientas» y «Análisis técnico», porque
  la barra superior de cada página enlaza las doce herramientas; queda solo Smart Check.
- **FR-063**: Security Analysis y URL Reputation MUST NOT cambiar: siguen sin nivel, nota ni veredicto
  (002, FR-064; 010, FR-004). La excepción de esta spec se limita a Smart Check.

**Interfaz**

- **FR-070**: La interfaz MUST seguir el sistema de diseño, estar en español e inglés, cumplir WCAG
  2.2 AA, funcionar con teclado y desde 320 px y soportar modo claro y oscuro (Principio III).
- **FR-071**: El nivel MUST comunicarse con texto e icono además del color, para que no dependa de
  distinguir colores.
- **FR-072**: El nivel y el dominio real (el del destino, si es un enlace de paso; FR-011) MUST verse
  sin desplazarse en un móvil de 375 px de ancho tras pegar el enlace.

### Key Entities

- **Entrada de Smart Check**: el texto pegado y los enlaces extraídos de él, con el elegido.
- **Hallazgo** (de la 002 y la 010): cada señal de las herramientas reunidas, con su código estable y
  sus parámetros.
- **Tabla de niveles**: dato versionado del catálogo de reglas que asigna a cada código de hallazgo
  su efecto (rojo, amarillo, informativo o sin efecto) y su herramienta recomendada.
- **Plataforma compartida**: dominio registrable de la lista versionada de FR-038, con su motivo;
  convierte en amarilla una coincidencia solo por dominio.
- **Resultado de Smart Check**: la fase alcanzada, el nivel, sus motivos, la lista breve con el estado
  de cada punto, las recomendaciones, el dominio real, el destino final (fase 2), la versión limpia y
  las versiones de los datos aplicados.
- **Cuota de uso** (de la 001 y la 003): un contador para la fase 2.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El resultado de la fase 1 aparece en menos de 100 ms tras pegar el enlace en el 95 % de
  los casos, en un móvil de gama media.
- **SC-002**: El 95 % de las fases 2 terminan en menos de 5 segundos, cadena incluida.
- **SC-003**: En un conjunto de referencia de al menos 60 enlaces (listados, con señales de engaño,
  acortados, dentro de un enlace de paso, con seguimiento y sin señales), el 100 % obtienen el nivel que fija la tabla de niveles,
  y ninguno sin la reputación consultada obtiene «sin señales de alarma».
- **SC-004**: Cero peticiones de red con el enlace durante la fase 1, verificado por una prueba que
  vigila la red de la página.
- **SC-005**: Cero apariciones de «seguro», «fiable» o sus equivalentes en inglés en los textos de
  resultado de Smart Check, verificado por una prueba sobre los catálogos.
- **SC-006**: Al menos 9 de cada 10 participantes no técnicos en una prueba de usabilidad, ante un
  enlace de prueba de cada nivel, dicen correctamente si lo abrirían, a qué sitio lleva, y que «sin
  señales de alarma» no significa «seguro».
- **SC-007**: Al menos 8 de cada 10 participantes, ante un mensaje de prueba pegado entero,
  obtienen el nivel en menos de 30 segundos sin ayuda.
- **SC-008**: Con Smart Check en la página de inicio, el 100 % de las pruebas existentes de las once
  herramientas pasan sin cambios, y las de la tarjeta de sugerencia se sustituyen por sus
  equivalentes de Smart Check (dos URLs → URL Diff; acortador → Redirect Inspector).
- **SC-009**: La página de inicio no supera el presupuesto de peso por página que ya tiene.

## Assumptions

- **Nombre**: «Smart Check» en los dos idiomas, como «Smart Cleaner». La página propia usa la ruta
  `check`.
- **Color del nivel bueno**: verde suave con su aviso fijo; un gris confundiría a quien espera un
  semáforo. Es un detalle de presentación que se puede revisar en la prueba con personas.
- **Seguimiento sin efecto en el nivel**: es un asunto de privacidad, no de seguridad. Se muestra y
  se ofrece limpiarlo, pero no vuelve amarillo un enlace legítimo de una tienda o un boletín.
- **Redirección a otro dominio sin efecto en el nivel**: es habitual en enlaces legítimos (acortadores,
  envíos, campañas). Se muestra «Te lleva a…» para que la persona lo compare con lo que esperaba.
- **Fase 2 sobre el enlace original**: quitar parámetros antes de visitarlo podría cambiar el destino
  y dar un resultado distinto del que vería la persona al abrirlo. Por eso se visita tal cual y se
  avisa de ello (FR-021).
- **Límites gratuitos**: la fase 2 arranca con los límites anónimos de Redirect Inspector (10 por hora
  y 50 al día), porque también sigue redirecciones; se amplían cuando se conozca el coste real. La
  fase 1 no tiene límite porque no llega al servidor desde la web.
- **Reputación desactivada**: sin listas configuradas, la fase 2 da como mucho «Incompleto» y nunca
  llega a «sin señales de alarma» (FR-025, FR-037). Es lo esperado y no es un fallo.
- **Plataformas compartidas**: muchas ya tienen su propio dominio registrable por la sección privada
  de la Public Suffix List (cada `usuario.ejemplo.io` es un dominio aparte), y entonces una
  coincidencia por dominio solo afecta a esa persona. La lista de FR-038 cubre las que publican bajo
  un único dominio. Arranca con las plataformas más usadas en phishing por mensaje, comprobadas con el
  conjunto de referencia de SC-003.
- **Consejos**: textos fijos por nivel, revisados en la prueba con personas; no son asesoramiento
  legal ni sustituyen al banco o a la entidad suplantada.
- **Extracción de enlaces**: solo `http`, `https` y los que empiezan por `www.`. Un dominio suelto sin
  `www.` ni esquema (`ejemplo.xyz/pago`) no se extrae dentro de un texto, porque se confunde con
  palabras; sí se acepta si es lo único que se pega, como hoy.
  **Reabierta el 2026-12-11 como hueco** (Edge Cases, «Enlace sin esquema ni `www.`»): es la forma
  habitual del enlace en un SMS fraudulento, y descartarlo en silencio da una falsa sensación de
  comprobación cuando el mensaje trae además un enlace legítimo. Opciones por estudiar, todas
  deterministas (FR-003):
  - **A. Extraer también `nombre.tld` con ruta** (`algo.tld/…`), con el sufijo validado contra la
    Public Suffix List. Pocos falsos positivos, pero no ve un dominio suelto sin ruta.
  - **B. Extraer cualquier `nombre.tld`** con sufijo de la PSL. Lo ve todo, pero arrastra palabras y
    nombres de fichero que coinciden con un dominio de primer nivel (`informe.zip`, `notas.md`).
  - **C. Detectar sin comprobar**: las palabras con forma de dominio no se tratan como enlaces, pero
    se muestran aparte («También vemos algo que parece una dirección: …») para que la persona elija
    comprobarlas. No decide por ella y no oculta nada.
  - **D. Combinar A y C**: con ruta se extrae; sin ruta, se muestra aparte.
  Antes de decidir, se miden los falsos positivos de cada opción sobre un conjunto de mensajes reales
  y de textos normales, y se comprueba que la página de inicio sigue dentro de su presupuesto de peso
  (SC-009). La PSL ya está en el núcleo (`tldts`, que usa `parseUrl`); lo que hay que medir es si la
  extracción la arrastra a la página de inicio.
- **Prueba con personas**: SC-006 y SC-007 se miden con el grupo A de la sesión de usabilidad (perfil
  no técnico), junto a las de 001/T103 y 002/T098b.
- **Despliegue**: la primera parte no añade servicios; la segunda reutiliza las sondas y la
  reputación existentes. Las dos se validan primero en local, y su despliegue sigue el flujo de la
  rama `production`.
