---

description: "Task list for chain endings (013)"
---

# Tasks: El final de una cadena de redirecciones — cabecera `Refresh` y páginas de verificación

**Input**: Design documents from `/specs/013-chain-endings/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUIDOS. El Principio VI exige pruebas primero en el núcleo: escribe cada prueba,
comprueba que falla y solo entonces implementa. Las pruebas de Redirect Inspector que ya existen pasan
sin modificarse, salvo la que describe el script calculado como destino final (SC-005, T040).

**Organization**: por historia de usuario, en orden de prioridad: US1 (verificación, P1), US2
(cabecera `Refresh`, P2) y US3 (script calculado, P3). El plan entrega **US1 y US3 juntas**, porque
comparten el motivo «incompleto» y las mismas piezas de Smart Check y de la web; US2 es independiente
y puede ir antes (ver «Implementation Strategy»).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (ficheros distintos, sin dependencias pendientes)
- **[Story]**: historia de usuario a la que pertenece (US1–US3)
- Cada descripción incluye la ruta exacta del fichero

## Path Conventions

Es el monorepo de las features 001–012 (ver [plan.md](./plan.md), «Source Code»). Las rutas son
relativas a la raíz del repositorio. Los identificadores de tarea son de esta feature: `T001` aquí no
es el de otra; cuando se cita otra se escribe «001/T*nnn*».

Los identificadores son definitivos. Si más adelante hace falta una tarea nueva, lleva sufijo de letra
(`T012a`) y no se renumera nada (`CLAUDE.md`).

**Red**: las pruebas automáticas no salen a internet. El núcleo usa un `fetchHop` falso (el `server()`
de `packages/core/tests/unit/inspect.test.ts`); el adaptador, el servidor local que ya inyecta
`apps/api/tests/integration/inspect.test.ts`. Solo T030, T031, T032 y T039 tocan sitios reales, y ninguna
traza registra URLs completas (regla 5 del proyecto).

**Versiones**: contrato `/v1` 1.13.0 → **1.14.0** (una sola MINOR para las tres historias, T006).
Catálogo de reglas 1.7.0 → **siguiente MINOR libre** (research R9: 1.8.0 si la 012 no la ha tomado
antes; si no, 1.9.0), solo por US1 (T021).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: dónde se registra lo que se comprueba a mano.

- [x] T001 Crear `specs/013-chain-endings/validation/` con `challenges.md` (respuestas reales de los
  proveedores, decisión sobre AWS WAF y la muestra de SC-003) y `refresh.md` (comportamiento de
  Chrome, Firefox y Safari ante `Refresh`), cada uno con sus apartados vacíos, fecha y la nota de que
  solo se anota el dominio de cada página, nunca la URL completa

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: la «base común» del plan (Delivery Order, paso 1): el adaptador entrega las cabeceras y
el contrato admite los valores nuevos, **sin cambiar ninguna decisión**. Todas las pruebas que ya
existen siguen en verde sin tocar su comportamiento esperado.

**⚠️ CRITICAL**: ninguna historia empieza antes de terminar esta fase.

- [x] T002 Añadir a la variante `response` de `HopResponse` el campo obligatorio
  `headers: Array<[string, string]>` con el comentario «Response headers as received: order, casing
  and repetitions (research R4)» en `packages/core/src/tools/inspect/types.ts`. Regla del
  data-model: «Solo en memoria: no se registran ni se devuelven en `/v1/inspect`»
- [x] T003 Rellenar `headers` con los pares de `res.rawHeaders` que el adaptador ya lee, en orden y con
  repeticiones, en `apps/api/src/inspect/fetch-hop.ts` (y en `apps/api/src/inspect/safe-fetch.ts` si
  es ahí donde se construye la `HopResponse`). Ninguna traza ni registro nuevo con su contenido
  (Principio V)
  Hecho solo en `fetch-hop.ts`: la `HopResponse` se construye ahí, con las `rawHeaders` que
  `safe-fetch.ts` ya entregaba.
- [x] T004 [P] Añadir `headers: []` a todos los dobles de `HopResponse` de las pruebas:
  `packages/core/tests/unit/inspect.test.ts` (ayudantes `redirect` y `page`),
  `apps/api/tests/helpers.ts`, `apps/api/tests/unit/batch/scheduler.test.ts`,
  `apps/api/tests/unit/batch/worker.test.ts`, `apps/api/tests/contract/inspect.test.ts` y
  `apps/api/tests/integration/privacy.test.ts`. Ningún resultado esperado cambia
- [x] T005 [P] Prueba de integración en `apps/api/tests/integration/inspect.test.ts`: el servidor
  local responde con una cabecera propia repetida y otra con mayúsculas, y la `HopResponse` que llega
  al núcleo las trae tal cual; ninguna aparece en la respuesta de `/v1/inspect`
- [x] T006 Ampliar el contrato `/v1` en una sola MINOR: `Hop.type` gana `refresh-header` en
  `packages/contracts/src/v1/inspect.ts`; `StopReason` gana `challenge` y `computed-redirect` en
  `packages/contracts/src/v1/common.ts`; versión `1.14.0` y la frase de
  [chain-contract.md](./contracts/chain-contract.md) al final de `info.description` en
  `packages/contracts/src/openapi.ts`; regenerar `packages/contracts/openapi.json`
- [x] T007 [P] Prueba de contrato en `apps/api/tests/contract/inspect.test.ts`: los dos ejemplos de
  [chain-contract.md](./contracts/chain-contract.md) (verificación al final y salto `refresh-header`) y
  una cadena con `stopReason: "computed-redirect"` validan contra el esquema; un valor inventado no
  Hecho con una petición real a `/v1/inspect` que termina en `challenge`, validada contra el
  contrato. Los valores `refresh-header` y `computed-redirect` están en el enumerado, pero el núcleo
  aún no los emite: sus casos de contrato van con T034 y T043. El arnés valida contra
  `specs/001-mvp-url-toolkit/contracts/openapi.yaml` y `specs/002-v2-network-analysis/contracts/openapi.yaml`,
  que se ampliaron con los tres valores.
- [x] T008 Regenerar el SDK con `pnpm --filter @urlkit/sdk generate` (`packages/sdk/src/generated/`,
  sin editar a mano) y comprobar que `pnpm --filter @urlkit/sdk exec vitest run` sigue en verde
- [x] T009 Ejecutar `pnpm lint && pnpm typecheck && pnpm boundaries && pnpm test`: todo en verde y
  ninguna prueba existente con su resultado esperado cambiado (SC-005)

**Checkpoint**: el núcleo recibe las cabeceras y el contrato admite los valores nuevos; el producto se
comporta exactamente igual que antes.

---

## Phase 3: User Story 1 - La verificación no se confunde con el destino (Priority: P1) 🎯 MVP

**Goal**: una cadena cuya última respuesta lleva la marca de verificación de un proveedor del
catálogo termina con `stopReason: "challenge"` y `final: null`, y Smart Check da «incompleto».

**Independent Test**: un `fetchHop` falso cuya última respuesta es `403` con `cf-mitigated: challenge`
da en Redirect Inspector el motivo `challenge` con `inspect.challenge {provider: "Cloudflare"}` y
`rule: "challenge.cloudflare"`, y en Smart Check el nivel `incomplete` con el motivo `chain-challenge`.

### Tests for User Story 1 ⚠️

> Escríbelas primero y comprueba que fallan antes de implementar.

- [x] T010 [P] [US1] Pruebas del catálogo en `packages/rules/tests/challenges.test.ts`, siguiendo
  `cloaked.test.ts`: `packages/rules/data/inspect/challenges.json` valida contra
  `$defs/challenges` de `criteria.schema.json`; `id` único y con la forma `challenge.<slug>`; «`header`
  en minúsculas y sin espacios; `values` no vacío»; «`source` es una URL `https`; `verified` es una
  fecha ISO»; el esquema rechaza cualquier otro campo
- [x] T011 [P] [US1] Pruebas del núcleo en `packages/core/tests/unit/inspect.test.ts`, con un catálogo
  sintético que tenga `challenges` (regla 2: el núcleo no importa `packages/rules`):
  - última respuesta `403` con `cf-mitigated: challenge` → `stopReason: "challenge"`, `final: null`,
    último salto con `error: { code: "inspect.challenge", params: { provider: "Cloudflare" } }` y
    `rule: "challenge.cloudflare"`;
  - la misma respuesta con un `<script>` que asigna a `location` y un `meta refresh` sin dirección:
    el motivo sigue siendo `challenge` (research R5);
  - nombre de cabecera en mayúsculas (`CF-Mitigated`) y valor con espacios o mayúsculas → se reconoce
    («comparación sin distinguir mayúsculas, sobre el valor sin espacios»);
  - `302` con `Location` y la marca → se sigue la redirección y la marca no detiene nada (Edge Cases);
  - verificación en el primer salto → cadena de un salto, `challenge`;
  - página `200` con un widget de Turnstile o reCAPTCHA y sin marca → `final`, como hoy (US1, escenario 3);
  - una regla de enlace encubierto cuya página llega con la marca → gana `challenge` (research R5);
  - sin `catalog.challenges` → ninguna respuesta es una verificación
- [x] T012 [P] [US1] Pruebas en `packages/core/tests/unit/check/full.test.ts`: una cadena con
  `stopReason: "challenge"` da la condición `chain-challenge`, efecto `incomplete`, apartado
  `destination`, y nunca «sin señales»; con un salto anterior en una lista de reputación, manda el
  rojo (US1, escenario 4); `destination.last` y `lastDomain` son los del salto de verificación
- [x] T013 [P] [US1] Prueba en `packages/core/tests/unit/security-review.test.ts`: con
  `stopReason: "challenge"`, la parte `redirects` es `incomplete` con `inspect.challenge`, y las partes
  de cabeceras y metadatos no presentan la página de verificación como el sitio (FR-027)
- [x] T014 [P] [US1] Prueba de integración en `apps/api/tests/integration/inspect.test.ts` contra el
  servidor local: `403` con `cf-mitigated: challenge` y HTML con script → `/v1/inspect` da
  `challenge` con el catálogo real cargado; `/v1/headers` y `/v1/metadata` sobre la misma URL
  devuelven vacío con `error.code: "inspect.challenge"`, y `/v1/reputation` busca todos los saltos
  alcanzados, el de verificación incluido, y da la cadena por incompleta (FR-026, research R8)
  Hecho para `/v1/inspect` (adaptador real y catálogo real). HTTP Headers y Metadata no tienen prueba
  propia: los dos ya devuelven vacío con cualquier `stopReason` distinto de `final`
  (`headers/analyze.ts`, `metadata/extract.ts`); Security Analysis, en T013; URL Reputation no cambia
  (research R8).
- [x] T015 [P] [US1] Añadir al conjunto de referencia de Smart Check
  `apps/api/tests/fixtures/check/reference.json` un caso de fase 2 que termina en verificación, con
  nivel esperado `incomplete` y motivo `chain-challenge`, y comprobar que
  `apps/api/tests/unit/check-reference.test.ts` lo ejecuta (SC-004)
- [x] T016 [P] [US1] e2e en `apps/web/tests/e2e/inspect.spec.ts` y `apps/web/tests/e2e/check.spec.ts`
  con resultados simulados (`apps/web/tests/e2e/tool-results.ts`): Redirect Inspector muestra el
  texto de `ui.inspect.stop.challenge` y el proveedor en el último salto, nunca «Llegó al destino.»;
  Smart Check muestra el título `ui.check.title.challenge` (no «El destino no responde») y la última
  dirección y su dominio como texto; axe sin infracciones nuevas

### Implementation for User Story 1

- [x] T017 [P] [US1] Añadir `$defs/challenges` a `packages/rules/schema/criteria.schema.json`
  (objeto con `source`, `reviewed` y `markers`; cada marca con `id`, `provider`, `header`, `values`,
  `source`, `verified`, `additionalProperties: false`), como `$defs/cloakedLinks`
- [x] T018 [P] [US1] Crear `packages/rules/data/inspect/challenges.json` con la forma de
  [catalog-data.md](./contracts/catalog-data.md) y **solo la marca de Cloudflare**
  (`challenge.cloudflare`, `cf-mitigated`, `["challenge"]`); `verified` se rellena en T029. La de AWS
  WAF entra solo según T030
  `verified` es `null` hasta T030: el esquema lo admite y `challenges.test.ts` lo vigila. **No se
  publica el catálogo con `null`.**
- [x] T019 [US1] Compilar el fichero en `packages/rules/build/compile.ts`: entrada
  `challenges: 'inspect/challenges.json'` en la tabla de criterios, comprobación de `id` duplicado como
  la de `cloakedLinks`, y `catalog.challenges = markers`
- [x] T020 [P] [US1] Añadir el tipo `ChallengeMarker` (`id`, `provider`, `header`, `values`) y
  `challenges?: ChallengeMarker[]` con su comentario («Without it, no response is a challenge») a
  `RuleCatalog` en `packages/core/src/tools/clean/catalog.ts`
- [x] T021 [US1] Subir `packages/rules/package.json` a la siguiente MINOR libre (research R9) y
  regenerar `packages/rules/catalog.lock.json` como exige `packages/rules/tests/version.test.ts`
  Catálogo **1.8.0** (la 012 sigue sin implementar). `apps/api/tests/contract/reputation.test.ts`
  fija la versión y se actualizó.
- [x] T022 [P] [US1] Añadir los códigos `inspect.challenge` (parámetro `provider`) y
  `check.reason.chain-challenge` (sin parámetros) a `packages/core/src/codes.ts`, junto a los demás de
  su grupo
- [x] T023 [P] [US1] Crear `packages/core/src/tools/inspect/challenge.ts` con
  `findChallenge(headers, markers): ChallengeMarker | null`, que compara el nombre de cabecera sin
  distinguir mayúsculas y el valor recortado y en minúsculas contra `values`. Puro: sin red, sin reloj,
  sin textos
- [x] T024 [US1] Añadir `'challenge'` a `StopReason` en `packages/core/src/tools/inspect/types.ts` y, en
  `packages/core/src/tools/inspect/logic.ts`, el paso 2 del orden de research R5: tras descartar un
  `3xx` con `Location` y antes de la regla de enlace encubierto, si `findChallenge` encuentra una
  marca, el salto lleva `error: { code: 'inspect.challenge', params: { provider } }` y `rule: marker.id`,
  y la cadena termina con `done('challenge', null)` (T011 en verde)
- [x] T025 [US1] Añadir `'challenge'` a `ChainCondition` en `packages/core/src/tools/check/types.ts` y a
  `chainConditions` en `packages/core/src/tools/check/full.ts`, en lugar de caer en `network`
- [x] T026 [P] [US1] Añadir la fila `{ "id": "chain-challenge", "when": { "chain": "challenge" },
  "effect": "incomplete", "item": "destination", "tool": "inspect", "phase": 2 }` a
  `packages/rules/data/check/levels.json`, junto a `chain-unresolvable` (T012 y T015 en verde)
- [x] T027 [US1] En `packages/core/src/tools/security/index.ts`, la parte `redirects` pasa a
  `incomplete` con el `error` del último salto cuando `stopReason` es `challenge` (T013 en verde)
- [x] T028 [P] [US1] Textos en `packages/i18n/src/es.json` y `packages/i18n/src/en.json`, con el
  sentido de [chain-contract.md](./contracts/chain-contract.md) y sin «seguro», «fiable» ni sus
  equivalentes (SC-007): `inspect.challenge`, `check.reason.chain-challenge`,
  `ui.inspect.stop.challenge` y `ui.check.title.challenge`
  Además, `ui.inspect.stop.computed-redirect` y `ui.inspect.type.refresh-header`, de T048 y T038: la
  web tipa sus textos con el contrato y no compila sin ellos tras T006.
- [x] T029 [US1] En `apps/web/src/results/InspectResult.vue`, el último salto de una verificación muestra
  su `error` con el proveedor y no usa la etiqueta de regla intersticial; en
  `apps/web/src/results/CheckResult.vue`, `chain-challenge` usa `ui.check.title.challenge` y muestra la
  última dirección como en 011 FR-027a (T016 en verde)
  `CheckResult.vue` sustituye el conjunto `DOWN` por un mapa motivo → título, y «Iba a {dominio}»
  vale para los dos. `InspectResult.vue` solo nombra la regla intersticial si su `id` es `cloaked.*`.
- [x] T030 [US1] Comprobación real de Cloudflare (quickstart §2): forzar una regla de WAF *Managed
  Challenge* sobre un nombre propio del proyecto, pedirlo con el analizador, anotar en
  `specs/013-chain-endings/validation/challenges.md` la cabecera recibida y el resultado de
  `/v1/inspect`, **quitar la regla al terminar**, y poner la fecha en `verified` y `reviewed` de
  `packages/rules/data/inspect/challenges.json` (FR-022)
- [x] T031 [US1] AWS WAF (research R3): si hay un recurso propio con una regla `Challenge` o
  `CAPTCHA`, capturar la respuesta y añadir la marca `challenge.aws-waf` a
  `packages/rules/data/inspect/challenges.json`; si no, anotar en `validation/challenges.md` que queda
  fuera y por qué
  Hecho el 2026-12-12: sin recurso propio en AWS, queda fuera (`validation/challenges.md`)
- [x] T032 [US1] SC-003 (quickstart §3): al menos 20 páginas públicas de acceso o formularios con
  Turnstile, reCAPTCHA o hCaptcha embebidos que hoy llegan a su destino siguen dando `stopReason:
  "final"` en `/v1/inspect`; registro por dominio en `validation/challenges.md`

**Checkpoint**: US1 completa y comprobable sola: una verificación ya no da «sin señales».

---

## Phase 4: User Story 2 - La cabecera `Refresh` es un salto (Priority: P2)

**Goal**: una respuesta sin `3xx` con `Location` que trae `Refresh` con dirección se sigue como un
salto de tipo `refresh-header`.

**Independent Test**: un `200` con `Refresh: 0; url=https://example.net/` produce un salto
`refresh-header` hacia `https://example.net/`, y un `200` con `Refresh: 5` no produce ninguno.

### Tests for User Story 2 ⚠️

- [x] T033 [P] [US2] Pruebas del núcleo en `packages/core/tests/unit/inspect.test.ts` (SC-001, al menos
  10 casos de sintaxis): `0; url=…`, `0;URL='…'`, `0,url=…`, `8; url=…`, con espacios y mayúsculas,
  relativa (`url=/otra`) → salto `refresh-header` con `location` resuelta. Además:
  - `Refresh: 5` sin dirección → no hay salto, `final`;
  - hacia `javascript:` → bloqueada como cualquier salto (`inspect.blocked.scheme`);
  - hacia la misma URL → `loop`;
  - en un `404` → se sigue; en un `204` y un `205` → no se sigue (research R1);
  - un `301` con `Location` y `Refresh` → manda `Location`;
  - cabecera y `meta refresh` contradictorios → manda la de retraso menor; con el mismo, el `meta`
    (T039, corregido el 2026-12-12; antes «manda la cabecera»);
  - una regla de enlace encubierto con salida → manda la regla (FR-012);
  - respuesta no HTML (`html: null`) con `Refresh` → se sigue (FR-013);
  - cuenta para el máximo de 20 saltos
  Hechos 19 casos (10 de sintaxis). El de `javascript:` comprueba que la dirección llega al adaptador
  igual que con un `302`: el bloqueo por esquema es de `safeFetch`, y lo comprueba T034.
- [x] T034 [P] [US2] Prueba de integración en `apps/api/tests/integration/inspect.test.ts`: el servidor
  local responde `200` con `Refresh: 0; url=<otra ruta del mismo servidor>` y la cadena tiene el salto
  `refresh-header`; con `Refresh` hacia una IP privada inyectada como destino, se bloquea igual que un
  `302` hacia ella (US2, escenario 3)
  Además, `Refresh` hacia `javascript:` da `inspect.blocked.scheme` con el adaptador real.
- [x] T035 [P] [US2] e2e en `apps/web/tests/e2e/inspect.spec.ts`: un salto `refresh-header` se muestra
  con la etiqueta `ui.inspect.type.refresh-header`, distinta de la de `meta refresh`

### Implementation for User Story 2

- [x] T036 [US2] En `packages/core/src/tools/inspect/logic.ts`, separar de `parseMetaRefresh` el análisis
  del valor (`parseRefreshValue(value): string | null`) para que lo usen el `meta` y la cabecera, sin
  cambiar ningún resultado de las pruebas de `meta refresh` que ya existen
- [x] T037 [US2] Añadir `'refresh-header'` a `HopType` en `packages/core/src/tools/inspect/types.ts` y el
  paso 4 de research R5 en `packages/core/src/tools/inspect/logic.ts`: si el estado no es `204` ni
  `205` y la primera cabecera `refresh` (sin distinguir mayúsculas) nombra una dirección, el salto es
  `refresh-header` hacia ella, después de la regla de enlace encubierto y antes de `meta refresh`. La
  resolución, la validación, los bucles y el máximo son los mismos que los demás saltos (T033 en verde)
  Las páginas `4xx` y `5xx` siguen sin leerse (`meta`, script e intersticial solo en `2xx`); la
  cabecera vale en cualquier estado salvo `204` y `205`, como dice research R1. Pendiente de
  confirmar en navegadores (T039).
- [x] T038 [P] [US2] Texto `ui.inspect.type.refresh-header` («Redirección por cabecera Refresh» y su
  equivalente en inglés) en `packages/i18n/src/es.json` y `packages/i18n/src/en.json`; comprobar que
  `apps/web/src/results/InspectResult.vue` ya lo pinta por `ui.inspect.type.${hop.type}` (T035 en verde)
  El texto ya estaba, de T028.
- [x] T039 [US2] Navegadores (quickstart §5): servir desde una máquina propia una página con `Refresh` y
  `meta refresh` contradictorios y una `404` con `Refresh`, abrirlas en Chrome, Firefox y Safari
  actuales y anotar el resultado en `specs/013-chain-endings/validation/refresh.md`. Si alguno difiere
  de research R1, manda lo mayoritario: ajustar T037 y anotarlo
  Hecho el 2026-12-12 con Chrome 158 y Safari 26.3.1 (Firefox no está instalado; dos de tres ya son
  mayoría): el `404` redirige, pero la cabecera no gana al `meta`. Va la de retraso menor y, con el
  mismo, el `meta`. Ajustados T037 en `logic.ts`, su prueba, research R1 y R5, FR-012 y el compendio

**Checkpoint**: US2 completa y comprobable sola.

---

## Phase 5: User Story 3 - Una redirección por script sin destino legible no es un destino (Priority: P3)

**Goal**: una página que redirige por JavaScript con un destino calculado termina la cadena con
`stopReason: "computed-redirect"` y `final: null`, y Smart Check da «incompleto».

**Independent Test**: un `200` con `<script>location = atob("…")</script>` da un último salto
`javascript` sin `location`, `computed-redirect` y `final: null`; en Smart Check, `incomplete` con el
motivo `chain-computed-redirect`.

### Tests for User Story 3 ⚠️

- [x] T040 [P] [US3] En `packages/core/tests/unit/inspect.test.ts`: el `200` con `location = atob("…")`
  da `computed-redirect`, `final: null` y en el último salto `error: { code:
  "inspect.computed-redirect" }`; la asignación literal se sigue como hoy; la calculada dentro de
  `addEventListener("click", …)` sigue dando `final`. **Actualizar** la prueba «follows meta refresh
  and literal JS redirects, and reports non-literal ones without following», cuyo final esperado era
  `final` en `https://b.example/dyn`, con un comentario que cite 013 FR-030: es la única excepción a
  SC-005
- [x] T041 [P] [US3] En `packages/core/tests/unit/check/full.test.ts`: `computed-redirect` da la condición
  `chain-computed-redirect`, efecto `incomplete`, apartado `destination`; un rojo anterior sigue
  mandando
- [x] T042 [P] [US3] En `packages/core/tests/unit/security-review.test.ts`: con `computed-redirect`, la
  parte `redirects` es `incomplete` con `inspect.computed-redirect`
- [x] T043 [P] [US3] Caso de fase 2 con script calculado en
  `apps/api/tests/fixtures/check/reference.json`, nivel `incomplete` y motivo
  `chain-computed-redirect` (SC-004); e2e en `apps/web/tests/e2e/inspect.spec.ts` y
  `apps/web/tests/e2e/check.spec.ts` con su texto de fin y su título
- [x] T043a [P] [US3] En `packages/core/tests/unit/inspect.test.ts`: la asignación calculada dentro
  de una flecha asignada a una constante, de una declaración `function`, de una función asignada a una
  propiedad y de un método abreviado da `null`; la calculada en el nivel superior, en una función que
  se invoca a sí misma y en un `setTimeout` o un `then` sigue dando `{ url: null, literal: false }`; la
  literal dentro de una función declarada se sigue como hoy (FR-030, precisado el 2026-12-12; caso de
  `www.hostinger.com` en T032)

### Implementation for User Story 3

- [x] T044 [US3] Añadir `'computed-redirect'` a `StopReason` en `packages/core/src/tools/inspect/types.ts`
  y, en `packages/core/src/tools/inspect/logic.ts`, cuando `detectJsRedirect` devuelve un destino no
  literal, dejar el salto `javascript` sin `location`, con `error: { code: 'inspect.computed-redirect' }`,
  y terminar con `done('computed-redirect', null)` en lugar de `final` (research R7; T040 en verde)
- [x] T044a [US3] En `packages/core/src/tools/inspect/logic.ts`, `detectJsRedirect` descarta la
  asignación calculada dentro del cuerpo de una función definida sin llamarla, solo para lo calculado
  (research R7, precisión del 2026-12-12; T043a en verde)
- [x] T045 [P] [US3] Código `inspect.computed-redirect` (sin parámetros) y
  `check.reason.chain-computed-redirect` (sin parámetros) en `packages/core/src/codes.ts`
- [x] T046 [US3] `'computed-redirect'` en `ChainCondition` (`packages/core/src/tools/check/types.ts`) y
  en `chainConditions` (`packages/core/src/tools/check/full.ts`); fila `chain-computed-redirect` con
  `"effect": "incomplete", "item": "destination", "tool": "inspect", "phase": 2` en
  `packages/rules/data/check/levels.json` (T041 y T043 en verde)
  El catálogo sigue en **1.8.0**: aún no se había publicado y el plan entrega US1 y US3 en la misma
  MINOR, así que se rehízo el lock (`node build/compile.ts --lock`) en lugar de subir a 1.9.0. El
  esquema de `levels.json` admite `computed-redirect` en `when.chain`.
- [x] T047 [US3] En `packages/core/src/tools/security/index.ts`, `computed-redirect` también deja
  `redirects` en `incomplete` (T042 en verde)
- [x] T048 [P] [US3] Textos es/en de `inspect.computed-redirect`,
  `check.reason.chain-computed-redirect`, `ui.inspect.stop.computed-redirect` y
  `ui.check.title.computed-redirect` en `packages/i18n/src/es.json` y `packages/i18n/src/en.json`, sin
  «seguro» ni «fiable»
  `ui.inspect.stop.computed-redirect` ya estaba, de T028.
- [x] T049 [US3] En `apps/web/src/results/CheckResult.vue`, `chain-computed-redirect` usa
  `ui.check.title.computed-redirect` y muestra la última dirección como en FR-027a (T043 en verde)

**Checkpoint**: las tres historias funcionan juntas; ningún fin que no es el destino da «sin señales».

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T050 [P] Comprobar que los lotes, el historial y los informes aceptan los valores nuevos de
  `stopReason` sin columna nueva en el CSV (`ROW_COLUMNS` de `apps/api/src/reports/rows.ts` no cambia,
  ni `URLkit-Report-Format`), con un caso en la prueba de informes que ya exista para la columna `stop`
  Casos en `apps/api/tests/unit/reports/rows.test.ts` (los dos motivos, misma columna `stop`) y
  `summary.test.ts` (un `challenge` cuenta en `not_final`).
- [x] T051 [P] SC-006: repetir la medida de tiempos de la fase 2 de Smart Check de 011 SC-002 con los
  cambios activos y anotarla en `specs/013-chain-endings/validation/challenges.md`; debe seguir en su
  presupuesto
  Hecho el 2026-12-12 en local: p95 2,19 s, 10/10 por debajo de 5 s (en la 011, 2,22 s)
- [x] T052 [P] SC-007: `packages/i18n/tests/check-wording.test.ts` y `packages/i18n/tests/parity.test.ts`
  en verde con los textos nuevos
- [x] T053 [P] FR-005: en `docs/compendio-acortadores-redirecciones.md`, las filas de cobertura de las
  técnicas 4.4, 5.2 y 5.4 dicen lo que hace ahora el producto, el anexo A marca R1 y R2 como hechas,
  y el anexo B deja de listar las tres excepciones; revisar si `docs/compendio-ataques-url.md` cita
  alguna de las tres y actualizarla
  El compendio de ataques no cita ninguna de las tres técnicas: sin cambios.
- [x] T054 Ejecutar el [quickstart](./quickstart.md) completo: `pnpm lint && pnpm typecheck &&
  pnpm boundaries && pnpm test`, `pnpm test:e2e`, `pnpm build && pnpm size` y `pnpm lhci`, todo en verde
  Hecho en local el 2026-12-12: todo en verde, e2e con `PW_CHANNEL=chrome`. `pnpm lhci` termina
  bien con un solo aviso, no un fallo: el LCP de `/es/reputation/` (1,97 s frente a 1 s), una página
  que la 013 no toca. Los escenarios con sitios reales del quickstart son T030–T032 y T039.
- [x] T055 Actualizar el estado de la 013 en `CLAUDE.md` («Estado actual»: implementada en local, qué
  queda) y la frase de la 013 en `README.md` («Especificado y sin implementar»)
  `CLAUDE.md` tiene su propio párrafo de la 013; en `README.md`, la 013 pasa de «Especificado y sin
  implementar» a la lista de lo implementado.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (fase 1)**: sin dependencias.
- **Foundational (fase 2)**: depende de la fase 1 y **bloquea todas las historias**.
- **US1 (fase 3)**, **US2 (fase 4)** y **US3 (fase 5)**: dependen solo de la fase 2. Entre ellas no hay
  dependencia funcional, pero **comparten ficheros** (`logic.ts`, `types.ts`, `codes.ts`, `full.ts`,
  `security/index.ts`, `levels.json`, los catálogos de `i18n` y las páginas de resultados): se hacen
  una detrás de otra, no en paralelo.
- **Polish (fase 6)**: depende de las historias que entren en la entrega.

### Within Each User Story

- Las pruebas primero, en rojo; después los tipos y los datos; después la lógica; después la web.
- T024 necesita T020, T022 y T023; T019 necesita T017 y T018; T021 va después de T019.
- T030 y T031 necesitan el código de US1 funcionando contra la red (API arrancada); T032 también.
- T037 necesita T036; T039 puede ajustar T037.
- T044 va después de T024 si US1 ya está hecha, porque ambos tocan el mismo punto de `logic.ts`.

### Parallel Opportunities

- Fase 2: T004, T005 y T007 en paralelo, una vez hechos T002 y T006.
- US1: T010–T016 en paralelo (ficheros distintos); T017, T018, T020, T022, T023, T026 y T028 en
  paralelo después.
- US2: T033, T034 y T035 en paralelo.
- US3: T040–T043 en paralelo; T045 y T048 en paralelo.
- Polish: T050–T053 en paralelo.

---

## Parallel Example: User Story 1

```text
# Las pruebas de US1, juntas:
T010 packages/rules/tests/challenges.test.ts
T011 packages/core/tests/unit/inspect.test.ts
T012 packages/core/tests/unit/check/full.test.ts
T013 packages/core/tests/unit/security-review.test.ts
T014 apps/api/tests/integration/inspect.test.ts
T015 apps/api/tests/fixtures/check/reference.json
T016 apps/web/tests/e2e/{inspect,check}.spec.ts

# Después, los datos y tipos que no se pisan:
T017 criteria.schema.json · T018 challenges.json · T020 catalog.ts · T022 codes.ts
T023 challenge.ts · T026 levels.json · T028 es.json / en.json
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Fase 1 y fase 2 (la base común, sin cambio de comportamiento).
2. US1 completa, con la comprobación real de Cloudflare (T030) y la muestra de SC-003 (T032).
3. **Parar y validar**: ninguna verificación da «sin señales». Es el primer lanzamiento posible.

### Incremental Delivery (lo que propone el plan)

1. Base común → US1 → **US3 en la misma entrega**, para publicar una sola MINOR del contrato y del
   catálogo, y una sola tanda de cambios en Smart Check y la web.
2. US2 (`Refresh`), antes o después: es pequeña e independiente y no toca el catálogo.
3. Polish: compendio, medidas y estado.

### Notes

- Ninguna tarea commitea: la persona agrupa los cambios (`CLAUDE.md`, «Reglas de operación»).
- Las cabeceras recibidas nunca se registran; las anotaciones de `validation/` llevan dominios, no
  URLs completas.
- Nada de esta feature intenta superar una verificación ni ejecutar código del destino (001 FR-033).
