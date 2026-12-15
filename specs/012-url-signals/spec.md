# Feature Specification: Señales nuevas de URL — huecos del catálogo actual

**Feature Branch**: `012-url-signals`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "Llevar a especificación las candidatas a señal nueva del compendio de
ataques por URL (`docs/compendio-ataques-url.md`, anexo A): caracteres invisibles y de control en el
nombre del sitio, separadores Unicode engañosos, la barra invertida como señal y no solo como aviso
de interpretación, el destino de una redirección codificado en base64 o relativo, los esquemas de
aplicación y enlaces profundos, las formas de carga en la consulta (recorrido de rutas, CRLF,
contaminación de parámetros, destino de SSRF), el token o dato personal aparente en la URL, la
plataforma compartida como señal propia y no solo como atenuante, la URL anidada en el fragmento, y
el `meta refresh` o la redirección por script al final de una cadena. Para la hoja de ruta: qué
entra, en qué orden y qué queda pendiente de decisión."

## Alcance de esta especificación

Cubre **nueve señales nuevas** sobre URLs, repartidas en tres etapas por lo que necesitan, y la
regla común que todas comparten. No añade ninguna herramienta y no toca la red: amplía lo que ya
detectan **Explain URL** y **URL Parser**. El
origen de cada una, con su técnica de ataque, sus variantes y sus ejemplos, está en
`docs/compendio-ataques-url.md`, que esta spec no sustituye: ese documento es la referencia y este el
compromiso.

**Por qué ahora**: el catálogo tiene hoy once señales de Explain URL y cinco avisos de URL Parser, y
el compendio los cruzó con las ocho técnicas de ataque conocidas. De ahí salieron huecos de dos
clases: los que se cierran sin datos nuevos y sin ninguna decisión de producto (etapa A), y los que
exigen una lista versionada o un criterio de interpretación (etapas B, C y D).

**Las tres etapas**, que son el orden de entrega y pueden entregarse por separado:

| Etapa | Señales | Qué necesita |
|---|---|---|
| **A** | Caracteres invisibles, barra invertida, URL anidada en el fragmento | Nada nuevo: el núcleo ya tiene los datos delante |
| **B** | Separadores Unicode engañosos, esquemas de aplicación, plataforma compartida | Listas cortas en el catálogo de reglas |
| **C** | Destino de redirección codificado, formas de carga en la consulta, token o dato personal aparente | Criterio de interpretación, y el riesgo de falsos positivos |

**Lo que no cambia**:

- **Ninguna señal es un veredicto.** Las señales de Explain URL son avisos informativos (001,
  FR-050–FR-054). Security Analysis y URL Reputation siguen sin nivel (002 FR-064, 010 FR-004), y
  Smart Check sigue siendo la única excepción, acotada por 011 FR-063.
- **El núcleo sigue puro**: sin red, sin reloj y sin textos. Cada señal devuelve `{ code, params }`
  y su texto vive en `packages/i18n` (Principio I y Principio X).
- **Los códigos son contrato público** (Principio X): una señal nueva es MINOR en el catálogo de
  reglas; cambiar el significado de una existente es MAJOR.
- **Las cuatro herramientas locales siguen sin llamar a la API** (001, FR-006), y la fase 1 de Smart
  Check sigue ejecutándose en el navegador (011). Las nueve señales son locales: ninguna toca la red.
- **Nunca se registran URLs, consultas ni IPs** (Principio V). Esto afecta en especial a la señal de
  token aparente: se detecta, se nombra por su forma, y no se guarda ni se envía a ningún sitio.

**Queda fuera, y en dos casos por decisión ya tomada**:

- **Dominio conocido dentro del subdominio** (`www.paypal.com.seguro-login.net`). **Descartada**:
  011 FR-011 decidió que un subdominio que contiene el nombre de otro sitio no es una señal propia,
  porque lo cubre destacar el dominio registrable real. Esta spec no lo reabre.
- **Texto del enlace distinto del destino** (`<a href="malo">bueno</a>`). Fuera de alcance por
  naturaleza: el producto recibe una URL, no HTML. Lo cubre el cliente de correo.
- **Combosquatting** (`paypal-seguridad.com`). **Fuera de la 012** (Clarifications): exigiría una
  lista de marcas y otra de palabras de trámite, y acusaría a un dominio bien escrito por parecerse a
  otro, cuando puede ser legítimo. Se mantiene el criterio de 011 FR-011. Si alguna vez se reabre,
  será con su propia spec y con la tasa de falsos positivos medida antes de decidir su efecto.
- **Reconocer que la página final redirige por sí misma** (`meta refresh` o script). **Ya está
  implementado** y se descubrió al investigar esta spec ([research R8](./research.md)): Redirect
  Inspector tiene los tipos de salto `meta-refresh` y `javascript`, los resuelve con
  `parseMetaRefresh` y `detectJsRedirect` en `packages/core/src/tools/inspect/logic.ts`, los sigue
  como un salto más y los nombra en la interfaz («Redirección JavaScript (detectada, no ejecutada)»),
  con pruebas unitarias y de integración. No hay nada que especificar.
- **Cloaking del servidor**: no es alcanzable (compendio, técnica 2.6) y el producto ya lo declara.
- **Detección de typosquatting por distancia de edición**, puntuación global de riesgo de una URL,
  antigüedad del dominio, y cualquier modelo de IA (001, FR-053: las reglas son fijas y
  deterministas).

## Clarifications

### Session 2026-12-11

Decisiones tomadas al redactar esta spec, a partir del compendio:

- Q: ¿Las señales nuevas son de Explain URL o avisos de URL Parser? → A: Depende de qué afirman. Un
  **aviso de URL Parser** dice cómo se ha interpretado la cadena (lo que el navegador normaliza o
  elimina) y no juzga intención. Una **señal de Explain URL** dice que la URL tiene una forma que se
  usa para engañar. La barra invertida existe hoy como aviso y pasa a ser además señal (FR-012)
  porque su uso en la autoridad es deliberado.
- Q: ¿Cada señal nueva cambia el nivel de Smart Check? → A: No por defecto. Toda señal nueva
  **MUST** declarar su efecto en `levels.json`, y «sin efecto» es una respuesta válida y es la que se
  aplica mientras no se decida otra (FR-003).
- Q: ¿Qué pasa con los falsos positivos de la etapa C? → A: Son el motivo de que sea la última etapa
  de las locales y de que sus señales nazcan **informativas** y nunca rojas (FR-030).
- Q: ¿La señal de carga en la consulta dice que hay una vulnerabilidad? → A: No. Dice que la consulta
  tiene una forma que se usa para atacar servidores, y recomienda URL Parser para verla
  decodificada. Juzgar el destino no es su trabajo (FR-032).
- Q: ¿Se detecta el token o dato personal por su forma o por su nombre? → A: Por su forma, y como
  ayuda a la persona que va a pegar la URL en un sitio público. Nunca se muestra el valor completo en
  un texto reutilizable y nunca se guarda (FR-033).

Aclaraciones posteriores (`speckit-clarify`):

- Q: ¿Entra el combosquatting como señal? → A: No. Queda fuera de la 012: exigiría una lista de
  marcas y otra de palabras de trámite, y acusaría a dominios bien escritos que pueden ser legítimos
  (`apple-store-madrid.com` puede ser una tienda real). Se mantiene el criterio de 011 FR-011:
  parecerse a una marca no es una señal propia.
- Q: ¿La etapa D, la única que toca la red, va en esta spec o en la suya? → A: En esta, como última
  etapa y entregable por separado de las tres locales. **La fase 0 del plan dejó la pregunta sin
  objeto**: ese trabajo ya está hecho en Redirect Inspector desde la 001 y se había dado por
  pendiente en el compendio por error ([research R8](./research.md)). La etapa D desaparece y la spec
  se queda con tres etapas y nueve señales.
- Q: ¿Con qué gravedad nacen las señales nuevas en Explain URL? → A: Por etapa. Las de las etapas A
  y B con `caution`, porque son engaños deliberados de lectura: un carácter invisible o un separador
  falso en un host no está ahí por accidente. Las de la etapa C con `info`, porque tienen falsos
  positivos conocidos. La fase 1 del plan precisó el criterio dentro de ese reparto —`info` también
  en las formas de A y B que admiten una explicación honesta, como el punto ideográfico— y lo dejó
  por escrito en [contracts/signal-codes.md](./contracts/signal-codes.md) (FR-008).
- Q: ¿Las formas de carga de FR-032 son un código de mensaje o varios? → A: Uno por forma, cuatro en
  total. Cada una tiene su explicación y su recomendación, un cliente de la API puede reaccionar solo
  a la que le importa, y es como está hecho el resto del catálogo (`headers.csp.unsafe-inline` y
  `headers.csp.unsafe-eval` son códigos separados). Repartirlo después sería un cambio MAJOR.
- Q: ¿La señal de plataforma compartida nombra la plataforma? → A: Sí, con un texto que aclara que la
  plataforma no es la sospechosa, sino que no responde de lo que alojan terceros. Sin el nombre el
  aviso es incomprensible, y el dato ya está en el host que la persona tiene delante (FR-024).

### Session 2026-12-13

Al escribir las pruebas de la etapa A (012/T005) se comprobó cada carácter contra `new URL`, en Node
24.21.0 y en Node 26, con el mismo resultado ([research R2](./research.md)):

- Q: `U+200C` y `U+200D` hacen inválida la URL en lugar de desaparecer: ¿FR-010 o FR-011? → A:
  **FR-011.** Las reglas de IDNA (CONTEXTJ) solo los admiten entre letras de un alfabeto que los usa;
  entre letras latinas `new URL` rechaza la URL, así que no hay sitio real que nombrar. Dan
  `url.invalid-char`.
- Q: `U+FEFF` no llega al analizador, porque `parseUrl` parte antes la entrada por `\s`, que en
  JavaScript lo incluye, y explica solo el primer trozo (`https://exam`) con `input.multiple-urls`:
  ¿se corrige? → A: **Sí, como corrección de la 001**: la partición de varias URLs no corta por
  `U+FEFF`, el analizador lo quita y la URL da `invisible-char` (FR-011a).

Al revisar la lista de plataformas compartidas para la etapa B (012/T029):

- Q: Por dominio entero, la señal de plataforma compartida sale en 38 de las 282 URLs del corpus
  (Google Search, Google Play, `microsoft.com`). También sale en el inicio de sesión de Google, en Gmail
  y en Outlook, donde «aquí publica cualquiera» es falso, y choca con SC-002. ¿Cómo se resuelve? → A:
  **Se limita a los sitios donde publican terceros.** Cada plataforma gana un campo opcional,
  `publishedAt`, con esos sitios (host, quizá con `*.` y un prefijo de ruta) y el nombre del producto.
  Sin él, la plataforma sigue atenuando la reputación y no da la señal. Ninguna entrada sale de la
  lista (FR-024, FR-025, SC-002; `validation/shared-platforms.md`).

### Session 2026-12-14

- Q: Medidos los falsos positivos de la etapa C sobre 219 URLs legítimas, ¿qué umbral de entropía
  tiene `secret-token`? → A: **3,5 bits por carácter.** Da un 6,4 % de falsos positivos; 4,0 bajaría
  al 4,1 %, pero dejaría de detectar todo token hexadecimal. Ningún criterio de la etapa C cambia
  (FR-033, SC-005; `validation/false-positives.md`).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - El nombre del sitio está roto por un carácter que no se ve (Priority: P1)

Alguien recibe un enlace que en la pantalla dice `https://example.net/acceso` y en realidad lleva un
`ZERO WIDTH SPACE` dentro del nombre, o un `SOFT HYPHEN`, o un `RIGHT-TO-LEFT OVERRIDE` que lo
dibuja al revés. Lo pega en Explain URL o en Smart Check y quiere saber por qué el nombre que ve no
es el nombre que hay.

**Why this priority**: es el hueco más barato de cerrar de todo el compendio —el núcleo ya tiene el
host delante y no hace falta ningún dato nuevo— y hoy pasa sin que nada lo mencione, mientras
los navegadores lo normalizan en silencio. Entrega valor por sí sola.

**Independent Test**: pegar una URL con cada carácter invisible y comprobar que sale la señal, con el
punto de código concreto y el nombre del sitio tal como lo leerá el navegador.

**Acceptance Scenarios**:

1. **Given** una URL cuyo host contiene `U+200B`, **When** se explica, **Then** aparece la señal con
   el carácter nombrado y la forma normalizada del host.
2. **Given** una URL cuyo host contiene `U+202E`, **When** se explica, **Then** la señal advierte de
   que el texto se dibuja en otro orden del que tiene.
3. **Given** una URL con un tabulador o un salto de línea, **When** se interpreta, **Then** sigue
   saliendo el aviso de URL Parser que ya existe, sin duplicarse como señal.

### User Story 2 - La URL dice una cosa al navegador y otra al filtro (Priority: P2)

Alguien analiza una URL con una barra invertida en la autoridad (`https://example.net\@banco.es/`) o
con un separador que parece una barra sin serlo (`https://banco.es∕acceso`), y quiere saber a qué
sitio va de verdad y por qué dos programas pueden leerla distinta.

**Why this priority**: es el corazón de la técnica 3 del compendio y hoy está cubierto a medias: la
barra invertida sale como aviso de interpretación, que no cambia el nivel de Smart Check, y los
separadores Unicode solo caen por efecto colateral de la señal de mezcla de alfabetos.

**Independent Test**: pegar las dos formas y comprobar que cada una sale con su señal y que se dice
cuál cambia el host de verdad y cuál solo engaña a la vista.

**Acceptance Scenarios**:

1. **Given** `https://example.net\@banco.es/`, **When** se explica, **Then** sale la señal de barra
   invertida y el sitio real que se nombra es `example.net`.
2. **Given** un host con `U+2215`, **When** se explica, **Then** la señal dice que el carácter no es
   un separador y que forma parte del nombre.
3. **Given** un host con `U+3002` o `U+FF0E`, **When** se explica, **Then** la señal dice que el
   navegador los convierte en punto y que la URL sí va al sitio que parece.

### User Story 3 - El destino está escondido en un parámetro (Priority: P3)

Alguien recibe un enlace de un dominio de confianza con el destino en base64
(`?u=aHR0cHM6Ly9…`), en forma relativa (`?to=//example.net/`) o dentro del fragmento
(`#https://example.net/`), y quiere ver ese destino sin visitarlo.

**Why this priority**: amplía una señal que ya existe (`nested-url`) a las tres formas que hoy se le
escapan, y es lo que separa un envoltorio reconocido del catálogo de una redirección abierta
cualquiera.

**Independent Test**: pegar las tres formas y comprobar que el destino sale decodificado y nombrado.

**Acceptance Scenarios**:

1. **Given** un parámetro con una URL en base64, **When** se explica, **Then** se muestra la URL
   decodificada como destino aparente.
2. **Given** un parámetro cuyo valor empieza por `//`, **When** se explica, **Then** se dice que es
   una dirección absoluta a otro sitio.
3. **Given** una URL anidada en el fragmento, **When** se explica, **Then** sale la misma señal que
   si estuviera en la consulta, y el texto dice que el fragmento no se envía al servidor.

### User Story 4 - El enlace no abre una página, abre un programa (Priority: P4)

Alguien recibe un enlace con un esquema que no es `http` ni `https` ni ninguno de los cuatro que ya
se marcan como peligrosos: abre una aplicación instalada y le pasa argumentos.

**Why this priority**: es la vía por la que un enlace se convierte en ejecución fuera del navegador,
donde no llega ninguna de sus defensas, y hoy solo sale un aviso genérico de que «programas
distintos pueden interpretar la URL de forma diferente».

**Independent Test**: pegar un esquema de aplicación de la lista y comprobar que se dice qué clase de
esquema es; pegar `mailto:`, `tel:` y `sms:` y comprobar que **no** se alarma.

**Acceptance Scenarios**:

1. **Given** un esquema de aplicación de la lista, **When** se explica, **Then** se dice que abre un
   programa del dispositivo y que lo que sigue son sus argumentos.
2. **Given** `mailto:alguien@example.com`, **When** se explica, **Then** no sale ninguna señal.

### Edge Cases

- Un host con un carácter invisible **y** mezcla de alfabetos: salen las dos señales, sin que una
  oculte a la otra, y el nivel lo decide la más grave.
- Un `SOFT HYPHEN` que IDNA elimina: la señal debe decir que el navegador lo quita, no que el host
  sea otro, porque la URL llega al sitio que aparenta ([research R2](./research.md)).
- Un anulador de dirección en el host: `new URL` no lo analiza, así que no hay señal que dar. El
  resultado es `url.invalid`, y lo que esta spec mejora es su motivo (FR-011).
- Una URL con `U+3002` en un host que de todas formas es legítimo (`google。com`): la señal informa
  de la forma, no acusa al sitio.
- Un parámetro en base64 que no decodifica a una URL: no se inventa un destino; no sale la señal.
- Un parámetro de un envoltorio **ya reconocido** por el catálogo: manda el envoltorio, y no se
  duplica con la señal de destino codificado.
- Una consulta con una forma de carga dentro de un parámetro que es a su vez una URL (un `?url=`
  anidado): se señala una vez, en el nivel más externo.
- Un token aparente que es en realidad un identificador de producto largo: es el falso positivo
  esperado de la etapa C y la razón de que la señal sea informativa.
- Una señal nueva que haría amarilla una URL que hoy es verde: cambia el conjunto de referencia de
  011 SC-003, y es parte del trabajo de la etapa, no un efecto colateral.

## Requirements *(mandatory)*

### Functional Requirements

**Comunes a todas las señales**

- **FR-001**: Cada señal nueva MUST ser una regla fija y determinista, sin modelos de IA (001,
  FR-053), implementada en `packages/core` y devuelta como `{ code, params }`, con su texto en
  `packages/i18n` y en los dos idiomas.
- **FR-002**: Cada señal nueva MUST llevar un código estable bajo `explain.signal.*`, o
  `parse.warning.*` si lo que afirma es cómo se ha interpretado la cadena. El código MUST NOT cambiar
  de significado después de publicarse (Principio X).
- **FR-003**: Cada señal nueva MUST declarar qué efecto tiene en el nivel de Smart Check, con una de
  estas tres respuestas: una fila en `packages/rules/data/check/levels.json` con su apartado y su
  herramienta recomendada; la misma fila con `effect: "info"`, que es **«sin efecto»** y es la
  respuesta de partida mientras no se decida otra; o **no entrar en la tabla**, con su motivo escrito
  en el catálogo ([plan, R12](./research.md)), cuando la señal no ayuda a decidir si se abre un
  enlace. Ninguna señal nueva de esta spec puede dar **rojo**: el rojo está reservado a lo que 011 ya
  fijó (esquema peligroso, homógrafo, mezcla de alfabetos, texto antes de `@`) y a la reputación.
- **FR-004**: Cada señal nueva MUST añadir al menos un caso al corpus del catálogo (Principio VI y
  Principio X), y MUST subir la versión MINOR del catálogo de reglas cuando dependa de datos.
  _Excepción, aceptada el 2026-12-14_: `app-scheme` no tiene caso en el corpus, porque cada caso del
  corpus es una limpieza y Smart Cleaner rechaza un esquema que no es web (`url.unsupported-scheme`).
  Lo cubren su caso en `apps/api/tests/fixtures/check/reference.json` y la prueba del catálogo
  `packages/rules/tests/explain.test.ts`.
- **FR-005**: Ninguna señal nueva MUST introducir una petición de red, ni en las herramientas
  locales (001, FR-006) ni en la fase 1 de Smart Check. Las nueve se deciden sobre la cadena de la
  URL.
- **FR-006**: Toda señal que dependa de datos del catálogo MUST quedar reflejada en el
  `catalogVersion` que ya devuelven las respuestas (Principio X).
- **FR-007**: El compendio (`docs/compendio-ataques-url.md`) MUST actualizarse con cada señal que
  entre, en su fila de cobertura y en su candidata del anexo A.
- **FR-008**: La gravedad de cada señal nueva en Explain URL MUST repartirse según si la forma
  **admite una explicación honesta**: `caution` cuando no la admite (un carácter invisible en un
  nombre de dominio, una barra invertida en la autoridad, un separador que no separa, un esquema que
  abre un programa con argumentos) e `info` cuando sí (un punto ideográfico, una ruta en el fragmento,
  un documento en una plataforma compartida). Toda la etapa C es `info` (FR-030). Una señal que
  extiende a otra MUST heredar su gravedad, para que la misma forma no pese distinto según en qué
  parte de la URL esté. El reparto concreto está en
  [contracts/signal-codes.md](./contracts/signal-codes.md). La gravedad es independiente del efecto
  en el nivel de Smart Check, que lo fija FR-003.

**Etapa A — sin datos nuevos**

- **FR-010**: Explain URL MUST señalar los **caracteres invisibles** que IDNA elimina del host:
  `U+200B` (espacio de anchura cero), `U+00AD` (guion suave), `U+2060` (unión sin anchura) y `U+FEFF`.
  `U+200C` y `U+200D` no están aquí: el analizador no los elimina, rechaza la URL, y van en FR-011
  (Clarifications del 2026-12-13).
  La detección MUST comparar la autoridad tal como se escribió con la que resulta del análisis, como
  ya hace `parse.warning.numeric-ipv4`, porque después de IDNA el carácter ya no está
  ([research R2](./research.md)). La señal MUST nombrar el punto de código y MUST decir que el
  navegador lo quita y a qué sitio va la URL de verdad.
- **FR-011**: Los caracteres que **impiden analizar** la URL —los anuladores de dirección
  `U+202A`–`U+202E` y `U+2066`–`U+2069`, las formas fullwidth del separador (`U+FF0F`, `U+FF20`) y
  los de unión `U+200C` y `U+200D`—
  MUST NOT producir una señal, porque no hay URL que explicar: hoy dan `url.invalid` y así debe
  seguir (Principio II). Lo que esta spec añade es que ese error MUST **nombrar el carácter** que lo
  causa, ampliando `locateInvalidPart` ([research R2](./research.md)).
- **FR-011a** (corrige 001, la detección de varias URLs pegadas): la partición de la entrada en
  varias URLs MUST NOT cortar por `U+FEFF`. Un `U+FEFF` dentro de una URL es parte de ella, llega al
  analizador y, en el host, da la señal de FR-010.
- **FR-012**: Explain URL MUST señalar la **barra invertida en la autoridad** como señal propia,
  además del aviso `parse.warning.backslash` que ya existe en URL Parser y que no desaparece. La
  señal MUST nombrar el host real resultante.
- **FR-013**: La señal `nested-url` MUST detectar también la URL anidada **en el fragmento**, y su
  texto MUST decir que el fragmento no se envía al servidor y que solo lo lee la página.

**Etapa B — listas cortas en el catálogo**

- **FR-020**: Explain URL MUST señalar los **separadores Unicode engañosos** en la autoridad, desde
  una lista versionada del catálogo en la que cada punto de código declara su carácter aparente y su
  efecto, comprobado contra el analizador ([research R3](./research.md)):
  - `normalizado`: IDNA lo convierte en el separador que aparenta, y la URL **va al sitio que
    parece** (`U+3002`, `U+FF0E`, `U+FF61`, que acaban en `.`);
  - `absorbido`: no es separador, queda dentro de la etiqueta y **el dominio es otro** (`U+2215`,
    `U+2044`).
- **FR-021**: La señal de FR-020 MUST decir cuál de los dos efectos aplica, y en el caso
  `absorbido` MUST mostrar el dominio real que resulta, que llega en punycode
  (`banco.es∕acceso` → `banco.xn--esacceso-zf7d`).
- **FR-022**: Explain URL MUST señalar los **esquemas de aplicación y enlaces profundos** desde una
  lista versionada del catálogo, distinta de la de esquemas peligrosos, y MUST NOT señalar los
  esquemas de uso corriente que no ejecutan nada (`mailto`, `tel`, `sms`, `geo`).
- **FR-023**: La lista de FR-022 MUST llevar, por entrada, el motivo de estar en ella, y añadir una
  entrada MUST exigir la misma comprobación que una fuente de reputación: qué es, quién la documenta
  y por qué importa.
- **FR-024**: Explain URL MUST señalar que el sitio es una **plataforma donde publica cualquiera**,
  reutilizando `packages/rules/data/check/shared-platforms.json`, que hoy solo actúa como atenuante
  de la reputación (011). La señal MUST **nombrar la plataforma** y su texto MUST decir que la
  plataforma no es la sospechosa, sino que no responde de lo que alojan terceros. MUST NOT afirmar
  nada sobre el contenido. La señal MUST salir **solo en los sitios donde publican terceros** que
  declara cada plataforma (`publishedAt`), nunca en todo su dominio registrable: el inicio de sesión
  o el buscador de una plataforma no son páginas de terceros (Clarifications del 2026-12-13).
- **FR-025**: La señal de FR-024 MUST NOT cambiar el papel que esa lista tiene ya en la reputación
  (010, `listed-domain-shared`): se añade un uso, no se modifica el existente.

**Etapa C — criterio de interpretación**

- **FR-030**: Las señales de esta etapa MUST nacer **informativas**, sin efecto en el nivel de Smart
  Check, y su efecto solo puede revisarse con datos de su tasa de falsos positivos sobre el corpus.
- **FR-031**: Explain URL MUST mostrar el **destino de una redirección codificado**: una URL en
  base64 dentro de un parámetro, y un valor que empieza por `//`, que es una dirección absoluta a
  otro sitio. MUST NOT inventar un destino cuando la decodificación no da una URL válida, y MUST
  ceder ante el envoltorio del catálogo cuando el parámetro ya está reconocido como tal.
- **FR-032**: Explain URL MUST señalar las **formas de carga en la consulta o en la ruta**, con **un
  código de mensaje propio por forma** y no uno genérico con parámetro: recorrido de directorios
  (`../` y sus formas codificadas), secuencias `CRLF` codificadas, el mismo parámetro repetido con
  valores distintos, y un parámetro cuyo valor es una URL que apunta a una dirección privada, local o
  de metadatos. Cada señal MUST describir su forma, MUST recomendar URL Parser para verla
  decodificada, y MUST NOT afirmar que exista una vulnerabilidad ni juzgar el destino.
- **FR-033**: Explain URL MUST señalar el **token o dato personal aparente** en la URL, por su forma:
  cadenas de alta entropía de longitud propia de un token, un JWT reconocible por su estructura, y
  una dirección de correo en claro. La señal MUST explicar dónde queda escrita una URL (historial,
  `Referer`, registros del servidor y del intermediario, el chat donde se pegó) y MUST NOT reproducir
  el valor completo en un texto copiable.
- **FR-034**: La señal de FR-033 MUST NOT guardarse, registrarse ni enviarse a ningún sitio, ni
  siquiera agregada (Principio V).

### Key Entities

- **Señal**: la que ya existe en Explain URL (código estable, gravedad informativa o de precaución,
  evidencia); esta spec añade entradas, no cambia la forma.
- **Aviso de interpretación**: el de URL Parser, que dice cómo se ha leído la cadena. Ninguno
  desaparece con esta spec.
- **Lista de separadores Unicode**: dato versionado del catálogo; por punto de código, su carácter
  equivalente y si IDNA lo normaliza.
- **Lista de esquemas de aplicación**: dato versionado del catálogo; por esquema, la clase de
  programa que abre y el motivo de estar en la lista.
- **Plataforma compartida**: la lista que ya existe (011, FR-038), con un uso nuevo.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Las tres señales de la etapa A se detectan en el 100 % de un conjunto de al menos 30
  URLs construidas con cada carácter y cada forma, sin ninguna petición de red.
- **SC-002**: Cero falsos positivos de las etapas A y B sobre el corpus actual del catálogo: ninguna
  URL que hoy no tiene señales gana una. La única excepción es `shared-platform` en un sitio de
  `publishedAt`, porque ahí la señal es cierta: la prueba enumera esas URLs una por una.
- **SC-003**: Para cada señal nueva, el conjunto de referencia de 011 (SC-003) se amplía con al menos
  un caso, y el 100 % de sus URLs sigue obteniendo el nivel que fija la tabla de niveles.
- **SC-004**: El 100 % de las señales nuevas tienen su efecto declarado explícitamente en
  `levels.json`, aunque sea «sin efecto», verificado por una prueba sobre el catálogo.
- **SC-005**: Las señales de la etapa C tienen medida su tasa de falsos positivos sobre un conjunto
  de al menos 200 URLs legítimas, y está registrada antes de decidir su efecto en el nivel.
- **SC-006**: La fase 1 de Smart Check sigue cumpliendo su presupuesto de 100 ms (011, SC-001) con
  todas las señales locales nuevas activas, en un móvil de gama media.
- **SC-007**: El peso de JavaScript de cada página sigue dentro de su presupuesto (`pnpm size`), con
  las listas nuevas del catálogo incluidas.
- **SC-008**: Redirect Inspector no cambia de conducta: sus pruebas unitarias y de integración, los
  tipos de salto incluidos, pasan sin modificarse.
- **SC-009**: Ninguna señal nueva introduce las palabras «seguro» o «fiable», ni sus equivalentes en
  inglés, en ningún texto de resultado (011, SC-005 sigue pasando).

## Assumptions

- **Orden de entrega**: A, B, C, y cada etapa es una entrega independiente que vale por sí sola. La
  A no necesita ninguna decisión de producto ni datos nuevos, así que es el primer lanzamiento
  posible. La C puede posponerse sin dejar la funcionalidad a medias.
- **Dónde viven las listas nuevas**: en `packages/rules/data/`, junto a las que ya hay, cada una con
  su `source` y su `reviewed`, como el resto del catálogo.
- **Las señales nuevas no cambian los niveles de Smart Check al entrar.** Dar efecto a una señal es
  una decisión aparte, con su caso en el conjunto de referencia, y por eso FR-003 admite «sin
  efecto». Así una etapa puede entregarse sin reabrir 011.
- **El compendio es el documento de referencia** de esta spec: cada FR tiene su técnica y sus
  ejemplos allí, y el anexo A es el índice de candidatas.
- **Nombres de las señales**: se fijan al implementar, en inglés y en kebab-case, como las once
  actuales.

## Pendiente de decisión

Estas no entran en ninguna etapa hasta que se decidan. No son candidatas descartadas: son candidatas
sin respuesta.

- **Efecto en el nivel de las señales de la etapa C**, que depende de SC-005.
