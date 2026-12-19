# Research: El formulario que se envía al cargar

Decisiones técnicas de la fase 0, cada una con su razón y sus alternativas. Parte del código de la
013 y la 016 en `packages/core/src/tools/inspect/logic.ts`.

## R1 — Dónde se decide y con qué datos

**Decisión**: en `inspect()`, con el HTML que el adaptador ya entrega en `HopResponse.html` para las
respuestas `2xx`. Una función nueva, `detectAutoSubmit(pageUrl, html)`, en un fichero propio
(`packages/core/src/tools/inspect/form.ts`), como `cloaked.ts` y `challenge.ts`.

**Razón**: el adaptador ya lee el cuerpo de las páginas para `meta refresh`, los scripts y las
páginas intermedias (001 research R13). Ninguna petición nueva (spec, «Lo que no cambia»), núcleo
puro (Principio I) y adaptador sin cambios (Principio VIII).

**Alternativas**: un navegador sin interfaz que ejecute la página (rechazado: 001 FR-033, coste y
riesgo de ejecutar código ajeno, compendio 5, «Mitigación»); ampliar `detectJsRedirect` (rechazado:
el formulario necesita leer etiquetas `<form>` y resolver su `action`, y mezclarlo complicaría una
función que la 013 dejó probada).

## R2 — Qué cuenta como envío al cargar

**Decisión**: una llamada sin argumentos a `submit()`, o a `requestSubmit()` con uno o ninguno, sobre
una expresión que nombra un formulario. Se busca en el JavaScript de la página: el contenido de sus
`<script>` ejecutables (la función `scriptText` que ya existe) **más** el valor del atributo `onload`
de `<body>`. Formas reconocidas del objeto:

| Forma | Formulario |
|---|---|
| `document.forms[N]` | el N-ésimo de la página (desde 0) |
| `document.forms["n"]`, `document.forms.n` | el de `id` o `name` igual a `n` |
| `document.getElementById("i")` | el de `id` igual a `i` |
| `document.querySelector("#i")`, `document.querySelector("form")` | el de `id` `i`, o el primero |
| `document.n` (acceso por nombre, heredado) | el de `name` igual a `n` |
| una variable asignada antes, en el mismo script, con una de las formas anteriores (`var f = document.forms[0]; f.submit()`) | el de esa forma |
| `this.form.submit()` o cualquier otra expresión | ninguno identificable: el envío se informa sin destino (FR-013) |

Se aplica la regla «al cargar» de la 013 (`onLoad` con `definitions = true`): no cuenta una llamada
dentro de un manejador de eventos ni dentro de una función que solo se define. **Excepción, solo para
el formulario**: los manejadores de `load` y `DOMContentLoaded` (`window.onload = function () {…}`,
`addEventListener("load", …)`, `addEventListener("DOMContentLoaded", …)`) sí cuentan, porque se
ejecutan al cargar sin que nadie haga nada, y son la forma más común de las páginas de SAML y de las
pasarelas de pago.

Una llamada a `submit` cuenta solo si la página tiene al menos un `<form>` fuera de `<noscript>` o el
script crea uno (`createElement("form")`; en ese caso, sin destino legible).

**Razón**: son las formas que usan las plantillas reales (SAML POST binding de los proveedores de
identidad más comunes, 3-D Secure y las pasarelas de pago, y el ejemplo del compendio). Sin argumentos,
porque `$("#f").submit(function () {…})` de jQuery **registra** un manejador y no envía nada.

**Alternativas**: contar cualquier `.submit(` (rechazado: el falso positivo de jQuery es frecuente);
aplicar también a `location` la excepción de `load` (rechazado: cambiaría el resultado de la 013 sin
que esta spec lo pida; se anota como posible precisión futura de 013 FR-030).

## R3 — Precedencia frente a las demás formas de redirigir

**Decisión** (corregida el 2026-12-18 por T003, `validation/browser-order.md`; la inicial ponía el
formulario detrás de `Refresh` y `meta refresh`, y Chrome 159 lo contradijo):

1. La regla de enlace encubierto del catálogo manda, como siempre (001 FR-037a).
2. En los scripts, se busca la **primera** en el orden del código entre una asignación a `location`
   (literal o calculada) y un envío de formulario, las dos al cargar.
3. Esa navegación por script **gana a la cabecera `Refresh` y a `meta refresh`**, salvo si va dentro
   de un temporizador cuyo retraso literal, en segundos, es mayor que el de la actualización que se
   seguiría; un temporizador sin retraso literal pierde frente a la actualización (no se sabe cuándo
   corre).
4. Si no gana, el orden de siempre: `Refresh` o `meta refresh` (013 FR-012) y, sin ellos, el enlace de
   página intermedia (001 FR-037).

*Ampliado el 2026-12-18 por decisión de la persona* (T022a): en la primera versión, el punto 3 valía
solo para el formulario, y la asignación a `location` seguía perdiendo frente a `meta refresh`, como
desde la 001. Las medidas k–p de `validation/browser-order.md` dicen que Chrome trata igual las tres
formas, y la persona decidió corregirlo aquí: enmienda 013 FR-012 y la 001.

**Razón**: es lo que hace el navegador (WHATWG HTML: la actualización declarativa espera a que el
documento termine de cargar; el script navega durante el análisis o en `load`, antes). Cambia el
resultado de las páginas que combinan un `meta refresh` o una cabecera `Refresh` con una redirección
por script que corre antes: ahora se sigue el script, como el navegador, y con una asignación
calculada la cadena termina como `computed-redirect`.

**Alternativas**: dejar el formulario detrás de la actualización (rechazado: contradice al navegador,
y una página que envía un formulario y además lleva un `meta refresh` a un sitio inocuo engañaría al
analizador, que es justo la técnica 5.1 del compendio); comparar en el orden del código también con
`meta refresh` (rechazado: el navegador no los ordena así, sino por la carga).

## R4 — Cómo se leen el formulario y su destino

**Decisión**: solo se leen las **etiquetas de apertura** `<form …>` de la página, fuera de
`<noscript>` (que un navegador con scripts nunca crea), en orden de aparición. De cada una, solo
`id`, `name`, `action`, `method` y `target`, con las entidades HTML decodificadas como en las páginas
intermedias (`decodeEntities`). La dirección se resuelve con `new URL(action, base)`, donde `base` es
el `href` del primer `<base>` de la página resuelto contra su URL, o la URL de la página si no hay.

| Atributo | Regla |
|---|---|
| `action` ausente o vacío | la URL de la página (la misma que pidió el salto, con su fragmento quitado) |
| `method` | `post` → `POST`; `dialog` → no es un envío que navegue, no cuenta; cualquier otro o ausente → `GET` |
| `target` | ausente, `_self`, `_top` o `_parent` → cuenta; cualquier otro (`_blank` o el nombre de un marco) → no cuenta, la página no se va |
| esquema que no es `http` ni `https` | el salto se informa con el código `inspect.blocked.scheme` y sin destino |

**Razón**: es lo que el navegador hace al enviar (WHATWG HTML, «form submission algorithm»: la acción
vacía es la URL del documento; el método por defecto es `GET`; `dialog` cierra un diálogo; un
`target` con otro contexto de navegación deja la página donde está). `_blank` desde un script al
cargar suele bloquearlo el navegador como ventana emergente, y en cualquier caso la página original
no se va.

**Alternativas**: un analizador HTML completo (rechazado: Principio VII; lo que se lee son cinco
atributos de una etiqueta, como `meta refresh`, y una dependencia nueva exige justificarla en el plan
sin necesidad).

## R5 — Forma en el contrato

**Decisión**:

- Motivo de fin nuevo **`form-submit`** en `StopReason`, con `final: null`, como `challenge`,
  `computed-redirect` y `cookie-loop`.
- Tipo de salto nuevo **`form-submit`** en `HopType`, porque el salto no es una redirección
  JavaScript: lo que la persona ve es el envío de un formulario, y Redirect Inspector lo nombra así
  (013 FR-011 hizo lo mismo con `refresh-header`).
- Campo opcional nuevo **`Hop.method`** (`GET` | `POST`), presente solo en los saltos `form-submit`.
- `Hop.location` lleva la dirección del formulario, o `null` si no se puede saber (FR-013).
- Código **`inspect.form-submit`**, con el parámetro `method` cuando hay formulario identificado, en el
  `error` del último salto, como `inspect.computed-redirect`.
- En Smart Check, los campos opcionales **`destination.formAction`** y **`destination.formDomain`**
  (el dominio registrable, como `lastDomain`), presentes solo cuando la cadena termina en
  `form-submit`. Son los que pinta la web para FR-021.

**Razón**: todo aditivo (Principio IV, 013 FR-004). `final: null` dice «el destino no se ha visto». El
dominio del formulario va en un campo de datos, no en el texto del motivo, porque los textos de motivo
no llevan parámetros de dominio y la web ya muestra los dominios como texto plano (011 FR-050).

**Alternativas**: reutilizar `javascript` y `computed-redirect` (rechazado: la persona no sabría que es
un formulario, que es lo que lo hace peligroso: puede llevarse datos); poner el dominio en
`params` del motivo (rechazado: rompe la convención de los motivos de nivel).

## R6 — Privacidad de los campos

**Decisión**: el detector **no lee** las etiquetas `<input>`, `<select>`, `<textarea>` ni `<button>`:
el patrón solo reconoce `<form …>` y `<base …>`. Nada del formulario se registra: el registro ya solo
admite `stopReason` y los campos de su lista (`apps/api/src/privacy/logger.ts`), y `form-submit` es un
valor más. Con `GET`, la dirección mostrada es la del `action` tal como está en la página, sin añadirle
los campos. Una prueba de integración, `apps/api/tests/integration/form-privacy.test.ts`, sirve una
página con campos ocultos de valores reconocibles y comprueba que no aparecen en la respuesta de
`/v1/inspect` y `/v1/check`, en el resultado guardado en el historial, en el informe ni en el registro
capturado (FR-015, SC-005).

**Razón**: lo que no se lee no se puede filtrar. Es la misma garantía que la 016 dio a las cookies
(016 research R5).

**Alternativas**: leer los campos y descartarlos (rechazado: abre la puerta a un error futuro sin
ganar nada).

## R7 — URL Reputation y la dirección del formulario

**Decisión**: `reputationOfChain` busca, además de los saltos alcanzados, el `location` del último
salto cuando la cadena termina en `form-submit` y ese `location` es una URL `http` o `https`. Entra en
`ReputationCheck.hops` como un salto más, al final, y la cadena sigue declarada `incomplete` con
`stopReason: "form-submit"`.

**Razón**: FR-022, confirmado por la persona el 2026-12-18. La búsqueda es local, en memoria y sin
red (010), así que buscar una dirección no visitada no envía nada a nadie. Si está listada, Smart
Check da rojo por encima de «incompleto», que es lo que debe ver la persona.

**Alternativas**: no buscarla (rechazada por la persona); buscar solo el dominio (rechazado: las
listas distinguen coincidencia de URL y de dominio, y la búsqueda normal ya hace las dos).

## R8 — Versiones

**Decisión**: catálogo **1.14.0** (la fila `chain-form-submit` de `levels.json` y el valor
`form-submit` de `when.chain` en el esquema) y contrato `/v1` **1.22.0** (`StopReason`, `HopType`,
`Hop.method`, `destination.formAction` y `formDomain`, y el código).

**Razón**: las dos son MINOR (regla 8 del proyecto, Principio IV). Esos números se reservaron para la
etapa C de la 016, que se retiró sin publicarse ni dejar código en el árbol: no hay ninguna respuesta
publicada con ellos, así que reutilizarlos no confunde a nadie. Lo anota la cabecera de este
documento y el `info.description` del contrato.

**Alternativas**: saltar a 1.15.0 y 1.23.0 (rechazado: dejaría un hueco sin significado).

## R9 — Cómo se mide SC-003 con sitios reales

**Decisión**: con la API local con salida a internet, como 016 T039:

- **Formularios que la persona envía**: al menos 30 páginas reales de inicio de sesión, búsqueda,
  suscripción y pago con botón, elegidas entre sitios muy visitados. Objetivo: ninguna pasa a
  `form-submit`.
- **Formularios autoenviados legítimos**: al menos 10. Las páginas de SAML aparecen en medio de un
  flujo con sesión y no se pueden pedir sueltas, así que se usan sus plantillas publicadas (las de los
  proveedores de identidad de código abierto) servidas por el servidor de pruebas local, y las
  páginas de pago de prueba que publiquen las pasarelas. Se registra cuántas pasan a «incompleto»,
  que es lo esperado.

Cada URL con su resultado en `validation/real-forms.md`, sin guardar nada del formulario.

**Razón**: SC-003 pide los dos conjuntos. La primera mitad es la que puede revelar falsos positivos
del detector; la segunda solo confirma el coste aceptado en las Clarifications.
