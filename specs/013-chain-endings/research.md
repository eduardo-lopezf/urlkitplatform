# Research: El final de una cadena de redirecciones

Fase 0 del plan de la 013. Cada decisión con su razón y sus alternativas. Lo comprobado contra el
código está a fecha de 2026-12-12 (catálogo de reglas 1.7.0, contrato 1.13.0); lo comprobado contra
documentación de terceros cita su fuente.

## R1 — Qué dice el estándar de la cabecera `Refresh`

**Decision**: la cabecera `Refresh` se trata como el estándar HTML la trata: con los mismos pasos que
`<meta http-equiv="refresh">` (*shared declarative refresh steps*), y se procesa **al crear el
documento**, antes de analizar su HTML. Por tanto:

- La sintaxis es la de `meta refresh` (`N`, `N; url=…`, `N;URL='…'`, `N, url=…`) y el parser que ya
  existe (`parseMetaRefresh`, `packages/core/src/tools/inspect/logic.ts`) se reutiliza separando la
  lectura del atributo `content` del análisis de su valor.
- **Frente a `meta refresh` va la de retraso menor, y con el mismo retraso, el `meta`**
  (*corregido el 2026-12-12 por T039*, `validation/refresh.md`). La lectura del estándar daba
  precedencia a la cabecera: el documento quedaría marcado como «se va a actualizar» al procesarla y
  el `meta` posterior no haría nada. Chrome 158 y Safari 26.3.1 no lo hacen así: programan las dos
  actualizaciones y va la que vence antes; con el mismo retraso, el `meta`, que se programa después.
  Manda lo que hace el navegador de la persona, como dice esta misma decisión.
- Se aplica a **toda respuesta que crea un documento**: no solo las `2xx`, también una página de
  error `4xx`/`5xx`. No se aplica a una `3xx` con `Location` (la redirección HTTP va antes), ni a
  `204` y `205`, que no tienen contenido que mostrar.
- No exige leer el cuerpo ni que sea HTML (FR-013).

**Rationale**: el estándar HTML define la cabecera en su sección del ciclo de vida del documento y
la manda a los mismos pasos que el `meta`; MDN la describe como exactamente equivalente al `meta` y
aplicada después de las redirecciones HTTP. Seguir al estándar es el Principio II, y es lo que hace
el navegador de la persona.

**Verificación pendiente, en la implementación**: el quickstart incluye un caso con cabecera y `meta`
contradictorios y otro con `Refresh` en un `404`, para confirmarlo en Chrome, Firefox y Safari
actuales antes de cerrar la tarea. Si alguno difiere, manda el comportamiento mayoritario y se anota
en `validation/`.

**Alternatives considered**:

- *Solo en `2xx`*, como el `meta` hoy: más conservador, pero se deja fuera una página `404` con
  `Refresh` hacia una trampa, que el navegador sí seguiría. Descartado.
- *El `meta` primero*: contradice el orden en que el navegador procesa una y otra.
- *Varias cabeceras `Refresh`*: el estándar no lo define (issue abierto de WHATWG). Se toma la
  primera, que es lo que entregan los clientes HTTP como valor de la cabecera, y se documenta.

**Fuentes**: [HTML Standard, Document lifecycle](https://html.spec.whatwg.org/dev/document-lifecycle.html);
[MDN, Refresh header](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Refresh).

## R2 — Cómo se reconoce una página de verificación

**Decision**: solo por **cabeceras de respuesta que documenta el proveedor** para marcar sus
respuestas de verificación. Ni estructura de página ni widgets en la primera versión.

| Proveedor | Cabecera | Valores | Documentación |
|---|---|---|---|
| Cloudflare | `cf-mitigated` | `challenge` (único valor válido) | Cloudflare, *Detect a Challenge Page response* |
| AWS WAF | `x-amzn-waf-action` | `challenge`, `captcha` | AWS WAF Developer Guide, *CAPTCHA and Challenge actions* |

Cloudflare documenta que toda respuesta de verificación, sea del tipo que sea, lleva
`cf-mitigated: challenge` y es `text/html`. AWS documenta `x-amzn-waf-action` con `captcha` (y estado
`405`) o `challenge`. Las dos son marcas que el proveedor pone para que **los clientes** detecten la
verificación: exactamente el uso que se les da aquí.

**Rationale**: FR-021 exige no tener falsos positivos sobre páginas legítimas con un widget. Una
cabecera documentada por el proveedor no se pone en una página que es el destino, y no depende del
HTML, que los proveedores cambian sin avisar. La estructura de página (`/cdn-cgi/challenge-platform/`,
un título concreto) es más frágil y no está documentada como contrato.

**Alternatives considered**:

- *Detectar el widget* (Turnstile, reCAPTCHA, hCaptcha) en el HTML: falsos positivos seguros en los
  formularios de acceso legítimos (SC-003). Descartado por la spec.
- *Detectar la estructura de la página de verificación*: útil para proveedores que no envían
  cabecera, pero frágil. Queda permitido por FR-021 y fuera de esta primera versión; cada proveedor
  que lo necesite entra con su propia comprobación (FR-022).
- *Usar el código de estado* (`403`, `503`): lo usan muchas páginas de error normales. Descartado.

**Fuentes**: [Cloudflare, Detect a Challenge Page response](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/detect-response);
[AWS WAF, CAPTCHA and Challenge actions](https://docs.aws.amazon.com/waf/latest/developerguide/waf-captcha-and-challenge-actions.html).

## R3 — Qué proveedores entran en la primera versión

**Decision**: **Cloudflare** seguro (FR-023). **AWS WAF** entra si en la implementación se captura una
respuesta real con la cabecera; si no, queda fuera con su motivo en `validation/challenges.md`, y
entra después como cambio MINOR. Akamai, DataDome y HUMAN no se han evaluado: entran después, cada uno con
la misma exigencia de FR-022, si documentan una marca.

**Rationale**: FR-022 pide comprobar cada marca contra una respuesta real, no solo contra la
documentación. Cloudflare protege la mayoría de los sitios que el proyecto ha analizado, y el propio
`urlpocketknife.com` está detrás de Cloudflare, así que la captura de prueba es trivial.

**Alternatives considered**: meter todos los proveedores conocidos por su HTML. Descartado por R2.

## R4 — Dónde se decide, y qué tiene que entregar el adaptador

**Decision**: el adaptador de red (`apps/api/src/inspect/fetch-hop.ts`) añade a `HopResponse` las
**cabeceras de la respuesta**, como pares `[nombre, valor]` tal como llegaron (las mismas
`rawHeaders` que ya entrega a la sonda de la v2). La lógica pura decide con ellas si hay `Refresh` y
si hay una marca de verificación del catálogo. El adaptador no sabe nada de ninguna de las dos.

**Rationale**: FR-001 y la regla 3 del proyecto: el adaptador observa, el núcleo decide. Pasar las
cabeceras enteras, y no solo `refresh` y las marcas, hace que añadir un proveedor sea un cambio solo
de datos, sin tocar `apps/api`. Las cabeceras ya se leen; no se registran (Principio V).

**Alternatives considered**: que el adaptador entregue `refresh` y `challenge: boolean`. Pondría una
decisión de producto en la API (qué es una verificación) y obligaría a tocarla con cada proveedor.

## R5 — Orden de decisión dentro de un salto

**Decision**, de más a menos prioritario, para cada respuesta:

1. `3xx` con `Location` → salto permanente o temporal (como hoy).
2. **Marca de verificación del catálogo** → fin `challenge` (R2).
3. Regla de enlace encubierto del catálogo con su salida (001 FR-037a, como hoy).
4. **Cabecera `Refresh` con dirección**, si el estado crea documento (R1) → salto `refresh-header`.
5. `meta refresh`, solo `2xx` HTML (como hoy).
6. Redirección JavaScript literal (como hoy).
7. **Redirección JavaScript calculada** → fin `computed-redirect` (US3, R7).
8. Página intermedia con enlace de salida (001 FR-037, como hoy).
9. Si nada aplica → fin `final`.

**Rationale**: la verificación va antes que todo lo que lee la página, porque la propia página de
verificación lleva scripts que asignan a `location` y a veces un `meta refresh` sin dirección: si se
mirasen primero, la cadena terminaría con el motivo equivocado. La regla de enlace encubierto
mantiene su precedencia sobre lo que lee la página (FR-012). Entre la cabecera y el `meta` va el de
retraso menor, y con el mismo retraso el `meta` (R1, corregido el 2026-12-12). El script calculado está donde ya estaba la detección de script, y hoy ya impide buscar la página
intermedia: no cambia.

**Alternatives considered**: la regla de enlace encubierto antes de la verificación. Una regla del
catálogo describe páginas de un sitio que se conocen; si esa página llega con marca de verificación,
lo que se recibió no es la página que la regla describe. Por eso la verificación va primero.

## R6 — Cómo se expresa en el contrato

**Decision**: valores nuevos en enumerados que ya existen, en una MINOR del contrato `/v1`:

- `Hop.type` gana `refresh-header`.
- `StopReason` gana `challenge` y `computed-redirect`.
- Códigos de mensaje nuevos: `inspect.challenge` (con `provider`), `inspect.computed-redirect`,
  `check.reason.chain-challenge`, `check.reason.chain-computed-redirect`.
- En los dos fines nuevos, `final` es `null`: lo alcanzado no es el destino (FR-020). La última
  dirección sigue en el último salto, y en Smart Check en `destination.last` (contrato 1.13.0).
- El último salto lleva en `error` el código del motivo, como ya hacen `blocked` y `timeout`, y en el
  caso de la verificación, `rule` con el identificador de la marca del catálogo.

**Rationale**: es como el proyecto ya amplía enumerados de forma compatible: la 1.11.0 añadió `check`
a `ToolId` y la 1.10.0 el tipo de salto intersticial con regla. Además, el código actual ya trata
cualquier fin desconocido como «no llegó» (`chainConditions` cae en `network`), así que un cliente
del propio monorepo que no se actualizara daría «incompleto» por un motivo genérico, no «sin
señales». FR-004 queda cumplido con el precedente.

**Alternatives considered**:

- *Reutilizar `error` o `meta-refresh`*: esconde de dónde sale el salto (Clarifications de la spec) o
  el motivo de fin, y obligaría a los clientes a mirar códigos de mensaje para saber si se llegó.
- *Un campo nuevo `incompleteReason`* junto a `stopReason`: dos campos que dicen lo mismo.
- *Versión mayor*: desproporcionado para un cambio que el precedente del proyecto trata como MINOR.

**Versión**: la siguiente MINOR libre del contrato al implementar (hoy sería la 1.14.0). El texto de
`info.description` lo dice, como en las anteriores.

## R7 — La redirección por script calculada (US3)

**Decision**: cuando `detectJsRedirect` devuelve `{ url: null, literal: false }` (asignación a
`location` al cargar, fuera de manejadores, con un valor que no es una cadena literal), el salto se
queda de tipo `javascript` sin `location`, y la cadena termina con `computed-redirect` en lugar de
`final`. Lo literal y lo que está en un manejador de eventos no cambian.

**Rationale**: FR-030. La detección ya existe y ya distingue literal de calculado (001 FR-033): solo
cambia qué se concluye de ella. Hoy esa misma información produce «Llegó al destino.».

**Coste aceptado** (Clarifications): los sitios que redirigen por script calculado, por ejemplo según
el idioma, pasan de «sin señales» a «incompleto» en Smart Check.

**Precisión del 2026-12-12** (T032): `www.hostinger.com`, una página de alta con Turnstile, daba
`computed-redirect` por `const r=()=>{window.location.href=…}`, una función que solo se llama si falla
la carga de un fragmento. Antes, «fuera de manejadores» solo excluía los manejadores de eventos. Ahora,
para la asignación calculada, excluye también el cuerpo de una función definida sin llamarla: una
declaración `function f() {…}`, una función o una flecha asignada con `=` o como propiedad con `:`, y
un método abreviado `m() {…}`. Siguen contando el nivel superior, la función que se invoca a sí misma
y la que se pasa como argumento (`setTimeout`, `then`), porque eso sí corre al cargar.

- **Coste**: una redirección calculada dentro de una función que el script llama después
  (`function go() {…} go();`) o en una función que se pasa como propiedad de un objeto y que otro
  código llama al responder (`$.ajax({ success: function () {…} })`) vuelve a dar `final`, como antes
  de la 013. Saberlo exigiría seguir las llamadas, que es ejecutar a medias.
- **Lo literal no cambia** (FR-030): una asignación literal dentro de una función se sigue como desde
  la 001.
- **Lo que no arregla**: las redirecciones condicionales que sí corren al cargar (por idioma, por
  nombre de host, por prueba A/B) siguen dando `computed-redirect`, el coste aceptado arriba. En la
  medida del 2026-12-12 fueron 6 de 117 páginas legítimas (`validation/challenges.md`).

## R8 — Qué cambia en cada consumidor de la cadena

Comprobado en el código; todos usan la misma lógica de `inspect()` (FR-002):

| Consumidor | Qué hace hoy con un fin que no es `final` | Cambio |
|---|---|---|
| **Redirect Inspector** (web) | Muestra el texto `ui.inspect.stop.<motivo>` | Dos textos nuevos y la etiqueta del tipo `refresh-header`; el salto con `rule` de verificación nombra al proveedor |
| **Smart Check** (`check/full.ts`) | `chainConditions` cae en `network` para cualquier motivo desconocido | Dos condiciones de cadena nuevas, `challenge` y `computed-redirect`, con su fila en `levels.json` (efecto `incomplete`, apartado `destination`) |
| **Smart Check** (web, `CheckResult.vue`) | Título «El destino no responde» solo para `chain-unresolvable`, `-network`, `-timeout` | Dos títulos nuevos para que no diga «no responde» de un destino que respondió; la última dirección y su dominio se muestran como en FR-027a |
| **URL Reputation** | `reputationOfChain` da `incomplete` con el error del último salto | Nada: ya funciona |
| **HTTP Headers**, **Metadata** | Sin respuesta final, devuelven vacío con el `error` del último salto | Nada en el núcleo: el `error` ya es `inspect.challenge` o `inspect.computed-redirect`. Se comprueba que la web lo pinta |
| **Security Analysis** | La parte `redirects` es `complete` salvo `blocked`, `timeout` y `error` | `challenge` y `computed-redirect` pasan a `incomplete` con su motivo; TLS y DNS miran el host del último salto, como hacen hoy cuando falla el certificado |
| **TLS** (herramienta) | No sigue la cadena | Nada. La spec se corrigió para no citarla (FR-002, FR-027) |
| **Lotes, historial, informes** | Guardan y escriben `stopReason` | Un valor nuevo en la columna `stop` del CSV, no una columna nueva: no cambia `URLkit-Report-Format` |

## R9 — Versión del catálogo de reglas

**Decision**: el fichero de marcas de verificación es la siguiente MINOR libre del catálogo. La 012,
sin implementar, reservó la 1.8.0 para su etapa B; la que entre primero toma la 1.8.0 y la otra la
1.9.0. R1 y R7 no tocan el catálogo.

**Rationale**: Principio X; añadir un fichero de datos es MINOR.
