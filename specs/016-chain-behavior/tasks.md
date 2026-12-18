---

description: "Task list for chain behavior (016)"
---

# Tasks: Lo que dice el recorrido de una cadena — dominios, bucles por cookie y acortadores por su comportamiento

**Input**: Design documents from `/specs/016-chain-behavior/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUIDOS. El Principio VI exige pruebas primero en el núcleo: escribe cada prueba,
comprueba que falla y solo entonces implementa. Las pruebas de Redirect Inspector y de Smart Check que
ya existen pasan sin modificarse, salvo las que comparan la cadena entera y ganan el campo `domains`.

**Organization**: una fase por historia, que es también una etapa de entrega: US1 = etapa A (R4, P1),
US2 = etapa B (R6, P2), US3 = etapa C (R3, P3). Cada una se publica sola, con su MINOR del contrato.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (ficheros distintos, sin dependencias pendientes)
- **[Story]**: historia de usuario a la que pertenece (US1–US3)
- Cada descripción incluye la ruta exacta del fichero

## Path Conventions

Es el monorepo de las features 001–015 (ver [plan.md](./plan.md), «Source Code»). Las rutas son
relativas a la raíz del repositorio. Los identificadores de tarea son de esta feature: `T001` aquí no
es el de otra; cuando se cita otra se escribe «001/T*nnn*».

Los identificadores son definitivos. Si más adelante hace falta una tarea nueva, lleva sufijo de letra
(`T012a`) y no se renumera nada (`CLAUDE.md`).

**Red**: las pruebas automáticas no salen a internet. El núcleo usa el `fetchHop` falso (`server()`) de
`packages/core/tests/unit/inspect.test.ts`; el adaptador, el servidor local de
`apps/api/tests/integration/inspect.test.ts`. Solo T039 y T054 tocan sitios reales, y ninguna anotación
de `validation/` lleva datos personales (regla 5 del proyecto).

**Versiones** (research R8; si otra feature toma una antes, la siguiente MINOR libre):

| Etapa | Contrato `/v1` | Catálogo de reglas |
|---|---|---|
| A (US1) | 1.19.0 → **1.20.0** | sin cambio |
| B (US2) | → **1.21.0** | 1.12.0 → **1.13.0** |
| C (US3) | → **1.22.0** | → **1.14.0** |

**Privacidad (FR-013)**: del `Set-Cookie` solo se mira que la cabecera existe. Su nombre y su valor no
se leen, no se guardan, no se registran, no se devuelven y no se envían en ninguna petición.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: dónde se registra lo que se comprueba a mano.

- [x] T001 Crear `specs/016-chain-behavior/validation/` con `cookie-loops.md` (bucles por cookie reales
  que se encuentren: fecha, dominio y respuesta de `/v1/inspect`) y `shortener-like.md` (los dos
  conjuntos de SC-004: acortadores no listados y enlaces legítimos con redirección, con columnas fecha,
  enlace, marca sí/no y motivo si falla), cada uno con sus apartados vacíos y la nota de que no se
  anota ningún enlace con datos personales

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: nada bloquea a las tres historias a la vez. Cada etapa trae sus propios tipos, su contrato
y sus textos, para poder publicarse sola (plan, «Delivery Order»).

- [x] T002 Ejecutar `pnpm lint && pnpm typecheck && pnpm boundaries && pnpm test` antes de empezar y
  anotar en `specs/016-chain-behavior/validation/quality-gates.md` (nuevo) que todo está en verde, o qué
  falla ya y no es de esta feature

**Checkpoint**: punto de partida en verde y registrado.

---

## Phase 3: User Story 1 - Cuántos sitios recorre el enlace (Priority: P1) 🎯 MVP — etapa A

**Goal**: toda cadena devuelve `domains`, el número de dominios registrables distintos de sus saltos;
Redirect Inspector y Smart Check lo muestran cuando es 2 o más, sin cambiar el nivel.

**Independent Test**: un `fetchHop` falso con la cadena `a.example` → `b.example` → `www.b.example` →
`c.example` da `domains: 3` en `/v1/inspect` y en `destination.domains` de `/v1/check`, y el mismo nivel
de Smart Check que antes.

### Tests for User Story 1 ⚠️

> Escríbelas primero y comprueba que fallan antes de implementar.

- [x] T010 [P] [US1] Pruebas del núcleo en `packages/core/tests/unit/inspect.test.ts`:
  - la cadena del escenario 1 de la US1 → `domains: 3`;
  - `example.com` → `www.example.com/inicio` → `domains: 1` (escenario 3);
  - `a` → `b` → `a` con rutas distintas, sin bucle → `domains: 2` (Edge Cases);
  - un salto con IP (`http://192.0.2.10/`) cuenta por su host;
  - cadena que termina en `blocked`, `loop`, `timeout` y `max-hops` → cuenta los saltos recorridos,
    el bloqueado incluido (escenario 4);
  - invariantes de [data-model.md](./data-model.md): «`1 ≤ domains ≤ hops.length`» y, sin vueltas a un
    dominio anterior, `domains` es 1 más el número de saltos con `domain-change`
- [x] T011 [P] [US1] Corpus de SC-001 en `packages/core/tests/unit/inspect-domains-corpus.test.ts`: al
  menos 20 cadenas sintéticas (subdominios, IP, `http`→`https`, vueltas, sufijos públicos de dos
  niveles como `example.co.uk`), cada una con su recuento esperado escrito a mano; el 100 % coincide
- [x] T012 [P] [US1] Prueba en `packages/core/tests/unit/check/full.test.ts`: en fase 2,
  `destination.domains` es el `domains` de la cadena, y el nivel y las condiciones son los mismos con
  `domains` 1 o 5 (FR-003)
- [x] T013 [P] [US1] Prueba de contrato en `apps/api/tests/contract/inspect.test.ts`: la respuesta de
  `/v1/inspect` lleva `domains` entero ≥ 1 y valida contra `openapi.json`; lo mismo para la cadena de
  `/v1/headers` y para `destination.domains` de `/v1/check`
- [x] T014 [P] [US1] e2e en `apps/web/tests/e2e/inspect.spec.ts` y `apps/web/tests/e2e/check.spec.ts`
  con resultados simulados (`apps/web/tests/e2e/tool-results.ts`): con `domains: 3`, Redirect Inspector
  muestra `ui.inspect.domains` junto al resumen y Smart Check `ui.check.domains` en «Dónde termina»;
  con `domains: 1`, ninguno de los dos; un resultado sin `domains` (guardado antes de la etapa) se pinta
  sin error y sin la línea (FR-033); en `/es/`, `/en/` y `/de/`; axe sin infracciones nuevas

### Implementation for User Story 1

- [x] T015 [US1] Añadir `domains: number` a `RedirectChain` en `packages/core/src/tools/inspect/types.ts`
  y calcularlo en `done()` de `packages/core/src/tools/inspect/logic.ts` como el número de valores
  distintos de `siteOf(hop.url)` sobre `hops` (research R2) (T010 y T011 en verde)
- [x] T016 [US1] Añadir `domains: number` a `destination` en `packages/core/src/tools/check/types.ts` y
  rellenarlo en `packages/core/src/tools/check/full.ts` con `chain.domains` (T012 en verde)
- [x] T017 [P] [US1] Contrato: `domains: z.number().int().min(1)` en `RedirectChain` de
  `packages/contracts/src/v1/inspect.ts` y en `destination` de `packages/contracts/src/v1/check.ts`; en
  `packages/contracts/src/openapi.ts`, versión **1.20.0** y la frase de `info.description` («La 1.20.0
  añade, de forma compatible, `domains` a la cadena de redirecciones y al destino de Smart Check»);
  regenerar `packages/contracts/openapi.json` (T013 en verde)
  Además, `specs/001-mvp-url-toolkit/contracts/openapi.yaml` exige `domains` en `RedirectChain` (el
  arnés de contrato valida contra él), y la instantánea de
  `apps/api/tests/contract/anonymous-unchanged.test.ts` gana la clave.
- [x] T018 [US1] Regenerar el SDK con `pnpm --filter @urlkit/sdk generate` (`packages/sdk/src/generated/`,
  sin tocarlo a mano)
- [x] T019 [P] [US1] Textos `ui.inspect.domains` y `ui.check.domains`, con el parámetro `{count}` y el
  sentido de [chain-contract.md](./contracts/chain-contract.md), en `packages/i18n/src/es.json`,
  `packages/i18n/src/en.json` y `packages/i18n/src/de.json` (de-CH, «ss» y nunca «ß»)
- [x] T020 [US1] En `apps/web/src/results/InspectResult.vue`, la línea `ui.inspect.domains` junto al
  resumen cuando `result.domains >= 2`; en `apps/web/src/results/CheckResult.vue`, `ui.check.domains` en
  «Dónde termina» cuando `destination.domains >= 2`. Los dos tratan `domains` ausente como «no se
  muestra» (FR-033) (T014 en verde)
- [x] T021 [P] [US1] Añadir las claves alemanas de T019 a la lista de revisión de
  `specs/014-swiss-german-ui/validation/translation-review.md` (014/T040), en una fila «016, etapa A»
- [x] T022 [US1] Puertas de calidad de la etapa (quickstart, «Puertas de calidad») y la comprobación
  de la etapa A del [quickstart](./quickstart.md); resultado en
  `specs/016-chain-behavior/validation/quality-gates.md`
  Hecho el 2026-12-17: todo en verde (3177 pruebas, 470 e2e, `size` bien); `lhci` queda para T060.

**Checkpoint**: etapa A completa y publicable sola.

---

## Phase 4: User Story 2 - El sitio exige cookies, no está roto (Priority: P2) — etapa B

**Goal**: un bucle en el que alguna respuesta fijó una cookie termina con `stopReason: "cookie-loop"`,
`final: null` y `inspect.cookie-loop` en el último salto; Smart Check da «incompleto». Ningún dato de
la cookie sale del núcleo.

**Independent Test**: un `fetchHop` falso que responde `302` a sí mismo con `Set-Cookie: s=1` da
`cookie-loop` en `/v1/inspect` y nivel `incomplete` con el motivo `chain-cookie-loop` en `/v1/check`; sin
`Set-Cookie`, `loop` y amarillo, como hoy.

### Tests for User Story 2 ⚠️

> Escríbelas primero y comprueba que fallan antes de implementar.

- [x] T023 [P] [US2] Pruebas del núcleo en `packages/core/tests/unit/inspect.test.ts`:
  - `A` responde `302` a `A` con `Set-Cookie` → `stopReason: "cookie-loop"`, `final: null`, último salto
    con `error: { code: "inspect.cookie-loop" }` (escenario 1);
  - `A → B → A` con la cookie en la respuesta de `B` → `cookie-loop` (escenario 2);
  - `A → B → A` sin cookie → `loop`, con el `final` de hoy (escenario 3);
  - `X` fija una cookie y lleva a `A → B → A` sin cookie → `loop` (escenario 4);
  - nombre de cabecera en mayúsculas (`Set-Cookie`, `SET-COOKIE`) y valor vacío → cuenta (Edge Cases);
  - un bucle que se corta por el máximo de saltos antes de repetirse → `max-hops`, como hoy;
  - en ningún caso aparece el nombre ni el valor de la cookie en el resultado
    (`JSON.stringify(result)` no contiene el valor de prueba)
- [x] T024 [P] [US2] Pruebas en `packages/core/tests/unit/check/full.test.ts`: `stopReason: "cookie-loop"`
  da la condición `chain-cookie-loop`, efecto `incomplete`, apartado `destination`, nunca «sin señales»;
  con una señal roja de reputación en un salto anterior, manda el rojo
- [x] T025 [P] [US2] Prueba en `packages/core/tests/unit/security-review.test.ts`: con
  `stopReason: "cookie-loop"`, la parte `redirects` es `incomplete` con `inspect.cookie-loop`
- [x] T026 [P] [US2] Prueba de integración en `apps/api/tests/integration/inspect.test.ts` contra el
  servidor local: una ruta que responde `302` a sí misma con `Set-Cookie` → `/v1/inspect` da
  `cookie-loop` con el catálogo real cargado; otra sin cookie → `loop` (SC-003)
  Hecho con `inspect()`, el cliente HTTP real y el catálogo real, como el resto del fichero; la ruta
  `/v1/inspect` completa la recorre T027.
- [x] T027 [P] [US2] Prueba de privacidad en `apps/api/tests/integration/cookie-privacy.test.ts` (nueva):
  la misma ruta con un nombre y un valor de cookie inconfundibles; ni el cuerpo de la respuesta de
  `/v1/inspect`, `/v1/security` y `/v1/check` ni lo que escribe el registro de la API contienen ese
  nombre ni ese valor; y la segunda petición del bucle no lleva cabecera `Cookie` (FR-013, SC-003)
  `/v1/check` da amarillo con este servidor (IP local por `http`); la prueba exige el motivo
  `chain-cookie-loop`, no el nivel.
- [x] T028 [P] [US2] Añadir al conjunto de referencia de Smart Check
  `apps/api/tests/fixtures/check/reference.json` un caso de fase 2 con bucle por cookie, nivel esperado
  `incomplete` y motivo `chain-cookie-loop`; comprobar que `apps/api/tests/unit/check-reference.test.ts`
  lo ejecuta y que el resto de casos mantiene su nivel (SC-005)
- [x] T029 [P] [US2] Pruebas del catálogo: `packages/rules/tests/` valida `levels.json` con la fila nueva
  contra `packages/rules/schema/criteria.schema.json`, y la versión y el *lock* cuadran
  (`packages/rules/tests/version.test.ts`)
- [x] T030 [P] [US2] e2e en `apps/web/tests/e2e/inspect.spec.ts` y `apps/web/tests/e2e/check.spec.ts` con
  resultados simulados: Redirect Inspector muestra `ui.inspect.stop.cookie-loop`, nunca «las
  redirecciones forman un bucle»; Smart Check muestra el título `ui.check.title.cookie-loop` y la
  última dirección; en los tres idiomas; axe sin infracciones nuevas

### Implementation for User Story 2

- [x] T031 [P] [US2] Añadir los códigos `inspect.cookie-loop` y `check.reason.chain-cookie-loop` (sin
  parámetros) a `packages/core/src/codes.ts`, junto a los de su grupo
- [x] T032 [US2] En `packages/core/src/tools/inspect/types.ts`, `'cookie-loop'` en `StopReason`; en
  `packages/core/src/tools/inspect/logic.ts`, `seen` pasa a `Map<string, number>` (clave → índice del
  primer salto que la pidió), un `boolean[]` local con «alguna cabecera `set-cookie`, sin distinguir
  mayúsculas, sea cual sea su valor» por salto, y al detectar el bucle: si alguna respuesta entre el
  índice guardado y el salto actual, ambos incluidos, fijó una cookie, el último salto lleva
  `error: { code: 'inspect.cookie-loop' }` y la cadena termina con `done('cookie-loop', null)`; si no,
  `done('loop', url)` como hoy. El valor de la cabecera no se lee (research R5) (T023 en verde)
- [x] T033 [US2] `'cookie-loop'` en `ChainCondition` de `packages/core/src/tools/check/types.ts` y en
  `chainConditions` de `packages/core/src/tools/check/full.ts`, en lugar de caer en `network` (T024 en
  verde)
- [x] T034 [US2] En `packages/core/src/tools/security/index.ts`, `cookie-loop` entra en la lista de
  motivos que dejan la parte `redirects` `incomplete` con el `error` del último salto (T025 en verde)
- [x] T035 [P] [US2] Catálogo: la fila `{ "id": "chain-cookie-loop", "when": { "chain": "cookie-loop" },
  "effect": "incomplete", "item": "destination", "tool": "inspect", "phase": 2 }` en
  `packages/rules/data/check/levels.json`, junto a `chain-loop`; `cookie-loop` en el `enum` de `chain`
  de `packages/rules/schema/criteria.schema.json`; `packages/rules/package.json` a **1.13.0** y
  `packages/rules/catalog.lock.json` regenerado; actualizar las pruebas que fijan la versión del
  catálogo (`apps/api/tests/contract/reputation.test.ts`) (T028 y T029 en verde)
- [x] T036 [P] [US2] Contrato: `'cookie-loop'` en `StopReasonSchema` de `packages/contracts/src/v1/common.ts`
  con el comentario de su versión; `packages/contracts/src/openapi.ts` a **1.21.0** con su frase en
  `info.description`; `packages/contracts/openapi.json` y el SDK regenerados
  (`pnpm --filter @urlkit/sdk generate`) (T026 en verde)
  Además, `cookie-loop` en `StopReason` de los `openapi.yaml` diseñados de la 001 y la 002, contra
  los que valida el arnés.
- [x] T037 [P] [US2] Textos `inspect.cookie-loop`, `check.reason.chain-cookie-loop`,
  `ui.inspect.stop.cookie-loop` y `ui.check.title.cookie-loop` en `packages/i18n/src/es.json`,
  `packages/i18n/src/en.json` y `packages/i18n/src/de.json`, con el sentido de
  [chain-contract.md](./contracts/chain-contract.md) y sin «seguro», «fiable» ni sus equivalentes; las
  claves alemanas, a `specs/014-swiss-german-ui/validation/translation-review.md` en una fila «016,
  etapa B»
- [x] T038 [US2] En `apps/web/src/results/CheckResult.vue`, `cookie-loop` usa `ui.check.title.cookie-loop`
  en el mapa de motivo → título y muestra la última dirección como los demás fines incompletos;
  `apps/web/src/results/InspectResult.vue` y `apps/web/src/results/HeadersResult.vue` ya pintan
  `ui.inspect.stop.${stopReason}` y solo necesitan el texto (T027 y T030 en verde)
- [x] T039 [US2] Comprobación real (quickstart, etapa B): buscar sitios públicos que fijan una cookie y
  redirigen a sí mismos (por ejemplo, comprobaciones de cookies de tiendas o de prensa) y anotar en
  `specs/016-chain-behavior/validation/cookie-loops.md` el dominio, la fecha y el resultado de
  `/v1/inspect`; si no se encuentra ninguno, anotarlo así
  Hecho el 2026-12-17 sobre 85 sitios: un solo `cookie-loop` (`www.chase.com`), por script y no `3xx`;
  ningún bucle `302` real. Decidido el mismo día: solo cuentan los bucles de saltos HTTP (`3xx` y
  `Refresh`); FR-010 y research R5 precisados, con sus pruebas en `inspect.test.ts`.
- [x] T040 [US2] Puertas de calidad de la etapa y su resultado en
  `specs/016-chain-behavior/validation/quality-gates.md`
  Hecho el 2026-12-17: todo en verde (3193 pruebas, 474 e2e, `size` bien); `lhci` queda para T060.

**Checkpoint**: etapa B completa y publicable sola: un sitio que exige cookies ya no aparece como un
bucle.

---

## Phase 5: User Story 3 - Un acortador que la lista no conoce (Priority: P3) — etapa C

> **Retirada el 2026-12-17** (decisión de la persona). Se implementó entera, con las puertas en verde,
> pero T054 no cumplió SC-004: la marca salía en 30 de 35 acortadores no listados (86 %) y también en
> 19 de 29 enlaces legítimos (66 %), casi todos cambios de dominio que conservan la ruta
> (`twitter.com/nasa` → `x.com/nasa`), y ningún ajuste de las constantes los separa
> (`validation/shortener-like.md`). Se quitó su código y la 016 sale con las etapas A y B; T041–T053 y
> T055 quedan sin marcar porque su resultado ya no está en el árbol. Volver a R3 exige otra señal y una
> spec nueva.

**Goal**: un salto que es una redirección HTTP a otro dominio, desde un host que no está en la lista y
con una ruta corta, lleva la marca `shortener-like`; Smart Check lo muestra como información en
«destino oculto», sin cambiar el nivel.

**Independent Test**: un `fetchHop` falso con `https://go.tienda-ejemplo.com/xk2` → `301` a
`https://www.tienda.example/producto` marca el primer salto; `https://example.com/tienda` → `301` a
`https://shop.example.com/` no lo marca.

### Tests for User Story 3 ⚠️

> Escríbelas primero y comprueba que fallan antes de implementar.

- [ ] T041 [P] [US3] Pruebas de la ruta corta en `packages/core/tests/unit/shortener-like.test.ts`
  (nuevo), con las reglas de research R6: «1 o 2 segmentos no vacíos, nunca la raíz»; «como mucho 24
  caracteres sin la barra inicial, sin contar la consulta ni el fragmento»; «ningún segmento contiene un
  punto»; «ningún segmento es una etiqueta de idioma o región (de 2 a 3 letras y un sufijo opcional de 2
  a 4)». Casos que sí: `/3xAmPlE`, `/2p8k4zfx`, `/oferta`, `/r/abc`, `/5215512345678`, `/xk2?utm_source=x`.
  Casos que no: `/`, `/a/b/c`, `/index.html`, `/es`, `/en-us`, `/pt-BR`, una ruta de 25 caracteres. Una
  prueba fija los valores de las constantes, como `TOKEN_ENTROPY` en la 012
- [ ] T042 [P] [US3] Pruebas del núcleo en `packages/core/tests/unit/inspect.test.ts`, con un catálogo
  sintético que tenga `shorteners` (regla 2):
  - salto `301`, `302`, `303`, `307` y `308` desde un host no listado con ruta corta a otro dominio
    registrable → `flags` con `domain-change` y `shortener-like` (escenario 1);
  - el mismo salto desde un host listado (también con `www.` delante) → sin la marca (escenario 3);
  - mismo dominio registrable, ruta larga o raíz → sin la marca (escenario 4);
  - `meta-refresh`, `refresh-header`, `javascript` e `interstitial` → sin la marca (escenario 5);
  - un acortador no listado a mitad de la cadena, tras uno listado → marcado (FR-021);
  - sin `catalog.shorteners` → la lista no excluye ningún host
- [ ] T043 [P] [US3] Pruebas en `packages/core/tests/unit/check/full.test.ts`: con un salto
  `shortener-like`, la condición `shortener-like`, efecto `info`, apartado `hidden-destination`; el nivel
  es el mismo que sin la marca (FR-023)
- [ ] T044 [P] [US3] Añadir al conjunto de referencia `apps/api/tests/fixtures/check/reference.json` un
  caso de fase 2 con un salto `shortener-like`, con el mismo nivel que sin la marca y el motivo
  `shortener-like` entre la información; el resto de casos mantiene su nivel (SC-005)
- [ ] T045 [P] [US3] Prueba de contrato en `apps/api/tests/contract/inspect.test.ts`: `flags` acepta
  `shortener-like` y valida contra `openapi.json`
- [ ] T046 [P] [US3] e2e en `apps/web/tests/e2e/inspect.spec.ts` y `apps/web/tests/e2e/check.spec.ts` con
  resultados simulados: el salto marcado muestra `ui.inspect.flag.shortener-like`; Smart Check muestra
  `check.reason.shortener-like` en «destino oculto»; en los tres idiomas; axe sin infracciones nuevas

### Implementation for User Story 3

- [ ] T047 [P] [US3] Crear `packages/core/src/tools/inspect/shortener-like.ts` con las constantes con
  nombre (segmentos máximos 2, longitud máxima 24, la expresión de la etiqueta de idioma) y
  `isShortPath(url): boolean`, puro: sin red, sin reloj, sin textos (T041 en verde)
- [ ] T048 [US3] En `packages/core/src/tools/inspect/types.ts`, `'shortener-like'` en `HopFlag`; en
  `packages/core/src/tools/inspect/logic.ts`, la marca se añade tras `flagsFor` cuando el salto es
  `permanent` o `temporary`, lleva `domain-change`, su host no está en `catalog.shorteners` con la
  normalización de `isShortener` (sin `www.`) e `isShortPath` lo acepta (research R6) (T042 en verde)
- [ ] T049 [P] [US3] Añadir el código `check.reason.shortener-like` (sin parámetros) a
  `packages/core/src/codes.ts`
- [ ] T050 [US3] `'shortener-like'` en `ChainCondition` de `packages/core/src/tools/check/types.ts` y en
  `chainConditions` de `packages/core/src/tools/check/full.ts`, cuando algún salto lleva la marca (T043
  en verde)
- [ ] T051 [P] [US3] Catálogo: la fila `{ "id": "shortener-like", "when": { "chain": "shortener-like" },
  "effect": "info", "item": "hidden-destination", "tool": "inspect", "phase": 2 }` en
  `packages/rules/data/check/levels.json`, junto a `shortener`; `shortener-like` en el `enum` de `chain`
  de `packages/rules/schema/criteria.schema.json`; `packages/rules/package.json` a **1.14.0**, *lock*
  regenerado y las pruebas que fijan la versión actualizadas (T044 en verde)
- [ ] T052 [P] [US3] Contrato: `'shortener-like'` en el `enum` de `flags` de
  `packages/contracts/src/v1/inspect.ts`; `packages/contracts/src/openapi.ts` a **1.22.0** con su frase;
  `openapi.json` y el SDK regenerados (T045 en verde)
- [ ] T053 [P] [US3] Textos `check.reason.shortener-like` y `ui.inspect.flag.shortener-like` en
  `packages/i18n/src/es.json`, `en.json` y `de.json`: dicen que el salto **se comporta** como un
  acortador, nunca que **es** uno ni que el enlace sea dañino (FR-024); las claves alemanas, a
  `specs/014-swiss-german-ui/validation/translation-review.md` en una fila «016, etapa C». La web ya
  pinta `ui.inspect.flag.${flag}` en `apps/web/src/results/InspectResult.vue` y los motivos en
  `CheckResult.vue` (T046 en verde)
- [x] T054 [US3] SC-004 (quickstart, etapa C), antes de publicar la etapa: con la API local, al menos 30
  acortadores reales que **no** están en `packages/rules/data/inspect/shorteners.json` (de marca o
  autoalojados) y al menos 100 enlaces legítimos con redirección a otro dominio (de marca, de idioma, de
  inicio de sesión), cada uno con su resultado en `specs/016-chain-behavior/validation/shortener-like.md`.
  Objetivo: la marca en al menos el 80 % de los primeros y como mucho en el 5 % de los segundos. Si no
  se cumple, ajustar las constantes de T047 con la medida registrada y repetir; si ningún ajuste lo
  cumple, volver a la spec antes de publicar
  **Medido el 2026-12-17 y no se cumple**: 30 de 35 acortadores (86 %), pero 19 de 29 enlaces legítimos
  (66 %), casi todos cambios de dominio que conservan la ruta (`twitter.com/nasa` → `x.com/nasa`). Ningún
  ajuste de las constantes lo arregla: hay que volver a la spec (`validation/shortener-like.md`).
- [ ] T055 [US3] Puertas de calidad de la etapa y su resultado en
  `specs/016-chain-behavior/validation/quality-gates.md`

**Checkpoint**: etapa C completa: un acortador fuera de la lista se reconoce al seguirlo.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T056 [P] Comprobar que los lotes, el historial y los informes aceptan `domains` y `cookie-loop` sin
  columna nueva en el CSV (`ROW_COLUMNS` de `apps/api/src/reports/rows.ts` no
  cambia, ni `URLkit-Report-Format`), con un caso de `cookie-loop` en `apps/api/tests/unit/reports/rows.test.ts`
- [x] T057 [P] SC-002: repetir la medida de tiempos de la fase 2 de Smart Check de 011 SC-002 en local
  (`node apps/api/scripts/reference-check.ts --timing … --only check`) con las etapas A y B activas y
  anotarla en `specs/016-chain-behavior/validation/quality-gates.md`; debe seguir en su presupuesto
- [x] T058 [P] `packages/i18n/tests/check-wording.test.ts` y `packages/i18n/tests/parity.test.ts` en
  verde con todos los textos nuevos
- [x] T059 [P] En `docs/compendio-acortadores-redirecciones.md` (013 FR-005): las filas de cobertura de
  1.3, 1.4, 3.4 y 3.5 dicen lo que hace ahora el producto, y el anexo A marca R4 y R6 como hechas,
  con la etapa y la versión de cada una, y R3 como medida y descartada, con las cifras de
  `validation/shortener-like.md`
- [x] T060 Ejecutar el [quickstart](./quickstart.md) completo, con `pnpm lhci` además; todo en verde, o
  el fallo aceptado de `/es/account/sign-in/` descrito en `CLAUDE.md`
- [x] T061 Actualizar el estado de la 016 en `CLAUDE.md` («Estado actual»: implementada en local, qué
  queda) y en `README.md` (hoja de ruta)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (fase 1)** y **Foundational (fase 2)**: sin dependencias; T002 va antes de tocar código.
- **US1 (fase 3)**, **US2 (fase 4)** y **US3 (fase 5)**: no dependen funcionalmente entre sí, pero
  **comparten ficheros** (`logic.ts`, `types.ts`, `codes.ts`, `full.ts`, `levels.json`, el contrato, los
  catálogos de `i18n` y las páginas de resultados) y cada una sube la versión del contrato: se hacen en
  orden, A → B → C.
- **Polish (fase 6)**: T056–T058 al terminar la última etapa que entre en la entrega; T059–T061 al final.

### Within Each User Story

- Las pruebas primero, en rojo; después los tipos y los datos; después la lógica; después la web.
- US1: T015 antes de T016; T017 antes de T018; T020 necesita T019.
- US2: T032 necesita T031; T033 y T034 necesitan T032; T038 necesita T037.
- US3: T048 necesita T047; T050 necesita T048 y T049; T054 necesita la etapa entera funcionando contra
  la red (API arrancada).

### Parallel Opportunities

- US1: T010–T014 en paralelo; después T017, T019 y T021.
- US2: T023–T030 en paralelo; después T031, T035, T036 y T037.
- US3: T041–T046 en paralelo; después T047, T049, T051, T052 y T053.
- Polish: T056–T059 en paralelo.

---

## Parallel Example: User Story 2

```text
# Las pruebas de US2, juntas:
T023 packages/core/tests/unit/inspect.test.ts
T024 packages/core/tests/unit/check/full.test.ts
T025 packages/core/tests/unit/security-review.test.ts
T026 apps/api/tests/integration/inspect.test.ts
T027 apps/api/tests/integration/cookie-privacy.test.ts
T028 apps/api/tests/fixtures/check/reference.json
T029 packages/rules/tests/
T030 apps/web/tests/e2e/{inspect,check}.spec.ts

# Después, lo que no se pisa:
T031 codes.ts · T035 levels.json + criteria.schema.json · T036 contrato · T037 es/en/de.json
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Fase 1 y fase 2.
2. US1 completa (etapa A).
3. **Parar y validar**: toda cadena dice cuántos sitios recorre, sin cambiar ningún nivel. Es el primer
   lanzamiento posible.

### Incremental Delivery

1. Etapa A → publicar.
2. Etapa B → publicar: corrige un mensaje que hoy engaña sobre sitios legítimos.
3. Etapa C → solo cuando T054 cumpla SC-004 → publicar. **Retirada el 2026-12-17**: T054 no lo
   cumplió.
4. Polish: compendio, medidas y estado.

### Notes

- Ninguna tarea commitea: la persona agrupa los cambios (`CLAUDE.md`, «Reglas de operación»).
- Ninguna cookie se guarda, se envía ni se devuelve, y su valor no se lee (FR-013).
- La lista de acortadores no se amplía con lo que marque R3: añadir un host a
  `packages/rules/data/inspect/shorteners.json` sigue siendo una decisión revisada por una persona.
