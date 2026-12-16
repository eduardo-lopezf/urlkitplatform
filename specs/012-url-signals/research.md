# Research: señales nuevas de URL

**Feature**: `012-url-signals` | **Date**: 2026-12-11 | **Spec**: [spec.md](./spec.md)

Cada decisión con su razón y sus alternativas. Lo que aquí se comprueba contra el analizador se
comprobó ejecutándolo, no leyendo documentación: el analizador es `new URL` de Node 24, el mismo que
usa `packages/core/src/url/parse.ts`.

---

## R1. Dónde vive cada señal: Explain URL o URL Parser

**Decisión**: una **señal de Explain URL** (`explain.signal.*`) cuando afirma que la URL tiene una
forma que se usa para engañar; un **aviso de URL Parser** (`parse.warning.*`) cuando solo dice cómo
se ha interpretado la cadena. Las nueve de esta spec son señales; una sola conducta se añade al lado
de los avisos, el motivo del error de FR-011.

**Razón**: es la distinción que ya hay en el código y que los textos reflejan. `parse.warning.backslash`
explica un hecho neutro («los navegadores las leen como barras normales, pero otros programas no»);
`explain.signal.homograph` acusa una intención. Mezclarlas obligaría a decidir en cada caso si un
aviso cambia el nivel de Smart Check, que es la diferencia práctica: los avisos no están en
`levels.json` y las señales sí.

**Alternativas descartadas**:

- **Un solo mecanismo**, convirtiendo los cinco avisos en señales: cambiaría el significado de
  códigos publicados (Principio X) y haría que una URL con un tabulador —que el navegador arregla
  solo— pesara igual que un homógrafo.
- **Decidirlo señal a señal sin criterio escrito**: es lo que había, y es la razón de que la barra
  invertida esté hoy en el lado que no cambia el nivel aunque su uso en la autoridad sea deliberado.

**Consecuencia**: la barra invertida tendrá **las dos cosas** (FR-012), y no es una duplicación: el
aviso dice qué ha hecho el analizador y la señal dice que alguien lo buscó.

---

## R2. Caracteres invisibles: hay que mirar la URL antes de IDNA

**Comprobación** (Node 24, `new URL`):

| Entrada en el host | Resultado |
|---|---|
| `U+200B` ZERO WIDTH SPACE | host `example.net` — **desaparece** |
| `U+00AD` SOFT HYPHEN | host `example.net` — **desaparece** |
| tabulador, `CR`, `LF` | host `example.net` — **desaparece** (ya cubierto por `parse.warning.control-chars`) |
| `U+202E` RIGHT-TO-LEFT OVERRIDE | **`ERR_INVALID_URL`** |

**Comprobación ampliada** (2026-12-13, al escribir 012/T005; Node 24.21.0 y Node 26, mismo resultado):

| Entrada en el host | `new URL` | `parseUrl` |
|---|---|---|
| `U+2060` WORD JOINER | desaparece | igual |
| `U+200C` ZERO WIDTH NON-JOINER, `U+200D` ZERO WIDTH JOINER, entre letras latinas | **`ERR_INVALID_URL`** (IDNA, CONTEXTJ) | igual |
| `U+FEFF` ZERO WIDTH NO-BREAK SPACE | desaparece | **explica `https://exam`**: la detección de varias URLs corta por `\s`, que en JavaScript incluye `U+FEFF` |

La primera redacción daba `U+200B`–`U+200D` como un bloque que IDNA elimina; solo `U+200B` lo es.

**Decisión**: dos conductas distintas, porque son dos casos distintos.

1. Los que **IDNA elimina** (`U+200B`, `U+00AD`, `U+2060`, `U+FEFF`) producen señal. Y la
   señal no puede calcularse sobre `url.host.unicode`, porque ahí el carácter ya no está: hay que
   comparar la autoridad **cruda** (`splitRaw(input).host`) con la analizada, exactamente como ya
   hace el aviso `parse.warning.numeric-ipv4` (`raw.host !== url.hostname`). El patrón existe; se
   reutiliza.
2. Los **anuladores de dirección** (`U+202A`–`U+202E`, `U+2066`–`U+2069`) y los de unión
   (`U+200C`, `U+200D`) **no** producen señal: la
   URL es inválida y el producto ya responde `url.invalid`, que es lo correcto (Principio II: ante
   una entrada inválida, error explícito, nunca un resultado silenciosamente incorrecto). Lo único
   que falta es que el error **diga qué carácter** lo causa, que es trabajo de `locateInvalidPart`.

**Razón**: la señal útil es «el navegador quita este carácter y vas a `example.net`», que es
información sobre una URL válida. Para una URL que no se puede analizar no hay nada que explicar, y
fingir una señal obligaría a analizar a mano lo que WHATWG dice que no es una URL.

**Alternativas descartadas**:

- **Detectar sobre el host normalizado**: no funciona, el carácter ya no existe.
- **Normalizar nosotros antes de llamar al analizador**: duplicaría IDNA en el núcleo, que es
  exactamente lo que el Principio II evita delegando en el estándar.
- **Rechazar la URL con el carácter invisible**: el navegador la acepta y la abre; rechazarla daría
  una respuesta distinta de la realidad que vive la persona.

**Consecuencia para los datos**: el conjunto de caracteres invisibles es una propiedad de Unicode,
no una política de producto. Va en **código**, no en el catálogo, y la etapa A no añade ningún fichero
de datos (sí filas a `levels.json`: R10).

**Consecuencia para `parseUrl`** (2026-12-13): la detección de varias URLs pegadas, de la 001, no
debe cortar por `U+FEFF`, o la URL que se explica es otra (spec FR-011a). Es una corrección de la 001
que entra con la etapa A.

---

## R3. Separadores Unicode: dos efectos, no uno

**Comprobación** (Node 24, `new URL`):

| Entrada | Resultado | Efecto |
|---|---|---|
| `google。com` (`U+3002`) | host `google.com` | **normalizado**: va al sitio que parece |
| `example．net` (`U+FF0E`) | host `example.net` | normalizado |
| `example｡net` (`U+FF61`) | host `example.net` | normalizado |
| `banco.es∕acceso` (`U+2215`) | host `banco.xn--esacceso-zf7d` | **absorbido**: el dominio es otro |
| `banco.es⁄acceso` (`U+2044`) | host `banco.xn--esacceso-f03d` | absorbido |
| `banco.es／acceso` (`U+FF0F`) | `ERR_INVALID_URL` | inválida |
| `banco.es＠evil.net` (`U+FF20`) | `ERR_INVALID_URL` | inválida |

**Decisión**: la lista del catálogo declara, por punto de código, su carácter aparente y su efecto,
con dos valores: `normalizado` y `absorbido`. Los que hacen inválida la URL **no entran en la
lista**: caen en FR-011, junto con los anuladores de dirección.

**Razón**: el aviso correcto es opuesto en cada caso. En `google。com` la URL va a Google de verdad y
el riesgo es solo que alguien lo use para que un filtro no reconozca el dominio; en `banco.es∕acceso`
el dominio real es `banco.xn--esacceso-zf7d`, que casi seguro no existe. Un solo texto para los dos
sería falso en uno de ellos. Esta es la razón de que la comprobación empírica esté en esta spec: el
compendio los agrupaba, y agrupados no se pueden explicar.

**Alternativas descartadas**:

- **Una lista sin el campo de efecto**, resolviéndolo en código: el efecto depende de la versión de
  UTS46 que lleve Node, así que es un dato que hay que poder corregir sin tocar el núcleo, y que debe
  quedar fijado por una prueba contra el analizador.
- **Derivarlo de la categoría Unicode** en tiempo de ejecución: ni la categoría ni la propiedad de
  confundible dicen si IDNA lo mapea. Lo único fiable es preguntarlo al analizador, y eso es una
  prueba, no una regla de ejecución.

---

## R4. Lista de esquemas de aplicación

**Decisión**: una lista versionada aparte de la de esquemas peligrosos, con el esquema, la clase de
programa que abre y el motivo. Parten los cuatro que hoy marca `dangerous-scheme` (`javascript`,
`data`, `vbscript`, `file`), que no cambian.

**Qué entra**: esquemas que pasan argumentos a un programa instalado, con caso documentado de abuso
(`ms-msdt`, `search-ms`, `ms-officecmd`, `intent`) y los de aplicación de terceros que el catálogo
reconozca. **Qué no entra**: `mailto`, `tel`, `sms`, `geo` y los demás de uso corriente que no
ejecutan nada con argumentos, porque alarmarían en enlaces legítimos y frecuentes (FR-022).

**Razón**: es la única familia del compendio en la que un enlace produce ejecución fuera del
navegador, y la lista cambia con cada aplicación que se instala en el mundo, así que es dato y no
código. Añadir una entrada exige la misma diligencia que una fuente de reputación (FR-023): qué es,
quién documenta el abuso y por qué importa.

**Alternativas descartadas**:

- **Marcar todo esquema que no sea `http`/`https`/los cuatro peligrosos**: alarmaría en `mailto:`,
  que es el enlace no web más común de la web.
- **Reutilizar el aviso `parse.warning.non-special-scheme`**: ese aviso dice algo distinto y más
  débil (que distintos programas pueden interpretar la URL de otra forma) y no distingue `mailto:`
  de `ms-msdt:`.

---

## R5. Destino de redirección codificado

**Decisión**: se señala cuando se cumple **todo**: el valor de un parámetro decodifica a una URL
absoluta `http`/`https` válida —base64 estándar o `base64url`, con o sin relleno—, o empieza por
`//` seguido de algo que es un host válido. Si la decodificación no da una URL válida, **no sale la
señal** (FR-031). Si el parámetro ya está reconocido como envoltorio del catálogo, manda el
envoltorio y no se duplica.

**Razón**: un identificador cualquiera decodifica a basura con probabilidad altísima, y una señal
que acierta la mitad de las veces es peor que ninguna. Exigir que el resultado sea una URL absoluta
válida es un filtro barato y muy selectivo.

**Alternativas descartadas**:

- **Señalar todo valor que parezca base64**: la mitad de los identificadores de sesión del mundo lo
  parecen.
- **Probar más codificaciones** (hex, ROT13, doble base64): coste alto y casos vistos muy raros; si
  aparecen, se añaden luego sin cambiar el código de mensaje.

**Precisado al implementar (2026-12-14)**: solo se mira la consulta; el valor se decodifica sin
convertir `+` en espacio, porque `+` es un carácter de base64; y un valor que empieza por `//` solo
cuenta si lo que sigue es una IP o un dominio con sufijo público.

---

## R6. Formas de carga en la consulta, y el límite del núcleo

**Decisión**: cuatro códigos de mensaje independientes (recorrido de rutas, `CRLF`, parámetro
repetido con valores distintos, destino interno), nunca uno genérico con parámetro (Clarifications).

**El límite que hay que escribir**: el cuarto, «un parámetro cuyo valor apunta a una dirección
privada, local o de metadatos», **solo puede decidirse sin red** para:

- literales de IP en rango privado, de loopback, de enlace local o de metadatos
  (`169.254.169.254`, `127.0.0.0/8`, `10/8`, `172.16/12`, `192.168/16`, `::1`, `fc00::/7`), en
  cualquiera de sus formas (decimal, hexadecimal, octal, IPv4 en IPv6), para lo que se reutiliza la
  normalización que ya existe;
- una lista corta de nombres conocidos (`localhost`, `metadata.google.internal`,
  `metadata.goog`, `instance-data`).

Un nombre público que resuelve a una dirección privada (`127.0.0.1.nip.io`) **no se detecta**, y así
debe decirlo el texto. Resolverlo exigiría DNS, que el núcleo no tiene y no va a tener (Principio I).

**Razón**: la protección real contra el SSRF es la del cliente HTTP (Principio V) y está completa.
Esta señal no protege nada: hace legible una carga que hoy pasa en silencio. Prometer más sería
mentir sobre lo que se comprueba, que es justo lo que el producto evita en todos sus textos.

**Alternativas descartadas**:

- **Resolver el nombre para decidir**: rompe la pureza del núcleo y convierte una herramienta local
  en una que habla con la red (001 FR-006).
- **Un solo código con un parámetro `kind`**: descartado en Clarifications; repartirlo después sería
  MAJOR.

**Precisado al implementar (2026-12-14)**:

- **Salto de línea**: no basta un `%0A`, que es normal en un texto para compartir
  (`texto=Hola%0Aqué tal`). Cuenta un salto seguido de algo con forma de cabecera (`Set-Cookie:`),
  que es la forma de la inyección, decodificado una y dos veces.
- **Parámetro repetido**: no cuentan los nombres en notación de lista (`tags[]`), que PHP y Rails
  leen como lista a propósito.
- **Rangos internos**: los de arriba, más `0.0.0.0/8` y el enlace local entero (`169.254.0.0/16` y
  `fe80::/10`), y las dos formas de un nombre local (`localhost` y `*.localhost`).
- La etapa C solo mira direcciones web (`http`, `https`), como el resto de la consulta.

---

## R7. Token o dato personal aparente

**Decisión**: tres formas, con un código cada una.

1. **JWT**: por estructura (tres partes separadas por `.`, la primera decodifica a un JSON con
   `alg`). Es determinista y sin falsos positivos.
2. **Token genérico**: valor de longitud ≥ 24 con entropía de Shannon por carácter por encima de un
   umbral que se fija con el corpus, y nombre de parámetro que no esté en el catálogo de
   seguimiento ni en las excepciones funcionales.
3. **Correo en claro**: por forma, en el valor de un parámetro o en la ruta.

La señal **nunca reproduce el valor completo** en un texto copiable (FR-033) y **no se guarda ni se
agrega** (FR-034). Las tres nacen `info` (FR-008).

**Razón**: 1 y 3 son seguras; 2 es la que justifica que toda la etapa C sea informativa y que su
umbral se decida con datos (SC-005), no por intuición.

**Alternativas descartadas**:

- **Lista de nombres de parámetro** (`token`, `key`, `auth`): el caso que importa es el parámetro con
  nombre inocente, y la lista no acabaría nunca.
- **Avisar solo al compartir el resultado**: útil, pero es una conducta de la interfaz y no cubre a
  quien pega la URL en otro sitio, que es a quien se quiere ayudar.

**Precisado al implementar (2026-12-14)**:

- El valor se lee con la decodificación de formulario: en la consulta `+` es un espacio, y una frase
  buscada (`q=como+limpiar+un+enlace`) no parece un token.
- Un valor en base64 que decodifica a una URL es un destino, no un token: lo dice
  `encoded-destination` y no sale además `secret-token`.
- También se miran los parámetros del fragmento, donde los inicios de sesión dejan
  `access_token`; por eso `secret-email` puede tener `where: fragment`, además de `query` y `path`.
- `evidence` lleva el nombre y los **cuatro** primeros caracteres del valor.
- Umbral: 3,5 bits por carácter, decidido por la persona el 2026-12-14 (T062). La medida está en
  [validation/false-positives.md](./validation/false-positives.md).

**Precisión del 2026-12-15 (catálogo 1.11.0)**: «que no esté en el catálogo» quiere decir que no lo
nombre una regla que se aplica a ese sitio: global o acotada a su dominio. Las excepciones de la regla
no cuentan, porque marcan el nombre como funcional. Hasta entonces bastaba con que el nombre estuviera
en el catálogo para cualquier dominio. Con `tracking.x-share` (`s` y `t`, solo en X), eso habría
silenciado `secret-token` en `?t=…` en todos los sitios; ahora `t` solo se ignora en X. La medida de
falsos positivos sobre las 219 URLs legítimas no cambia.

---

## R8. El `meta refresh` ya está hecho (hallazgo)

**Hallazgo**: la candidata A13 del compendio —reconocer que la página final redirige por sí misma—
**ya está implementada**, y lo estaba desde la 001:

- `HopType` incluye `'meta-refresh'`, `'javascript'` e `'interstitial'`
  (`packages/core/src/tools/inspect/types.ts`).
- `packages/core/src/tools/inspect/logic.ts` los resuelve con `parseMetaRefresh`,
  `detectJsRedirect` y `findInterstitialLink`, sobre los primeros bytes del cuerpo HTML que el
  adaptador ya entrega (`HopResponse.html`, ≤ 256 KB), y **sigue** el salto en lugar de quedarse en
  el `200`.
- La interfaz los nombra: `ui.inspect.type.meta-refresh` y `ui.inspect.type.javascript`
  («Redirección JavaScript (detectada, no ejecutada)»).
- Hay pruebas unitarias (`packages/core/tests/unit/inspect.test.ts`) y de integración
  (`apps/api/tests/integration/inspect.test.ts`).

**Decisión**: la etapa D desaparece de la spec, con sus cuatro requisitos y su historia de usuario.
No hay nada que construir, y la 012 se queda **sin ninguna señal que toque la red**.

**Consecuencia fuera de la spec**: `docs/compendio-ataques-url.md` daba la técnica 2.7 como no
cubierta y la ponía como candidata A13. Está mal y se corrige: es cobertura existente de Redirect
Inspector. Es el segundo error de ese tipo que aparece al verificar el compendio contra el código, y
la razón de que FR-007 obligue a mantenerlo al día con cada señal que entre.

---

## R9. Plataforma compartida: un uso nuevo de una lista que existe

**Decisión**: reutilizar `packages/rules/data/check/shared-platforms.json` tal como está —dominio
registrable y motivo— sin cambiar su forma ni el papel que ya tiene en la reputación (FR-025). La
señal **nombra la plataforma** y su texto dice que la plataforma no es la sospechosa
(Clarifications).

**Razón**: la lista ya tiene el dato y ya pasó su revisión en la 011
(`specs/011-smart-check/validation/shared-platforms.md`). Duplicarla para Explain URL sería dos
listas que se desincronizan.

**Lo que hay que vigilar**: hoy la lista existe para **atenuar** un hallazgo de reputación, así que
sus candidatas se eligieron con ese criterio. Como señal propia se mostrará en URLs sin ningún otro
hallazgo, y eso cambia el listón: una plataforma que casi nadie usa para publicar páginas de terceros
no molesta como atenuante y sí molesta como aviso. La entrega de la etapa B debe revisar la lista con
el criterio nuevo y registrarlo en `validation/`.

**Corrección (2026-12-13, decidida por la persona en 012/T029)**: la revisión mostró que el
problema no es qué plataformas entran, sino que el dominio registrable es demasiado ancho. Con
`google.com` o `live.com` la señal salía en el buscador, en Gmail y en los inicios de sesión: 38 de las
282 URLs del corpus. La lista gana un campo opcional, `publishedAt`, con los sitios donde publican
terceros y el nombre de cada producto. La señal solo sale ahí, y la reputación usa la lista como
siempre. «Sin cambiar su forma» deja de ser cierto, pero el cambio es solo añadir un campo opcional,
así que es MINOR y no retira ninguna entrada (`validation/shared-platforms.md`).

---

## R10. Versión del catálogo

**Decisión** (corregida el 2026-12-13, al generar las tareas): la etapa A no añade ficheros de datos
(R2), pero sí **filas a `levels.json`**, y añadir una fila es MINOR del catálogo
([contracts/signal-codes.md](./contracts/signal-codes.md)). Así que la etapa A lleva el catálogo de
1.8.1 a **1.9.0**, y la etapa B, con sus dos ficheros nuevos, su esquema, su entrada en el compilador
y su `catalog.lock.json`, a la **siguiente MINOR** (1.10.0 si nada entra antes). La 1.7.0, que esta
funcionalidad tenía reservada, la tomó el 2026-12-12 la lista de acortadores al pasar al catálogo
(011 research R12), y la 1.8.0, ese mismo día, las marcas de verificación de la 013 (013 research R9).
Si otra funcionalidad entra antes, cada etapa toma la siguiente MINOR libre. La etapa C no añade
datos propios, salvo el umbral de entropía de R7, que va en código con su prueba, y su exención en el
`source` de `levels.json`, que no cambia la versión.

La primera redacción decía que la etapa A no cambiaba la versión porque no añadía datos; se pasó por
alto que sus filas de la tabla de niveles son datos del catálogo.

**Razón**: Principio X. Añadir es MINOR; nada de lo que entra cambia el identificador, el modo ni el
significado de una regla publicada.

---

## R11. Pruebas

**Decisión**: núcleo primero (Principio VI), con tres capas.

1. **Unitarias del núcleo**, por señal, con casos normales y límite, escritas en rojo primero. Las
   de R2 y R3 incluyen una **prueba de contrato contra el analizador**: para cada punto de código de
   la lista, comprobar que `new URL` hace lo que la lista declara. Si una versión de Node cambia
   UTS46, falla ahí y no en producción.
2. **Pruebas del catálogo** (etapa B): esquema, identificadores únicos, y la lista de separadores
   frente al analizador.
3. **Corpus y conjunto de referencia**: un caso por señal en el corpus del catálogo (FR-004) y en el
   conjunto de referencia de Smart Check (SC-003), más el conjunto de ≥ 200 URLs legítimas de SC-005
   para medir los falsos positivos de la etapa C antes de darle efecto a sus señales.

**Lo que no hace falta**: nada de extremo a extremo nuevo más allá de que las páginas de Explain URL
y URL Parser sigan pasando sus pruebas, porque no hay interfaz nueva: son entradas más en listas que
ya se pintan.

---

## R12. Qué señales entran en la tabla de niveles de Smart Check

**Decisión**: las señales de las **etapas A y B entran** en `packages/rules/data/check/levels.json`,
cada una con un apartado de los siete que ya existen. Las de la **etapa C no entran**, y su motivo
queda escrito en el `source` del fichero y en
[contracts/signal-codes.md](./contracts/signal-codes.md).

**Razón**: los siete apartados de Smart Check (sitio real, disfraz, seguimiento, destino oculto,
destino, cifrado, reputación) son lo que una persona necesita para decidir si abre un enlace que le
ha llegado por un mensaje. Un recorrido de directorios en la consulta, un parámetro repetido o un
token con entropía alta no son eso: no cambian la respuesta a «¿lo abro?» y sí añaden ruido a quien
no es técnico. Forzarlas obligaría además a inventar un apartado nuevo, y
`CheckItemSchema.id` es un `z.enum` del contrato (`packages/contracts/src/v1/check.ts`): cambiarlo
para mostrar a quien recibe un SMS un aviso de inyección sería el peor cambio de contrato posible, uno
que no sirve a nadie.

Esto **afina FR-003 sin contradecir su decisión**: lo decidido fue que ninguna señal nueva cambia el
nivel por defecto y que «sin efecto» es una respuesta válida. «No entra en la tabla, con su motivo
escrito» es la forma más fuerte de «sin efecto», y se añade como opción explícita para que nadie
tenga que inventar un apartado para cumplir el requisito.

**Cómo se escribe «sin efecto» para las que sí entran**: con `effect: "info"`, que es el valor que ya
usan `unusual-port` y `nested-url` y que el contrato acepta
(`effect: z.enum(['red', 'yellow', 'incomplete', 'info'])`). No hace falta ningún valor nuevo ni
cambiar el esquema.

**Apartados que les tocan** a las que entran, sin estrenar ninguno:

| Señal | Apartado | Efecto de partida |
|---|---|---|
| Caracteres invisibles | `deception` | `yellow` |
| Barra invertida | `deception` | `yellow` |
| Separadores Unicode, efecto `absorbido` | `deception` | `yellow` |
| Separadores Unicode, efecto `normalizado` | `deception` | `info` |
| URL anidada en el fragmento | `hidden-destination` | `info` |
| Esquemas de aplicación | `deception` | `yellow` |
| Plataforma compartida | `real-domain` | `info` |

**Alternativas descartadas**:

- **Un apartado nuevo, «la URL lleva algo raro dentro»**: cambia el enum del contrato y empeora
  Smart Check para su público.
- **Meterlas en `deception` con `info`**: aparecerían en la lista breve de Smart Check como un punto
  más sin consecuencia, que es ruido con forma de aviso.
- **Que la etapa C no tenga señal en ninguna herramienta**: pierde lo que sí aporta, que es hacer
  legible en Explain URL —cuyo público es técnico— una carga que hoy pasa en silencio.
