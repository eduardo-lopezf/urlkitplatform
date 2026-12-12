# Research: Smart Check (011)

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Fecha**: 2026-12-10

Cada decisión con su razón y sus alternativas. La spec ya fija qué señales dan cada nivel
(Clarifications del 2026-12-10). Este documento no reabre eso, solo decide cómo se materializa.

## R1 — Una herramienta `check` con un endpoint y un campo `follow`

**Decisión**:

- Un `ToolId` nuevo, `check`, registrado en el registro común con `runsOn: 'client'`.
- Su `run()` sin adaptadores de red es la fase 1, igual que `explain`. Con `follow: true` y los
  adaptadores del servidor (`fetchChain`, `lookupReputation`), es la fase 2.
- Un solo endpoint, `POST /v1/check`, con `follow` opcional y `false` por defecto
  ([api-check.md](./contracts/api-check.md)).
- La primera parte de la entrega solo acepta `follow: false` (o el campo ausente): con `true`
  responde `400 check.follow-unavailable`. La segunda parte lo activa, y eso no rompe nada: un valor
  que se rechazaba pasa a aceptarse.

**Razón**:

- La fase 2 es la fase 1 más la cadena: comparten entrada, tabla de niveles, lista breve y
  recomendaciones. Separarlas en dos herramientas duplicaría todo el resultado.
- La web ejecuta la fase 1 en el navegador (001, FR-006), exactamente como hace con Explain URL, y
  solo llama a la API al pulsar «Comprobar a dónde lleva».
- `runsOn` no se lee en ningún sitio del código. Es documentación, y `client` describe bien lo que
  se ejecuta sin la API.

**Alternativas descartadas**:

- **Dos herramientas, `check` y `check-destination`**: dos `ToolId`, dos páginas lógicas y dos
  contratos casi iguales para un mismo resultado.
- **Dos endpoints** (`/v1/check` y `/v1/check/destination`): el contrato queda igual de claro con
  `follow`, y la cuota se decide igual tras validar.
- **Componer en la web, llamando a `/v1/reputation`, sin herramienta propia**: viola el Principio IV
  (la capacidad no estaría en la API) y el VIII (decidir el nivel en la interfaz es lógica de producto
  fuera del núcleo).
- **Ampliar `runsOn` con un valor `'both'`**: cambia un tipo del registro que nadie lee, sin
  ventaja.

## R2 — La fase 1 compone funciones puras existentes

**Decisión**: `packages/core/src/tools/check/local.ts` reúne, sin red:

- las señales de Explain URL (la función `signals` que ya usa `explainTool`, exportada para
  reutilizarla) y el dominio registrable real;
- la limpieza de Smart Cleaner en modo `safe` (parámetros quitados, plataformas y URL limpia);
- el acortador conocido (`SHORTENER_HOSTS` de `tools/suggest.ts`), el envoltorio (reglas `wrappers`
  del catálogo) y el enlace encubierto (`matchCloakedLink`).

Ninguna de esas piezas cambia de comportamiento. `suggestTool()` sigue existiendo, porque la usa la
prueba de la 001 (T097), pero la página de inicio deja de llamarla: la lógica de «dos URLs → URL Diff»
pasa a `extractLinks` (R3).

**Razón**: el Principio I pide herramientas independientes y la spec pide no inventar comprobaciones.
Componer las funciones puras garantiza que Smart Check y cada herramienta de detalle digan lo mismo
del mismo enlace.

**Alternativa descartada**: llevar `SHORTENER_HOSTS` al catálogo de reglas. Sería más coherente con
el Principio X, pero cambia la 001 sin que esta spec lo pida. Queda anotado para cuando la lista
necesite crecer. **Revocada el 2026-12-12** por decisión de la persona, cuando la lista creció con
`lili.ly` (R12).

## R3 — Extraer enlaces de un texto

**Decisión**: una función pura, `extractLinks(text)`, en `packages/core/src/tools/check/extract.ts`:

- Reconoce `http://`, `https://` y `www.` (al que antepone `https://` y lo marca como
  `schemeAssumed`). Sin modelos de IA (FR-003).
- Un enlace termina en el primer espacio, salto de línea, `<`, `>` o comilla. Después se descartan la
  puntuación final (`.,;:!?…`) y los cierres sin pareja (`)`, `]`, `}`, `»`, `”`), para que no se
  pierda el `)` de una URL de Wikipedia.
- Si la entrada entera es un solo token sin espacios, se trata como un único enlace aunque no tenga
  esquema, como hoy en la página de inicio (`ejemplo.xyz/pago`).
- Devuelve `{ kind: 'none' } | { kind: 'one', link } | { kind: 'many', links, truncated } |
  { kind: 'pair', a, b }`. `pair` aparece solo si la entrada son exactamente dos URLs separadas por
  espacio y nada más (FR-002).
- Límite de entrada: el de todas las herramientas (`MAX_INPUT_LENGTH`, 32 000 caracteres) y 20 enlaces. Si hay más, se devuelven los 20 primeros con
  `truncated: true`.

**Razón**: la puntuación pegada es el fallo más común al copiar de WhatsApp o de un SMS. Las reglas
son las mismas que usan los clientes de mensajería para resaltar enlaces, sin depender de ellos.

**Alternativas descartadas**: una dependencia de detección de enlaces (`linkifyjs` u otra) añade peso
a la página de inicio y no cumple el Principio VII. Una expresión regular tipo RFC 3986 completa
acepta demasiado texto normal como enlace.

## R4 — La fase 2: la cadena y la reputación, sin una sonda TLS aparte

**Decisión**:

- La fase 2 sigue la cadena con `fetchChain` sin cuerpo (las mismas reglas, límites y protección SSRF
  que Redirect Inspector y URL Reputation) y llama a `reputationOfChain` (010) sobre esa cadena.
- La validez del certificado se lee de la propia cadena: `safeFetch` valida el certificado en cada
  salto `https`, y un fallo detiene la cadena con `inspect.tls`.
- No se ejecutan las sondas de cabeceras, DNS, metadatos ni la de TLS completa.

Cómo se interpreta la cadena (Clarifications):

| Observación | Efecto |
|---|---|
| `stopReason: 'final'` en `https`, sin `https-downgrade` | Conexión cifrada y certificado válido |
| Destino final en `http`, o un salto con `https-downgrade` | Amarillo |
| `inspect.tls` | Amarillo (certificado inválido) |
| `inspect.blocked.*` salvo `unresolvable`, `loop`, `max-hops` | Amarillo (cadena bloqueada) |
| `inspect.timeout`, `inspect.network`, `inspect.blocked.unresolvable` | Incompleto |
| Reputación `disabled`, o ninguna fuente `loaded` | Incompleto |

**Razón**:

- FR-034 dice que las cabeceras, los metadatos y el DNS no deciden el nivel. Ejecutarlos gastaría
  tiempo (SC-002, 5 s) y conexiones salientes sin cambiar nada.
- Una segunda conexión TLS al destino solo para leer el certificado repetiría lo que la cadena ya ha
  comprobado.

**Alternativas descartadas**:

- **Llamar a `securityTool`**: hace todo lo anterior y más. Smart Check solo necesita dos de sus
  partes.
- **`probeTls` sobre el destino final**: da detalles (caducidad, cadena) que el público de Smart
  Check no usa. Están a un clic, en TLS o en Security Analysis.

## R5 — La tabla de niveles y las plataformas compartidas son datos del catálogo

**Decisión**: dos ficheros nuevos en `packages/rules/data/check/`, con su JSON Schema y el catálogo en
la **1.6.0** (MINOR) ([levels-catalog.md](./contracts/levels-catalog.md)):

- `levels.json`: para cada **condición** (un código de hallazgo existente, una condición propia de la
  fase 1 o de la cadena, o un estado de la reputación), su efecto (`red`, `yellow`, `incomplete`, `info`), el código del motivo en lenguaje
  llano, el punto de la lista breve al que afecta y la herramienta que se recomienda.
- `shared-platforms.json`: dominios registrables donde terceros publican sus propias páginas, cada
  uno con su motivo (FR-038).

El nivel se calcula así, en el núcleo:

1. Rojo si alguna condición es `red`.
2. Si no, amarillo si alguna es `yellow`.
3. Si no, en la fase 1, «falta comprobar» (`pending`).
4. Si no, en la fase 2, «incompleto» si alguna es `incomplete`.
5. Si no, «sin señales de alarma» (`no-signals`).

Una coincidencia de reputación solo por dominio es `red`, salvo que su dominio esté en
`shared-platforms.json`, en cuyo caso es `yellow` (FR-032).

**Razón**: el Principio X y FR-031. Cambiar el efecto de una señal cambia lo que se le dice a una
persona: tiene que quedar versionado y declararse en `catalogVersion`.

**Contenido inicial de `shared-platforms.json`**: solo plataformas que no estén ya en la sección
privada de la Public Suffix List (allí cada usuario es un dominio registrable aparte, por ejemplo
`github.io`, `blogspot.com`, `netlify.app`, `pages.dev`, `web.app`). La primera tarea de la entrega
2 comprueba cada candidata contra la PSL que usa el núcleo y la deja en
`validation/shared-platforms.md`. Candidatas iniciales: `google.com` (Docs, Forms, Sites),
`microsoft.com` y `live.com` (Forms, OneDrive), `dropbox.com`, `notion.site`, `wixsite.com`,
`weebly.com`, `linktr.ee`, `typeform.com`, `jotform.com`. La lista se cierra con el conjunto de
referencia de SC-003 (R10).

**Alternativa descartada**: añadir el efecto a `security/severities.json`. Las gravedades son de
Security Analysis, que no tiene nivel (FR-063). Mezclarlas obligaría a que un cambio en Smart Check
afectara a la otra herramienta.

## R6 — Códigos nuevos `check.*`

**Decisión** (en `packages/core/src/codes.ts`, textos en `packages/i18n`, es y en):

- Niveles: `check.level.red`, `check.level.yellow`, `check.level.pending`, `check.level.incomplete`,
  `check.level.no-signals`.
- Motivos en lenguaje llano: `check.reason.<id>`, uno por fila de `levels.json` (por ejemplo,
  `check.reason.dangerous-scheme`, `check.reason.lookalike-domain`, `check.reason.listed-url`,
  `check.reason.listed-domain-shared`, `check.reason.not-encrypted`, `check.reason.unreachable`…).
  El hallazgo técnico original va en los parámetros (`finding`), para que la herramienta de detalle
  diga lo mismo con su propio texto.
- Lista breve: `check.item.<id>` para `real-domain`, `deception`, `tracking`, `hidden-destination`,
  `destination`, `encryption` y `reputation`, con estado `ok`, `warn`, `problem` o `not-checked`.
  Además, `check.item.real-domain.wrapped` para el sitio real de un enlace de paso (R11).
- Consejos: `check.advice.<level>.<n>`, de dos a cuatro por nivel.
- Aviso fijo del nivel bueno: `check.disclaimer.no-signals`.
- Errores: `check.no-links` (texto sin enlaces) y `check.follow-unavailable` (entrega 1).

Una prueba recorre los catálogos de `check.*` en los dos idiomas buscando «seguro», «segura», «fiable»,
«de confianza», «safe», «trusted», «secure» y «reliable», y falla si aparecen fuera de
`check.disclaimer.no-signals`, donde la frase es «no garantiza que sea seguro» (SC-005, FR-036).

**Razón**: el núcleo no tiene texto (Principio X) y los textos para un público no técnico son
distintos de los de Explain URL. Por eso los motivos tienen códigos propios en vez de reutilizar
`explain.signal.*`.

## R7 — Cuotas: `local` para la fase 1 y un grupo nuevo, `check`, para la fase 2

**Decisión**:

- `POST /v1/check` con `follow: false` cuenta en el grupo `local`, como Explain URL.
- Con `follow: true` cuenta en un grupo nuevo, `check`, con los límites de `inspect` en cada plan de
  `plans.json` (10 por hora y 50 al día para el anónimo), igual que hizo la 010 con `reputation`.
- La ruta elige el grupo **tras validar** la petición, y antes de invocar (Principio VIII).

**Razón**: la spec, en Assumptions (límites gratuitos), y FR-026. Que el grupo sea propio cumple que
superarlo no bloquee las demás herramientas (002, FR-005).

## R8 — Smart Check fuera de lotes, historial e informes

**Decisión**:

- `ToolId` gana `check`.
- Los lotes (005), el historial (007) y los informes (008) siguen con sus once herramientas. Para que
  el tipo lo diga, aparece `StorableToolId = Exclude<ToolId, 'check'>`:
  - `TOOL_REQUESTS`, `TOOL_RESULTS`, `ITEM_FIELDS` y `ROW_COLUMNS` se tipan con `StorableToolId`;
  - `BatchCreateRequest.tool` usa un esquema de once valores, `StorableToolIdSchema`. El enum
    publicado de los lotes no cambia.
- `invokeTool()` sí incluye `check`, porque la ruta pasa por ahí.

**Razón**: la spec deja fuera de alcance el historial, los lotes y los informes. Si se añadiera
`check` a `TOOL_REQUESTS`, el historial y los lotes lo aceptarían sin más, porque se construyen a
partir de esas claves.

**Alternativa descartada**: aceptarlo en lotes, historial e informes ya. Es poco código, pero obliga
a definir columnas de CSV (contrato público, 008) y la conducta de un lote con `follow`. Mejor en
una spec propia.

## R9 — La web: una isla, un resultado y dos sitios

**Decisión**:

- `apps/web/src/islands/CheckIsland.vue` lleva la entrada, la elección entre varios enlaces y el
  botón de la fase 2. `apps/web/src/results/CheckResult.vue` pinta el nivel, la lista breve, las
  recomendaciones y los consejos, igual que el resto de las herramientas (007).
- `HomeIsland.vue` sustituye la tarjeta de sugerencia por `CheckIsland` en modo incrustado.
  `pages/[lang]/check.astro` la usa como página propia.
- La fase 2 llama a `/v1/check` con `lib/api.ts`. Nunca envía la sesión (006, FR-052) ni el texto
  pegado, solo el enlace elegido (FR-052 de esta spec).
- Las recomendaciones usan `toolHref()`, con la entrada en el fragmento. Las herramientas de red ya
  rellenan la entrada sin ejecutarse (`InspectorIsland.vue`, `onMounted`), así que FR-042 no necesita
  ningún cambio en ellas.
- Toda URL del resultado (la comprobada, el destino final y la versión limpia) se muestra como texto
  plano, con copiar en un clic y **sin `InertLink`**, que deja activo un enlace `http(s)`. Es lo que
  ya hace `ReputationResult.vue` (010, FR-051) por la misma razón (FR-050).
- El catálogo de reglas ya lo cargan las páginas de Smart Cleaner y Explain URL. La página de inicio
  pasa a cargarlo también, y `pnpm size` comprueba que sigue por debajo de 150 KB (SC-009). Si no
  cupiera, el catálogo se carga de forma dinámica al primer pegado, como `SaveToHistory.vue` hace con
  la sesión.

**Razón**: el Principio III (un sistema de diseño) y la estructura que ya tienen las doce páginas
de herramientas.

## R10 — Cómo se prueba: núcleo primero y un conjunto de referencia en datos

**Decisión**:

- **Núcleo** (pruebas primero, regla 10): `extractLinks` con textos reales de SMS y WhatsApp
  anonimizados, la fase 1 con catálogos sintéticos, el cálculo del nivel con cadenas y observaciones
  de reputación sintéticas (sin red), y la regla de plataformas compartidas.
- **Conjunto de referencia de SC-003**: `apps/api/tests/fixtures/check/reference.json`, en las
  pruebas de la API porque comprueba la tabla real y el núcleo solo usa catálogos sintéticos, con
  al menos 60 casos (entrada, cadena observada, observaciones de reputación y nivel esperado). Se
  ejecuta en CI porque no usa red. Cada fila nueva de `levels.json` añade al menos un caso, como
  cada regla nueva del catálogo (regla 8).
- **API**: contrato de `/v1/check` con `follow` en los dos valores, cuotas por grupo, y `400
  check.follow-unavailable` en la entrega 1.
- **E2E** con axe: la página de inicio y `/check`. Una prueba vigila la red y exige cero peticiones
  con el enlace durante la fase 1 (SC-004). La fase 2 se prueba contra la API local con
  `REPUTATION_SNAPSHOT_DIR`.
- **Catálogos de idioma**: la prueba de palabras prohibidas de R6 (SC-005).
- **SC-001**: medición en la validación, en un móvil de gama media emulado (Lighthouse con CPU ×4),
  registrada en `validation/`.
- **SC-006 y SC-007**: grupo A de la sesión de usabilidad, en `validation/usability.md`.

**Razón**: así el nivel queda comprobado sin red y de forma reproducible. La red real solo hace falta
para SC-002, que se mide en la validación de la entrega 2.

## R11 — Enlaces de paso: el destino es el sitio real y sus señales cuentan

Añadida el 2026-12-11 (spec, Clarifications 2026-12-11; FR-011, FR-015, FR-072). Caso de origen: un
enlace de paso de Google hacia `correos-entrega.xyz` daba «Sitio real: google.com» y «Falta comprobar
a dónde lleva», porque las señales se calculaban solo sobre la URL de Google.

**Decisión**:

- Cuando `clean` (modo `safe`) desenvuelve un enlace de paso del catálogo, la fase 1 analiza también
  el destino que extrae, el más interno si hay varios anidados: las señales de Explain URL y el
  acortador, con **las mismas filas de la fase 1** de `levels.json`. La fila `wrapper` solo se aplica
  al enlace pegado.
- Cada `CheckCondition` lleva un campo nuevo, `where: 'link' | 'destination'`. Una misma fila puede
  aparecer dos veces, una por sitio, y el nivel no distingue: manda la más grave. Dentro de cada
  efecto, las del enlace van antes que las del destino.
- Con un enlace de paso, `realDomain` y `apparentDomain` son los del destino (el dominio en ASCII si
  el destino es un homógrafo o mezcla alfabetos, como en el enlace). La plataforma ya está en
  `wrapped.platform`. El punto `real-domain` usa el código nuevo `check.item.real-domain.wrapped`
  (`{ domain, platform }`) cuando no hay dominio aparente.
- La tabla de niveles no cambia y el catálogo sigue en 1.6.0. `checkTool` pasa a `version: '1.1.0'`
  (comportamiento y forma del resultado). En el contrato, `where` y el código nuevo son añadidos
  (MINOR): pasa de 1.11.0 a 1.12.0.

**Razón**: envolver un enlace malo en uno de Google bastaba para ocultar todas sus señales, y mostrar
la plataforma como sitio real contradecía el «Te lleva a…» del mismo resultado. El destino ya se
extraía sin red (FR-013), así que analizarlo no cambia la privacidad de la fase 1.

**Alternativas descartadas**: un parámetro `where` dentro de `reason.params`, invisible para los
clientes que solo leen códigos y campos; y códigos `check.reason.*-destination`, que duplicarían los
códigos públicos para decir lo mismo.

## R12 — Los acortadores conocidos pasan al catálogo de reglas

Añadida el 2026-12-12, por decisión de la persona, tras T048a: `lili.ly` no se reconocía como
acortador y la lista vivía en el código del núcleo. Revoca la alternativa descartada de R2.

**Decisión**:

- La lista sale de `SHORTENER_HOSTS` (`packages/core/src/tools/suggest.ts`) y pasa a
  `packages/rules/data/inspect/shorteners.json` (`source`, `reviewed`, `hosts`), con su `$defs` en
  `packages/rules/schema/criteria.schema.json` y su entrada en `CRITERIA_FILES` del compilador.
- El núcleo la recibe inyectada en `RuleCatalog.shorteners` (opcional, como las demás partes
  posteriores a la 001: sin ella, ningún host es acortador). `checkLocal` y `suggestTool` la leen
  del catálogo; `suggestTool(text, catalog)` gana el parámetro. El núcleo deja de exportar
  `SHORTENER_HOSTS`.
- Un host entra si su uso es redirigir a otra dirección (acortadores y enlaces cortos de
  plataformas). Añadir uno es MINOR; quitarlo, MAJOR, como las plataformas compartidas.
- El catálogo pasa de 1.6.0, ya en producción, a **1.7.0** (MINOR: un fichero nuevo; los hosts son
  los mismos que tenía el código). La 012 tenía reservada la 1.7.0 para su etapa B (012 research
  R10); tendrá que usar la siguiente versión libre.

**Razón**: el Principio X y la regla 8 de `CLAUDE.md`: lo que decide un resultado es dato
versionado. Así una respuesta de Smart Check declara en `catalogVersion` qué acortadores conocía.

**Alternativa descartada**: dejar la lista en el código y ampliarla. Cada acortador nuevo seguiría
exigiendo una versión del código sin cambiar `catalogVersion`.
