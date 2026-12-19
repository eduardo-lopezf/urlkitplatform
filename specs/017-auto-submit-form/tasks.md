---

description: "Task list for the auto-submitted form (017)"
---

# Tasks: El formulario que se envía al cargar

**Input**: Design documents from `/specs/017-auto-submit-form/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUIDOS. El Principio VI exige pruebas primero en el núcleo: escribe cada prueba,
comprueba que falla y solo entonces implementa. Las pruebas de Redirect Inspector y de Smart Check que
ya existen pasan sin modificarse (SC-006).

**Organization**: una fase por historia. US1 (P1) es la detección y su resultado; US2 (P2) es la
garantía de privacidad de los campos. Salen en una sola entrega (spec, Assumptions): US2 no se publica
sin US1 ni al revés.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (ficheros distintos, sin dependencias pendientes)
- **[Story]**: historia de usuario a la que pertenece (US1, US2)
- Cada descripción incluye la ruta exacta del fichero

## Path Conventions

Es el monorepo de las features 001–016 (ver [plan.md](./plan.md), «Source Code»). Las rutas son
relativas a la raíz del repositorio. Los identificadores de tarea son de esta feature; cuando se cita
otra se escribe «013/T*nnn*».

Los identificadores son definitivos. Si más adelante hace falta una tarea nueva, lleva sufijo de letra
(`T012a`) y no se renumera nada (`CLAUDE.md`).

**Red**: las pruebas automáticas no salen a internet. El núcleo usa el `fetchHop` falso (`server()`) de
`packages/core/tests/unit/inspect.test.ts`; el adaptador, el servidor local de
`apps/api/tests/integration/inspect.test.ts`. Solo T003 y T040 tocan navegadores o sitios reales, y
ninguna anotación de `validation/` lleva datos personales ni valores de campos (regla 5 del proyecto,
FR-015).

**Versiones** (research R8): contrato `/v1` 1.21.0 → **1.22.0**; catálogo de reglas 1.13.0 →
**1.14.0**. Si otra feature toma una antes, la siguiente MINOR libre.

**Privacidad (FR-015)**: del formulario solo se leen la etiqueta `<form>` (sus atributos `id`, `name`,
`action`, `method` y `target`) y la de `<base>`. Los campos (`<input>`, `<select>`, `<textarea>`,
`<button>`) no se leen, ni sus nombres ni sus valores. Nunca se envía el formulario ni se pide su
dirección.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: dónde se registra lo que se comprueba a mano.

- [X] T001 Crear `specs/017-auto-submit-form/validation/` con `browser-order.md` (la comprobación de
  research R3: página, navegador, versión y a dónde llega), `real-forms.md` (los dos conjuntos de
  SC-003, con columnas fecha, URL, tipo de formulario, resultado de `/v1/inspect` y nivel de Smart
  Check) y `quality-gates.md`, cada uno con sus apartados vacíos y la nota de que no se anota ningún
  valor de campo ni ningún dato personal

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: punto de partida en verde y la única duda de diseño que puede cambiar la lógica (el orden
frente a `meta refresh`) resuelta antes de implementar.

- [X] T002 Ejecutar `pnpm lint && pnpm typecheck && pnpm boundaries && pnpm test` antes de empezar y
  anotar en `specs/017-auto-submit-form/validation/quality-gates.md` que todo está en verde, o qué
  falla ya y no es de esta feature
- [X] T003 Orden en navegadores (research R3): servir en local (por ejemplo con
  `apps/web/scripts/serve-dist.mjs` o un servidor estático cualquiera) cuatro páginas y abrirlas en
  Chrome y Safari: (a) `meta refresh` con retraso 0 hacia `/meta` y un formulario autoenviado hacia
  `/form`; (b) asignación literal a `location` hacia `/js` antes de un formulario autoenviado hacia
  `/form`; (c) lo mismo con el formulario antes; (d) `window.onload` que envía el formulario y
  `meta refresh` con retraso 0. Anotar en
  `specs/017-auto-submit-form/validation/browser-order.md` a dónde llega cada navegador, con su versión.
  Si el resultado contradice la precedencia de research R3, actualizar R3 y FR-012 de la spec con lo
  medido antes de T021 (Firefox, si no está instalado, se anota como no probado, como en 013/T039)
  Hecho el 2026-12-18 en Chrome 159 (once páginas): el envío al cargar gana a `Refresh` y a `meta
  refresh` salvo con un temporizador más largo, y frente a `location` gana el primero en el script.
  R3, FR-012 y T011 corregidos. Safari no probado: Playwright no tiene WebKit y `safaridriver` exige
  un ajuste de la persona. Firefox no está instalado.

**Checkpoint**: punto de partida registrado y precedencia confirmada.

---

## Phase 3: User Story 1 - Un formulario que se envía solo no es el destino (Priority: P1) 🎯 MVP

**Goal**: una página que envía un formulario al cargar termina la cadena con `stopReason:
"form-submit"`, `final: null`, un último salto `type: "form-submit"` con su `method` y su `location`
(la dirección del formulario), sin enviarlo; Smart Check da «incompleto» con el dominio del
formulario, y URL Reputation busca esa dirección.

**Independent Test**: un `fetchHop` falso que responde `200` con `<form id="f" method="post"
action="https://example.net/recoger">` y `<script>document.getElementById("f").submit()</script>` da en
`/v1/inspect` `stopReason: "form-submit"`, `method: "POST"` y `location: "https://example.net/recoger"`,
sin ninguna petición a `example.net`; y en `/v1/check`, nivel `incomplete`, motivo `chain-form-submit` y
`destination.formDomain: "example.net"`.

### Tests for User Story 1 ⚠️

> Escríbelas primero y comprueba que fallan antes de implementar.

- [X] T010 [P] [US1] Pruebas de `detectAutoSubmit` en `packages/core/tests/unit/inspect-form.test.ts`
  (nuevo), SC-001. **Cuentan** (al menos 12), cada una con el `method` y la `action` esperados:
  - `document.getElementById("f").submit()`;
  - `document.forms[0].submit()` con dos formularios (el primero);
  - `document.forms[1].submit()` (el segundo), `document.forms["n"].submit()` y `document.forms.n.submit()`;
  - `document.querySelector("#f").submit()` y `document.querySelector("form").submit()`;
  - `document.n.submit()` (acceso por nombre);
  - `var f = document.forms[0]; f.submit();`;
  - `document.forms[0].requestSubmit()`;
  - `<body onload="document.forms[0].submit()">`;
  - `window.onload = function () { document.forms[0].submit(); }`;
  - `document.addEventListener("DOMContentLoaded", () => document.forms[0].submit())`;
  - `setTimeout(() => document.forms[0].submit(), 3000)`;
  - `action` relativo (`/recoger`) con `<base href="https://example.net/a/">` → `https://example.net/recoger`;
  - `action` ausente y `action=""` → la URL de la página, sin fragmento;
  - `method` en mayúsculas (`POST`), ausente (→ `GET`) y con entidades en `action` (`&amp;`).
  **No cuentan** (al menos 8), cada una → `null`:
  - `submit()` dentro de `onclick` y dentro de `addEventListener("click", …)`;
  - `submit()` dentro de `function enviar() {…}` que no se llama;
  - `target="marco"` con un `<iframe name="marco">`, y `target="_blank"`;
  - `method="dialog"`;
  - `$("#f").submit(function () {…})` (registra un manejador);
  - un formulario sin ningún script;
  - un formulario solo dentro de `<noscript>`, aunque un script llame a `document.forms[0].submit()`
    y no haya otro;
  - un `.submit()` en una página sin ningún `<form>` ni `createElement("form")`.
  **Sin destino** (`{ kind: "unknown" }`): `this.form.submit()`, `forms[i].submit()` con `i` calculado,
  y un formulario creado con `createElement("form")` y enviado.
  **Esquema**: `action="javascript:alert(1)"` → `{ kind: "form", action: null }`.
  **Privacidad**: con un `<input type="hidden" name="SAMLResponse" value="VALOR-DE-PRUEBA">`, el
  resultado serializado no contiene `SAMLResponse` ni `VALOR-DE-PRUEBA`
- [X] T011 [P] [US1] Pruebas del núcleo en `packages/core/tests/unit/inspect.test.ts` con el `fetchHop`
  falso:
  - escenario 1 de la US1 → `stopReason: "form-submit"`, `final: null`, `hops.length` 1, el salto con
    `type: "form-submit"`, `method: "POST"`, `location: "https://example.net/recoger"`, `flags:
    ["domain-change"]` y `error: { code: "inspect.form-submit", params: { method: "POST" } }`; el
    `fetchHop` falso **no** recibe ninguna petición a `example.net`;
  - un `301` antes de la página → dos saltos, el segundo `form-submit`;
  - envío sin formulario identificable → `location: null`, sin `method`, `error: { code:
    "inspect.form-submit" }`;
  - `action` con esquema `javascript:` → `location: null` y `error: { code: "inspect.blocked.scheme" }`,
    `stopReason: "form-submit"`;
  - precedencia (research R3, corregida por T003): `meta refresh` 0 + formulario → `form-submit`;
    cabecera `Refresh: 0` + formulario → `form-submit`; `meta refresh` 0 + envío en
    `setTimeout(…, 3000)` → se sigue el `meta refresh`; `meta refresh` 5 + envío en
    `setTimeout(…, 3000)` → `form-submit`; asignación literal a `location` antes del envío → se sigue la
    literal; envío antes de la asignación literal → `form-submit`; asignación calculada antes del envío
    → `computed-redirect`; envío antes de la calculada → `form-submit`; formulario + enlace de página
    intermedia → `form-submit`; regla de enlace encubierto + formulario → manda la regla; una página
    sin formulario con `meta refresh` y asignación literal → `meta refresh`, como hoy;
  - una respuesta `4xx` o `5xx` con formulario autoenviado → no se lee la página, como hoy
    (`stopReason: "final"`);
  - `domains` cuenta solo los saltos alcanzados (la dirección del formulario no)
- [X] T012 [P] [US1] Prueba nueva del núcleo en `packages/core/tests/unit/reputation-chain.test.ts`:
  `reputationOfChain` con una cadena `form-submit` cuyo último salto tiene `location` busca esa
  dirección y la pone al final de `hops`; si está listada, `hops` la marca `listed`; con `location:
  null` o una cadena que no es `form-submit`, no busca nada más que hoy; la cadena sigue `incomplete`
  con `stopReason: "form-submit"` (FR-022)
  Hecho en `packages/core/tests/unit/reputation/tool.test.ts`, que ya tenía los dobles de las listas, en lugar de un fichero nuevo.
- [X] T013 [P] [US1] Pruebas en `packages/core/tests/unit/check/full.test.ts`: `stopReason:
  "form-submit"` da la condición `chain-form-submit`, efecto `incomplete`, apartado `destination`, nunca
  «sin señales»; `destination.formAction` es el `location` del último salto y `destination.formDomain`
  su dominio registrable (y los dos `null` sin formulario identificable); fuera de `form-submit`, los
  dos campos no aparecen; con la dirección del formulario listada en reputación, manda el rojo
  (escenario 5)
- [X] T014 [P] [US1] Prueba en `packages/core/tests/unit/security-review.test.ts`: con `stopReason:
  "form-submit"`, la parte `redirects` es `incomplete` con `inspect.form-submit` y las cabeceras no se
  analizan como las del destino (FR-023)
- [X] T015 [P] [US1] Prueba de integración en `apps/api/tests/integration/inspect.test.ts`: una ruta
  nueva del servidor local, `/form-post`, sirve la página del escenario 1 con `action` hacia otra ruta
  del mismo servidor (`/recoger`) que cuenta las peticiones; `inspect()` con el cliente HTTP real y el
  catálogo real da `form-submit` y la ruta `/recoger` recibe **cero** peticiones
- [X] T016 [P] [US1] Añadir al conjunto de referencia de Smart Check
  `apps/api/tests/fixtures/check/reference.json` un caso de fase 2 con formulario autoenviado, nivel
  esperado `incomplete` y motivo `chain-form-submit`; comprobar que
  `apps/api/tests/unit/check-reference.test.ts` lo ejecuta y que el resto mantiene su nivel (SC-004)
- [X] T017 [P] [US1] Pruebas de contrato: en `apps/api/tests/contract/inspect.test.ts`, una cadena
  `form-submit` con `Hop.type: "form-submit"`, `Hop.method: "POST"` y `stopReason: "form-submit"` valida
  contra `openapi.json`, y `method` fuera de `GET`/`POST` no; en `apps/api/tests/contract/check.test.ts`,
  `destination.formAction` y `formDomain` (cadena o `null`) validan, y su ausencia también
- [X] T018 [P] [US1] Pruebas del catálogo en `packages/rules/tests/`: `levels.json` con la fila
  `chain-form-submit` valida contra `packages/rules/schema/criteria.schema.json`, y la versión 1.14.0 y
  el *lock* cuadran (`packages/rules/tests/version.test.ts`)
- [X] T019 [P] [US1] e2e en `apps/web/tests/e2e/inspect.spec.ts` y `apps/web/tests/e2e/check.spec.ts` con
  resultados simulados (`apps/web/tests/e2e/tool-results.ts`): Redirect Inspector muestra el salto con
  `ui.inspect.type.form-submit`, el método y la dirección, y `ui.inspect.stop.form-submit`; Smart Check,
  el título `ui.check.title.form-submit` y `ui.check.formDomain` con `example.net` como texto plano (011
  FR-050); sin `formDomain`, sin esa línea; en `/es/`, `/en/` y `/de/`; axe sin infracciones nuevas

### Implementation for User Story 1

- [X] T020 [P] [US1] Añadir los códigos `inspect.form-submit` (parámetro opcional `method`) y
  `check.reason.chain-form-submit` (sin parámetros) a `packages/core/src/codes.ts`, junto a los de su
  grupo
- [X] T021 [US1] Crear `packages/core/src/tools/inspect/form.ts` con
  `detectAutoSubmit(pageUrl: string, html: string | null): AutoSubmit | null` y el tipo `AutoSubmit`
  de [data-model.md](./data-model.md) («`{ kind: 'form'; method: 'GET' | 'POST'; action: string |
  null }` | `{ kind: 'unknown' }`», más `index`, la posición del envío en el JavaScript, y `delay`, en
  segundos: 0 sin temporizador, el retraso literal del temporizador o `null` si no es literal): lee solo las etiquetas `<form …>` fuera de `<noscript>` y el primer
  `<base href>` (research R4); busca en `scriptText(html)` más el atributo `onload` de `<body>` las
  llamadas `submit()` sin argumentos y `requestSubmit()` con uno o ninguno, con las formas de objeto de
  research R2, aplicando `onLoad` con `definitions = true` salvo para los manejadores de `load` y
  `DOMContentLoaded`; resuelve `method` («`post` → `POST`; `dialog` → no cuenta; cualquier otro o
  ausente → `GET`»), `target` («ausente, `_self`, `_top` o `_parent` → cuenta; cualquier otro → no
  cuenta») y `action` con `decodeEntities` y `new URL(action, base)`, vacío o ausente → la URL de la
  página sin fragmento, esquema que no es `http`/`https` → `action: null`. Exportar desde `logic.ts` lo
  que haga falta (`scriptText`, `onLoad`, `inBlock`, `decodeEntities`) o moverlo a un módulo común si
  la importación es circular; sin cambiar su comportamiento (T010 en verde)
  Para no crear una importación circular, las utilidades de scripts (`NOSCRIPT`, `HANDLER_START`, `DEFINITION_START`, `inBlock`, `onLoad`, `SCRIPT`, `scriptText`, `decodeEntities`) pasaron de `logic.ts` a `packages/core/src/tools/inspect/script.ts`, sin cambios.
- [X] T022 [US1] En `packages/core/src/tools/inspect/types.ts`, `'form-submit'` en `StopReason` y en
  `HopType`, y `method?: 'GET' | 'POST'` en `Hop` con un comentario que diga que solo va en los saltos
  `form-submit`. En `packages/core/src/tools/inspect/logic.ts`, la rama del formulario en la
  precedencia de research R3, corregida por T003 (gana a `Refresh` y `meta refresh` salvo con un
  temporizador más largo, y frente a `location` gana la primera del script, para lo que
  `detectJsRedirect` devuelve también la posición de su coincidencia), solo en páginas `2xx`: `hop.type = 'form-submit'`, `hop.method`, `hop.location` con la dirección,
  `hop.flags = flagsFor(url, dirección)` si la hay, `hop.error` según
  [data-model.md](./data-model.md), y `return done('form-submit', null)` sin pedir nada (T011 y T015 en
  verde; las demás pruebas de `inspect.test.ts`, sin cambios)
  `detectJsRedirect` conserva su forma pública (sus pruebas la comparan entera); la posición la da una función interna, `findJsRedirect`.
- [X] T022a [US1] Añadida el 2026-12-18 por decisión de la persona, tras las medidas k–p de
  `validation/browser-order.md`: la regla de research R3 vale para toda navegación por script al
  cargar, no solo para el formulario. En `packages/core/src/tools/inspect/logic.ts`, una asignación a
  `location` (literal o calculada) gana a la cabecera `Refresh` y a `meta refresh` salvo con un
  temporizador más largo o sin retraso literal; `closing` y `timerDelay` pasan de `form.ts` a
  `script.ts`, y `findJsRedirect` devuelve también el retraso. Pruebas en `inspect.test.ts` (literal
  frente a `meta` y a la cabecera, calculada frente a `meta`, temporizadores y manejador de clic); la
  que decía «el `meta refresh` gana, como desde la 001» cambia con su motivo. Enmienda 013 FR-012 (nota
  con fecha) y la fila 5.3 del compendio
- [X] T023 [US1] En `packages/core/src/tools/reputation/index.ts`, `reputationOfChain` añade a lo que
  busca, al final, el `location` del último salto cuando `chain.stopReason === 'form-submit'` y es una
  URL `http`/`https` con claves válidas (research R7) (T012 en verde)
- [X] T024 [US1] `'form-submit'` en `ChainCondition` de `packages/core/src/tools/check/types.ts` y en
  `chainConditions` de `packages/core/src/tools/check/full.ts`, en lugar de caer en `network`; en el
  mismo `full.ts` y en `types.ts`, `destination.formAction?: string | null` y `formDomain?: string |
  null`, solo con `form-submit`, con el dominio calculado como `lastDomain` (T013 en verde)
- [X] T025 [US1] En `packages/core/src/tools/security/index.ts`, `form-submit` entra en la lista de
  motivos que dejan la parte `redirects` `incomplete` con el `error` del último salto (T014 en verde)
- [X] T026 [P] [US1] Catálogo: la fila `chain-form-submit` de
  [catalog-data.md](./contracts/catalog-data.md) en `packages/rules/data/check/levels.json`, junto a
  `chain-computed-redirect`; `form-submit` en el `enum` de `chain` de
  `packages/rules/schema/criteria.schema.json`; `packages/rules/package.json` a **1.14.0** y
  `packages/rules/catalog.lock.json` regenerado; actualizar las pruebas que fijan la versión del
  catálogo (`apps/api/tests/contract/reputation.test.ts` y las que aparezcan) (T016 y T018 en verde)
- [X] T027 [P] [US1] Contrato: `'form-submit'` en `StopReasonSchema` de
  `packages/contracts/src/v1/common.ts` y en el tipo de salto de `packages/contracts/src/v1/inspect.ts`,
  y `method: z.enum(['GET', 'POST']).optional()` en el salto; `formAction` y `formDomain`
  (`z.string().nullable().optional()`) en `destination` de `packages/contracts/src/v1/check.ts`; en
  `packages/contracts/src/openapi.ts`, versión **1.22.0** y la frase de `info.description` de
  [chain-contract.md](./contracts/chain-contract.md); regenerar `packages/contracts/openapi.json`; los
  mismos valores y el campo `method` en `specs/001-mvp-url-toolkit/contracts/openapi.yaml` y
  `specs/002-v2-network-analysis/contracts/openapi.yaml`, contra los que valida el arnés (T017 en
  verde)
- [X] T028 [US1] Regenerar el SDK con `pnpm --filter @urlkit/sdk generate` (`packages/sdk/src/generated/`,
  sin tocarlo a mano)
- [X] T029 [P] [US1] Textos `inspect.form-submit`, `check.reason.chain-form-submit`,
  `ui.inspect.type.form-submit`, `ui.inspect.stop.form-submit`, `ui.check.title.form-submit` y
  `ui.check.formDomain` (parámetro `{domain}`) en `packages/i18n/src/es.json`,
  `packages/i18n/src/en.json` y `packages/i18n/src/de.json` (de-CH, «ss» y nunca «ß»), con el sentido
  de [chain-contract.md](./contracts/chain-contract.md) y sin «seguro», «fiable» ni sus equivalentes
  (SC-008). Los informes no necesitan texto: la columna `stop` lleva el valor tal cual, como
  `cookie-loop`
  Los informes no necesitan texto: la columna `stop` lleva el valor tal cual.
- [X] T030 [US1] En `apps/web/src/results/InspectResult.vue`, el salto `form-submit` muestra su tipo, el
  método y la dirección como texto plano; el texto de fin ya sale de `ui.inspect.stop.${stopReason}`. En
  `apps/web/src/results/CheckResult.vue`, `chain-form-submit` usa `ui.check.title.form-submit` en el mapa
  de motivo → título (`STOPPED`) y muestra `ui.check.formDomain` cuando `destination.formDomain` existe,
  como texto plano (T019 en verde)
- [X] T031 [P] [US1] Añadir las claves alemanas de T029 a la lista de revisión de
  `specs/014-swiss-german-ui/validation/translation-review.md` (014/T040), en una fila «017»

**Checkpoint**: US1 completa: la detección, Smart Check, URL Reputation, Security Analysis, el contrato y
la web, con sus pruebas en verde.

---

## Phase 4: User Story 2 - Los campos del formulario no salen del analizador (Priority: P2)

**Goal**: ningún nombre ni valor de un campo del formulario aparece en la respuesta, el historial, los
informes ni los registros.

**Independent Test**: una página con un formulario autoenviado y campos ocultos con valores
inconfundibles, pedida por `/v1/inspect` y `/v1/check`, guardada en el historial y exportada en un
informe: ni el nombre ni el valor aparecen en ninguna parte, tampoco en el registro capturado.

### Tests for User Story 2 ⚠️

- [X] T032 [P] [US2] Prueba de privacidad en `apps/api/tests/integration/form-privacy.test.ts` (nueva),
  como `cookie-privacy.test.ts` de la 016: el servidor local sirve un formulario autoenviado con
  `<input type="hidden" name="CAMPO-INCONFUNDIBLE" value="VALOR-INCONFUNDIBLE">`, también en una
  variante `GET`; ni el cuerpo de `/v1/inspect`, `/v1/security` y `/v1/check` ni lo que escribe el
  registro de la API contienen el nombre ni el valor; la ruta del `action` recibe cero peticiones
  (FR-015, SC-005)
- [X] T033 [P] [US2] En el mismo fichero o en `apps/api/tests/integration/history-store.test.ts` según
  lo que ya tenga preparado: guardar el resultado de `/v1/inspect` en el historial y pedir el informe
  HTML y CSV del historial; ninguno contiene el nombre ni el valor del campo (escenario 2 de la US2;
  necesita `DATABASE_URL`, y se salta sin ella como el resto de pruebas del historial)
  Con los almacenes en memoria del arnés del historial (`apps/api/tests/contract/history-harness.ts`): no necesita `DATABASE_URL` y no se salta. Va en `form-privacy.test.ts`.

### Implementation for User Story 2

- [X] T034 [US2] Si T032 o T033 fallan, corregir en `packages/core/src/tools/inspect/form.ts` lo que lea
  más que la etiqueta `<form>` y `<base>`, o en el adaptador o el registro lo que copie el cuerpo de la
  página; no basta con filtrar a la salida (research R6). Si pasan a la primera, anotarlo en la tarea
  T032 y T033 pasaron a la primera (2026-12-18): el detector solo lee `<form>` y `<base>`. No hizo falta corregir nada.

**Checkpoint**: US2 completa: la garantía de FR-015 vigilada por pruebas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T035 [P] Comprobar que los lotes, el historial y los informes aceptan `form-submit` sin columna
  nueva en el CSV (`ROW_COLUMNS` de `apps/api/src/reports/rows.ts` no cambia, ni
  `URLkit-Report-Format`), con `form-submit` en el `it.each` de motivos de fin de
  `apps/api/tests/unit/reports/rows.test.ts`
- [X] T036 [P] `packages/i18n/tests/check-wording.test.ts` y `packages/i18n/tests/parity.test.ts` en
  verde con todos los textos nuevos (SC-008)
- [X] T037 [P] En `docs/compendio-acortadores-redirecciones.md` (013 FR-005): la fila 5.5 de la
  cobertura dice lo que hace ahora el producto (detectado, no enviado, cadena incompleta, «incompleto»
  en Smart Check, la dirección buscada en las listas) y hasta dónde llega (lo que no se identifica sin
  ejecutar código, los formularios legítimos que pasan a «incompleto»); la fila 1.5 deja de citar R5
  como pendiente; el anexo A marca R5 como hecha, con la versión del catálogo y del contrato; el párrafo
  del anexo A deja de decir que R5 no tiene spec; y la fecha de la cabecera de verificación
- [X] T038 [P] SC-007: medir el tiempo de la fase 2 de Smart Check en local
  (`node apps/api/scripts/reference-check.ts --timing http://localhost:8788 --limit 10 --only check`,
  con la configuración `api-8788` de `.claude/launch.json`) y anotarlo en
  `specs/017-auto-submit-form/validation/quality-gates.md`; debe seguir por debajo de 5 s de p95
- [X] T039 Ejecutar el [quickstart](./quickstart.md) completo, con `pnpm lhci` además; todo en verde, o
  el fallo aceptado de `/es/account/sign-in/` descrito en `CLAUDE.md`; resultado en
  `specs/017-auto-submit-form/validation/quality-gates.md`
  Hecho el 2026-12-18: todo en verde, `lhci` a la primera. El paso 2 se hizo con una página real porque la protección SSRF de la API no deja pedir `127.0.0.1`.
- [X] T040 SC-003 con sitios reales (research R9), con la API local con salida a internet: al menos 30
  páginas reales con formularios que envía la persona (inicio de sesión, búsqueda, suscripción, pago
  con botón) y al menos 10 autoenviadas legítimas (plantillas publicadas de SAML de proveedores de
  identidad de código abierto, servidas en local, y páginas de pago de prueba que publiquen las
  pasarelas), cada una con su resultado en `specs/017-auto-submit-form/validation/real-forms.md`.
  Objetivo: ninguna de las primeras en `form-submit`. Si alguna lo está, corregir el detector con una
  prueba nueva en `inspect-form.test.ts` y repetir; si no se puede corregir sin perder casos de
  SC-001, volver a la spec antes de publicar
  Hecho el 2026-12-18: 0 de 34 páginas reales en `form-submit`; 9 de 11 réplicas autoenviadas pasan a «incompleto». `www.reddit.com/login/` sirvió una verificación anti-robots que se envía sola (verdadero positivo, fuera del primer conjunto) y destapó que `var e = document.forms[0], n = …` no se identificaba: corregido en `form.ts`, con su prueba en `inspect-form.test.ts`.
- [X] T041 Actualizar el estado de la 017 en `CLAUDE.md` («Estado actual»: hecha en local, qué queda;
  la tabla de compendios con R5) y en `README.md` (hoja de ruta: la entrada de la 017 y R5 fuera de las
  candidatas sin spec)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (fase 1)**: sin dependencias.
- **Foundational (fase 2)**: T002 va antes de tocar código. T003 va antes de T022, porque puede cambiar
  la precedencia.
- **US1 (fase 3)**: después de la fase 2.
- **US2 (fase 4)**: necesita T021 y T022 (sin detección no hay nada que vigilar); sus pruebas se pueden
  escribir en paralelo a la implementación de la US1.
- **Polish (fase 5)**: T035–T038 al terminar las dos historias; T039 y T040 después; T041 al final.

### Within Each User Story

- Las pruebas primero, en rojo; después los códigos, los tipos y el detector; después la lógica y sus
  consecuencias; después los datos, el contrato y la web.
- US1: T021 antes de T022; T023, T024 y T025 necesitan T022; T028 necesita T027; T030 necesita T029.
- US2: T034 depende del resultado de T032 y T033.

### Parallel Opportunities

- US1: T010–T019 en paralelo; después T020, T026, T027 y T029, que tocan ficheros distintos.
- US2: T032 y T033 en paralelo.
- Polish: T035–T038 en paralelo.

---

## Parallel Example: User Story 1

```text
# Las pruebas, a la vez (ficheros distintos):
T010 packages/core/tests/unit/inspect-form.test.ts
T011 packages/core/tests/unit/inspect.test.ts
T012 packages/core/tests/unit/reputation-chain.test.ts
T013 packages/core/tests/unit/check/full.test.ts
T014 packages/core/tests/unit/security-review.test.ts
T017 apps/api/tests/contract/inspect.test.ts y check.test.ts

# Tras el detector y la rama de logic.ts, a la vez:
T026 packages/rules (levels.json, schema, versión)
T027 packages/contracts (common.ts, inspect.ts, check.ts, openapi)
T029 packages/i18n (es, en, de)
```

---

## Implementation Strategy

### MVP

La US1 es el MVP y lo único que cambia lo que ve la persona. Pero **no se publica sin la US2**: la
garantía de privacidad es parte de la entrega (spec, Assumptions), y sus pruebas son baratas.

### Entrega

1. Fases 1 y 2: punto de partida y orden en navegadores.
2. US1 completa, con sus pruebas en verde.
3. US2: las pruebas de privacidad, y su corrección si hiciera falta.
4. Polish: compendio, tiempos, quickstart, sitios reales (T040, la condición para publicar) y estado.

### Notas

- [P] = ficheros distintos, sin dependencias pendientes.
- Cada tarea se marca al terminarla, con una nota breve si se hizo distinto de lo escrito.
- No se commitea: la persona agrupa los cambios (`CLAUDE.md`, «Reglas de operación»).
