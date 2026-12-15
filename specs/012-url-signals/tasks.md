---

description: "Task list for new URL signals (012)"
---

# Tasks: Señales nuevas de URL — huecos del catálogo actual

**Input**: Design documents from `/specs/012-url-signals/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUIDOS. El Principio VI exige pruebas primero en el núcleo: escribe cada prueba,
comprueba que falla y solo entonces implementa (research R11). Las pruebas de Redirect Inspector no
se tocan (SC-008).

**Organization**: por **etapa**, que es el orden de entrega del plan (Delivery Order) y lo que se
publica por separado: A, B y C. Dentro de cada etapa, cada tarea lleva la historia de usuario a la
que sirve:

| Historia | Señales | Etapa |
|---|---|---|
| US1 — carácter que no se ve (P1) | `invisible-char`, motivo `url.invalid-char` | A |
| US2 — la URL dice una cosa al navegador y otra al filtro (P2) | `backslash` (A), `unicode-separator-*` (B) | A y B |
| US3 — destino escondido en un parámetro (P3) | `nested-url-fragment` (A), `encoded-destination` (C) | A y C |
| US4 — el enlace abre un programa (P4) | `app-scheme` | B |

Tres señales de la spec no tienen historia propia: `shared-platform` (FR-024), las cuatro
`payload-*` (FR-032) y las tres `secret-*` (FR-033). Sus tareas llevan en lugar de la historia el
requisito que cumplen: `[FR-024]`, `[FR-032]`, `[FR-033]`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (ficheros distintos, sin dependencias pendientes)
- **[Story]**: historia de usuario (US1–US4) o requisito (FR-024, FR-032, FR-033)
- Cada descripción incluye la ruta exacta del fichero

## Path Conventions

Es el monorepo de las features 001–014 (ver [plan.md](./plan.md), «Source Code»). Las rutas son
relativas a la raíz del repositorio. Los identificadores de tarea son de esta feature: cuando se cita
otra se escribe «011/T*nnn*».

Los identificadores son definitivos. Si más adelante hace falta una tarea nueva, lleva sufijo de letra
(`T012a`) y no se renumera nada (`CLAUDE.md`).

**Red**: ninguna. Las nueve señales se deciden sobre la cadena de la URL (FR-005) y ninguna prueba
sale a internet.

**Idiomas**: la web tiene tres catálogos desde la 014 (`es`, `en` y `de`), y
`packages/i18n/tests/parity.test.ts` exige las mismas claves en los tres. La spec y el plan, anteriores
a la 014, solo dicen «es/en»: cada texto nuevo va también en `de.json`, en alemán estándar suizo
(«ss», nunca «ß»), y entra en la revisión de 014/T040. La API sigue dando texto solo en `es` y `en`.

**Versiones** (ver «Notas sobre los documentos» al final):

- Contrato `/v1`: cada etapa que se publique sube **una MINOR** (`SIGNAL_IDS` y `ErrorCode` crecen de
  forma aditiva; contracts/signal-codes.md, «Reglas de versionado»). Hoy es 1.14.0.
- Catálogo de reglas: hoy 1.8.1. Cada etapa que añade filas a `levels.json` o ficheros de datos sube
  **la siguiente MINOR libre** (Principio X; contracts/signal-codes.md: «Añadir una fila a
  `levels.json`: MINOR del catálogo»).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: dónde se registra lo que se decide o se mide fuera del código.

- [x] T001 Crear `specs/012-url-signals/validation/` con cuatro ficheros, cada uno con sus apartados
  vacíos y su fecha: `quality-gates.md` (resultado de las puertas por etapa, SC-006 y SC-007),
  `shared-platforms.md` (revisión de la lista con el listón nuevo de research R9), `app-schemes.md`
  (una ficha por esquema candidato: qué es, quién documenta el abuso y por qué importa, FR-023) y
  `false-positives.md` (tasa de falsos positivos de la etapa C, SC-005). Ninguno anota una URL con un
  token o un correo reales
  Hecho el 2026-12-13.
- [x] T002 Crear la carpeta `packages/core/tests/unit/explain/` para las suites por señal (plan,
  «Source Code»); `packages/core/tests/unit/explain.test.ts` sigue donde está y no se modifica salvo
  lo que diga una tarea
  Hecho el 2026-12-13, con `helpers.ts` (catálogo sintético y ayudantes comunes de las suites).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: las dos garantías que el contrato exige antes de añadir ninguna señal. Las dos pasan hoy
en verde con las once señales actuales y se pondrán en rojo en cuanto una señal nueva entre sin su
decisión o sin su entrada en el contrato.

**⚠️ CRITICAL**: ninguna etapa empieza antes de terminar esta fase.

- [x] T003 [P] SC-004: prueba en `packages/rules/tests/check.test.ts` que recorre `SIGNAL_IDS` de
  `@urlkit/core` y exige, para cada identificador `X`, **una** de dos cosas: una fila de
  `data/check/levels.json` con `when.finding === 'explain.signal.X'`, o que `X` figure como exento en
  el `source` de ese fichero. Formato de la exención, fijo para que la prueba lo lea: una frase que
  empieza por «Exentas de la tabla (012 research R12):» seguida de los identificadores entre comillas
  invertidas y del motivo (data-model, `LevelExemption`). Hoy pasa: las once señales tienen fila
  Hecho el 2026-12-13, con dos comprobaciones más: ninguna exención tiene también fila o nombra una
  señal que el núcleo no tiene, y ninguna fila de `explain.signal.*` nombra una señal inexistente.
  Comprobado que falla con una señal sin decisión y con una exención huérfana.
- [x] T004 [P] Prueba en `packages/contracts/tests/codes-parity.test.ts` que exige que `SIGNAL_IDS` de
  `packages/contracts/src/v1/explain.ts` y el de `packages/core/src/tools/explain/index.ts` sean
  iguales, en el mismo orden (contracts/signal-codes.md, «Dónde se comprueba»: hoy no existe). Hoy
  pasa
  Hecho el 2026-12-13. Comprobado que falla con una señal añadida solo en el núcleo.

**Checkpoint**: las dos pruebas en verde; desde aquí, cada señal nueva sin fila o sin contrato las
rompe.

---

## Phase 3: Etapa A — sin datos nuevos 🎯 MVP

**Goal**: tres señales y un motivo de error, sin listas nuevas ni decisiones de producto pendientes.
Es el primer lanzamiento posible (plan, Delivery Order).

**Independent Test**: los escenarios A1–A4 de [quickstart.md](./quickstart.md): un `U+200B` en el
host da `invisible-char`; un `U+202E` da `url.invalid-char`; `https://example.net\@banco.es/acceso`
da la señal `backslash` y el aviso de siempre; `https://example.com/visor#https://example.net/phish`
da `nested-url-fragment`.

### Tests for Etapa A ⚠️

> Escríbelas primero y comprueba que **fallan** antes de implementar.

- [x] T005 [P] [US1] `packages/core/tests/unit/explain/invisible.test.ts`: cada uno de `U+200B`,
  `U+00AD`, `U+2060` y `U+FEFF` dentro del host da `invisible-char` con gravedad
  `caution` y parámetros `codePoint` (`"U+200B"`), `name` (nombre Unicode) y `host` (el host analizado,
  `example.net`); varios caracteres invisibles dan **una** señal por carácter distinto; un tabulador,
  `CR` o `LF` da solo `parse.warning.control-chars` y **ninguna** señal (US1, escenario 3); un host con
  un invisible **y** mezcla de alfabetos da las dos señales (Edge Cases); un invisible en la ruta o la
  consulta no da la señal (FR-010 habla del host)
  Escrita el 2026-12-13, en rojo. Dos cambios frente a esta descripción: **una sola señal por
  URL**, que nombra el primer carácter (varias con el mismo `id` romperían la clave de la lista en
  `ExplainResult.vue` y los motivos de Smart Check); y el caso del tabulador va en la ruta, porque
  dentro del host la entrada se parte en dos URLs (`input.multiple-urls`). `U+200C` y `U+200D` pasaron
  a FR-011 y `U+FEFF` necesita T015a (spec, Clarifications del 2026-12-13).
- [x] T006 [P] [US1] `packages/core/tests/unit/explain/parser-contract.test.ts` (research R2, R11):
  para cada carácter de T005, `new URL` lo elimina del host; para `U+202A`–`U+202E`, `U+2066`–`U+2069`,
  `U+FF0F`, `U+FF20`, `U+200C` y `U+200D` en la autoridad, `new URL` lanza. Si una versión de Node cambia UTS46, falla aquí
  Escrita el 2026-12-13; pasa ya, porque comprueba el analizador y no el producto. Comprobado
  también en Node 24.21.0 (imagen `node:24-alpine`, sin red) con el mismo resultado que en Node 26.
- [x] T007 [P] [US1] Casos de `url.invalid-char` en `packages/core/tests/unit/url-edge.test.ts`:
  `parseUrl('https://example\u202E.net/a')` da `{ ok: false }` con `error.code === 'url.invalid-char'`,
  `error.part === 'host'` y `error.message.params` `{ codePoint: 'U+202E', name: 'RIGHT-TO-LEFT
  OVERRIDE', part: 'host' }`; lo mismo con `U+2066`, `U+FF20`, `U+200C` y `U+200D`; cualquier otra URL inválida
  (`https://exa mple.com`, puerto `99999`) sigue dando `url.invalid` exactamente como hoy (FR-011:
  «`url.invalid` no cambia de significado»)
  Escrita el 2026-12-13, en rojo; el caso de `url.invalid` usa `https://exa<mple.com/`, porque con
  un espacio la entrada se parte en dos URLs.
- [x] T008 [P] [US2] `packages/core/tests/unit/explain/backslash.test.ts`:
  `https://example.net\@banco.es/acceso` da `backslash` con gravedad `caution` y `host: 'example.net'`,
  y `parseUrl` sigue dando `parse.warning.backslash` (FR-012: el aviso no desaparece); una barra
  invertida solo en la ruta (`https://example.net/a\b`) **no** da la señal, porque FR-012 habla de la
  autoridad: la parte cruda entre `//` y el primer `/`, `?` o `#`; un esquema no especial
  (`foo://a\b`) no la da
  Escrita el 2026-12-13, en rojo. Sin el caso del esquema no especial: `foo://a\b/` no es una URL
  válida y no hay nada que explicar. Añade un caso propio: la barra invertida que acorta el host
  (`https://exa\mple.net/` → `exa`).
- [x] T009 [P] [US3] `packages/core/tests/unit/explain/nested.test.ts`:
  `https://example.com/visor#https://example.net/phish` da `nested-url-fragment` con gravedad `info` y
  `nested: 'https://example.net/phish'`; `https://example.com/r?u=https://example.net/` sigue dando
  `nested-url` y **no** `nested-url-fragment`; con URL en la consulta y en el fragmento salen las dos;
  `#/inbox` y `#seccion-2` no dan nada; todos los casos actuales de `nested-url` de
  `packages/core/tests/unit/explain.test.ts` siguen pasando sin tocarlos
  Escrita el 2026-12-13, en rojo.
- [x] T010 [P] SC-001: `packages/core/tests/unit/explain/stage-a.test.ts`, un conjunto de **al menos
  30** URLs construidas con cada carácter y cada forma de la etapa A (los seis invisibles en distintas
  posiciones del host, barras invertidas en la autoridad con y sin `@`, URLs anidadas en el fragmento
  con `http` y `https`), con el 100 % detectado
  Escrita el 2026-12-13, en rojo: 36 URLs, con `U+FEFF` desde la decisión del 2026-12-13.
- [x] T011 [P] SC-003: un caso por señal de la etapa A en `apps/api/tests/fixtures/check/reference.json`
  (011, forma del `$comment`): `invisible-char` y `backslash` con `expectedLevel: 'yellow'` y su id en
  `expectedReasons`; `nested-url-fragment` en `expectedInfo`, sin cambiar el nivel. Comprobar que el
  resto del conjunto sigue igual (Edge Cases: una URL que pase de verde a amarilla es parte de la
  etapa y se registra en el caso)
  Escrita el 2026-12-13, en rojo: `nested-url-fragment` da `pending` y no un nivel propio, como
  `nested-url`.
- [x] T012 [P] `apps/api/tests/contract/explain.test.ts`: una petición con un `U+200B` en el host
  devuelve `invisible-char` en `signals`, validada contra el esquema publicado; una con `U+202E`
  devuelve 400 con el `ToolError` `{ code: 'url.invalid-char', part: 'host' }`, como el caso de
  `url.invalid` de `apps/api/tests/contract/clean.test.ts`
  Escrita el 2026-12-13, en rojo.

### Implementation for Etapa A

- [x] T013 [US1] Códigos nuevos en `packages/core/src/codes.ts`: `explain.signal.invisible-char`,
  `explain.signal.backslash`, `explain.signal.nested-url-fragment`, sus `check.reason.*` (mismo sufijo,
  como `check.reason.nested-url`) y `url.invalid-char`, este último en `CODES` **y** en `ERROR_CODES`
  Hecha el 2026-12-13.
- [x] T014 [US1] `toolError` en `packages/core/src/types.ts` acepta parámetros opcionales para
  `message.params`, sin cambiar ninguna llamada existente
  Hecha el 2026-12-13: `toolError(code, part?, params?)`.
- [x] T015 [US1] `url.invalid-char` en `packages/core/src/url/parse.ts`: cuando `new URL` lanza y el
  texto contiene uno de los caracteres de T006 que impiden analizar (lista literal en código, porque
  es propiedad de Unicode y no política: research R2), devolver `url.invalid-char` con `codePoint`,
  `name` y `part` (la parte que ya calcula `locateInvalidPart`); si no, `url.invalid` como hoy. Hace
  pasar T007
  Hecha el 2026-12-13. La lista también tiene `U+200C` y `U+200D` (spec, Clarifications del
  2026-12-13); `part` es siempre `host`, porque se busca en la autoridad cruda: `locateInvalidPart`
  daba `url` para estos caracteres.
- [x] T015a [US1] FR-011a, corrección de la 001: en `packages/core/src/url/parse.ts`, la detección de
  varias URLs pegadas (`input.multiple-urls`) no corta por `U+FEFF`, con su caso en
  `packages/core/tests/unit/url-edge.test.ts`: `https://exam\uFEFFple.net/acceso` se analiza entera
  como `example.net`, sin `input.multiple-urls`, y dos URLs separadas por un espacio siguen dando el
  aviso
  Hecha el 2026-12-13.
- [x] T016 [P] [US1] `packages/core/src/tools/explain/invisible.ts`: compara la autoridad cruda
  (`splitRaw(input).host`, con el esquema supuesto como hace `ip-host`) con `url.host`, encuentra los
  cuatro caracteres de FR-010 y devuelve **una** señal con el primero, con su nombre Unicode. Hace
  pasar T005 (`U+FEFF`, después de T015a)
  Hecha el 2026-12-13.
- [x] T017 [P] [US3] `packages/core/src/tools/explain/nested.ts`: saca de `index.ts` la detección de
  `nested-url` (la expresión `NESTED` y la búsqueda en ruta y consulta) **sin cambiar su conducta**, y
  añade la búsqueda en `url.fragment` para `nested-url-fragment`. Hace pasar T009
  Hecha el 2026-12-13.
- [x] T018 [US2] Señal `backslash` en `packages/core/src/tools/explain/index.ts`: solo con esquema
  especial y barra invertida en la autoridad cruda (T008); parámetro `host` con `url.host.unicode`
  Hecha el 2026-12-13.
- [x] T019 [US1] `SIGNAL_IDS` y `signals()` en `packages/core/src/tools/explain/index.ts`: insertar
  los tres identificadores junto a la señal con la que se leen mejor (data-model, «Flujo»):
  `backslash` después de `userinfo-deception`, `invisible-char` después de `mixed-scripts` y
  `nested-url-fragment` después de `nested-url`; `signals()` llama a T016, T017 y T018. Gravedades de
  contracts/signal-codes.md: `caution`, `caution` e `info`
  Hecha el 2026-12-13.
- [x] T020 Contrato: los tres identificadores, en el mismo orden, en `SIGNAL_IDS` de
  `packages/contracts/src/v1/explain.ts` (hace pasar T004); versión de `packages/contracts/src/openapi.ts`
  de 1.14.0 a **1.15.0**; ampliar los enums `SignalId` y `ErrorCode` del contrato diseñado en
  `specs/001-mvp-url-toolkit/contracts/openapi.yaml`, que el arnés de `divergence.test.ts` compara
  (como hizo la 013); regenerar con `pnpm build:contracts` y el SDK con
  `pnpm --filter @urlkit/sdk generate` (`src/generated/` no se edita a mano)
  Hecha el 2026-12-13.
- [x] T021 Filas de la etapa A en `packages/rules/data/check/levels.json` (research R12):
  `invisible-char` → `item: "deception"`, `effect: "yellow"`, `tool: "explain"`; `backslash` →
  `deception`, `yellow`, `explain`; `nested-url-fragment` → `hidden-destination`, `info`, `inspect`
  (como `nested-url`); todas con `phase: 1` (data-model, `CheckLevelRule`). En su `source`, la frase de
  exenciones de T003, vacía por ahora o con la lista de la etapa C si se prefiere escribirla ya. Sube
  el catálogo a la siguiente MINOR libre en `packages/rules/package.json` y regenera
  `packages/rules/catalog.lock.json`. Hace pasar T003 y T011
  Hecha el 2026-12-13: catálogo 1.9.0. La frase de exenciones no se escribió todavía: entra con la
  etapa C.
- [x] T022 [P] Textos en `packages/i18n/src/es.json`, `en.json` y `de.json`: los tres
  `explain.signal.*` (con sus parámetros: `invisible-char` dice el carácter, que el navegador lo quita
  y a qué sitio va de verdad, FR-010; `backslash` nombra el host real, FR-012; `nested-url-fragment`
  dice que el fragmento no se envía al servidor y que solo lo lee la página, FR-013), los tres
  `check.reason.*` y `url.invalid-char` (nombra el carácter, FR-011). Ningún texto dice «seguro» ni
  «fiable» ni sus equivalentes (SC-009, `packages/i18n/tests/check-wording.test.ts`). Las claves
  nuevas en alemán, añadidas a la lista de `specs/014-swiss-german-ui/validation/translation-review.md`
  Hecha el 2026-12-13.
- [x] T023 Comprobar que las páginas de Explain URL y URL Parser muestran `url.invalid-char` con su
  carácter: `apps/web/src/lib/i18n.ts` formatea los `params` del `MessageRef`; si alguna isla
  (`apps/web/src/islands/ExplainIsland.vue`, `ParserIsland.vue`) pinta el error solo por su código,
  pasarle el `message` entero. Las señales nuevas no necesitan cambio en
  `apps/web/src/results/ExplainResult.vue`: se pintan como las demás (research R11)
  Comprobado el 2026-12-13: las dos islas ya pasan el `message` entero a `text()`; sin cambios.
- [x] T024 [P] FR-004 y SC-002: en `packages/rules/tests/corpus/urls.json`, un caso por señal de la
  etapa A con su `expected` de limpieza; y en `packages/rules/tests/corpus.test.ts`, una prueba que
  pasa `signals()` con el catálogo real por **todas** las URLs del corpus anteriores a la 012 y exige
  que ninguna gane una señal de la etapa A
  Hecha el 2026-12-13: casos `signal-012-*`; ninguna URL anterior gana una señal de la etapa A.

### Cierre de la etapa A

- [x] T025 [P] FR-007: en `docs/compendio-ataques-url.md`, las filas de cobertura de 3.3 (barra
  invertida), 3.5 (caracteres invisibles) y 2.8 (fragmento) dicen lo que hace ahora el producto, y en
  el anexo A, A2, A5 y A12 pasan a «Hecha»; la cabecera, con la fecha y la versión del catálogo
  Hecha el 2026-12-13: las tres filas dicen «en local»; A2, A5 y A12, «Hecha» en local, sin publicar.
- [x] T026 SC-006 y SC-007: `pnpm build && pnpm size` y `pnpm test:e2e` (la prueba de los 100 ms de la
  fase 1 de Smart Check, 011 SC-001), anotados en `specs/012-url-signals/validation/quality-gates.md`
  Hecha el 2026-12-13: p95 76–83 ms; `pnpm size` en verde (`validation/quality-gates.md`).
- [x] T027 Todas las puertas (`pnpm lint`, `typecheck`, `boundaries`, `test`, `test:e2e`, `build`,
  `size`, `lhci`) en verde, y los escenarios A1–A5 del quickstart; resultado en `quality-gates.md`
  Hecha el 2026-12-13: todas en verde y A1–A5 como dice el quickstart (`validation/quality-gates.md`).
- [x] T028 Estado de la 012 en `CLAUDE.md` («Estado actual») y en `README.md` («Hoja de ruta»): etapa
  A implementada en local; B y C pendientes
  Hecha el 2026-12-13.

**Checkpoint**: etapa A entregable por sí sola.

---

## Phase 4: Etapa B — listas cortas en el catálogo

**Goal**: separadores Unicode engañosos (US2), esquemas de aplicación (US4) y plataforma compartida
como señal propia (FR-024), con dos ficheros nuevos en el catálogo.

**Independent Test**: escenarios B1–B6 de [quickstart.md](./quickstart.md).

### Revisiones previas (deciden qué datos entran)

- [x] T029 [FR-024] Revisar cada entrada de `packages/rules/data/check/shared-platforms.json` con el
  listón nuevo (research R9: se mostrará sola, en URLs sin otro hallazgo) y registrarlo en
  `specs/012-url-signals/validation/shared-platforms.md`. **Si alguna entrada no lo supera, parar y
  preguntar a la persona**: quitarla es MAJOR del catálogo (contracts/catalog-data.md)
  Hecha el 2026-12-13, con decisión de la persona: por dominio entero, la señal salía en 38 de las 282
  URLs del corpus y en inicios de sesión. Se limita a los sitios `publishedAt` (nota 6 de «Notas sobre
  los documentos»); ninguna entrada sale.
- [x] T030 [P] [US4] Fichas de `specs/012-url-signals/validation/app-schemes.md` para `ms-msdt`,
  `search-ms`, `ms-officecmd` e `intent` (research R4) y cualquier otra candidata: qué es, quién
  documenta el abuso, con referencia, y por qué importa (FR-023). Solo entra en la lista lo que tenga
  su ficha completa
  Hecha el 2026-12-13: entran las cuatro, con `opens` como nombre del programa (un nombre propio, para
  que valga en los tres idiomas). Ninguna otra candidata tiene ficha.

### Tests for Etapa B ⚠️

- [x] T031 [P] [US2] Ampliar `packages/core/tests/unit/explain/parser-contract.test.ts` con la tabla
  de research R3: `U+3002`, `U+FF0E` y `U+FF61` se convierten en `.`; `U+2215` y `U+2044` quedan dentro
  de la etiqueta (`banco.es∕acceso` → host `banco.xn--esacceso-zf7d`)
  Hecha el 2026-12-13; pasa ya, porque comprueba el analizador.
- [x] T032 [P] [US2] `packages/core/tests/unit/explain/separators.test.ts`, con un catálogo sintético
  (regla 2 del proyecto): `https://google。com/a` da `unicode-separator-mapped`, `info`, con
  `codePoint`, `looksLike: '.'` y `host: 'google.com'`; `https://banco.es∕acceso` da
  `unicode-separator-absorbed`, `caution`, con `host: 'banco.xn--esacceso-zf7d'` (FR-021); sin la
  lista en el catálogo, ninguna de las dos
  Escrita el 2026-12-13, en rojo; pasa tras T040. El host va en ASCII en los dos efectos: en el
  absorbido es lo que muestra el dominio real.
- [x] T033 [P] [US4] `packages/core/tests/unit/explain/schemes.test.ts`, catálogo sintético:
  `ms-msdt:/id PCWDiagnostic /skip force` da `app-scheme`, `caution`, con `scheme` y `opens`;
  `mailto:`, `tel:`, `sms:` y `geo:` no dan ninguna señal (FR-022); `javascript:` sigue dando solo
  `dangerous-scheme`
  Escrita el 2026-12-13, en rojo; pasa tras T041.
- [x] T034 [P] [FR-024] `packages/core/tests/unit/explain/shared-platform.test.ts`, catálogo sintético
  con una plataforma: una URL de uno de sus sitios `publishedAt` da `shared-platform`, `info`, con
  `platform` (el `name` del sitio) y `domain`; otra URL del mismo dominio registrable no la da, ni una
  plataforma sin `publishedAt`, ni un subdominio de otro sitio que contiene su nombre; `*.` no casa
  con el dominio solo, y gana el prefijo más largo; y en
  `packages/core/tests/unit/check/full.test.ts`, que `listed-domain-shared` sigue funcionando igual
  con la señal presente (FR-025)
  Escrita el 2026-12-13 con `publishedAt` (nota 6), en rojo; pasa tras T042.
- [x] T035 [P] Pruebas del catálogo real en `packages/rules/tests/explain.test.ts`: los dos ficheros
  cumplen su esquema; `codePoint` y `scheme` únicos; `looksLike` es `.`, `/` o `@`; ningún esquema es
  `mailto`, `tel`, `sms` ni `geo` (data-model, `AppScheme`); y **cada separador hace con `new URL` lo
  que declara su `effect`** (contracts/catalog-data.md, «Prueba obligatoria»)
  Escrita el 2026-12-13; pasa tras T037–T039. `reason` de cada esquema no llega al catálogo
  compilado: documenta la entrada para quien revisa.
- [x] T036 [P] SC-003: casos en `apps/api/tests/fixtures/check/reference.json` para
  `unicode-separator-absorbed` y `app-scheme` (`yellow`), y para `unicode-separator-mapped` y
  `shared-platform` (`expectedInfo`, sin cambiar el nivel)
  Hecha el 2026-12-13. Además, cuatro casos de fase 2 que ya existían (`p2-shared-*`) son enlaces de
  Google Docs, Dropbox y Linktree, y ganan `shared-platform` en `expectedInfo`; su nivel no cambia.

### Implementation for Etapa B

- [x] T037 [P] [US2] `packages/rules/data/explain/unicode-separators.json` con los cinco puntos de
  código de contracts/catalog-data.md, campos `codePoint` («`U+XXXX`», único), `looksLike` («un
  carácter ASCII»: `.`, `/` o `@`) y `effect` (`mapped` | `absorbed`), con `source` y `reviewed`
  Hecha el 2026-12-13.
- [x] T038 [P] [US4] `packages/rules/data/explain/app-schemes.json` con las entradas que superaron
  T030, campos `scheme` («texto sin `:`», único), `opens` («texto corto») y `reason` («el caso de abuso
  documentado, con su referencia»), con `source` y `reviewed`
  Hecha el 2026-12-13: las cuatro de T030.
- [x] T039 Esquemas de los dos ficheros como `$defs` de `packages/rules/schema/criteria.schema.json`,
  como se hizo con `challenges` en la 013 (el plan dice «dos esquemas» en `schema/`; ver «Notas sobre
  los documentos»); entradas `explainSeparators` y `explainAppSchemes` en `CRITERIA_FILES` de
  `packages/rules/build/compile.ts`; campos opcionales `separators` y `appSchemes` en `RuleCatalog`
  de `packages/core/src/tools/clean/catalog.ts` (sin ellos, ninguna señal de B). Catálogo a la
  siguiente MINOR libre y `catalog.lock.json` regenerado. Hace pasar T035
  Hecha el 2026-12-13: catálogo 1.10.0.
- [x] T040 [P] [US2] `packages/core/src/tools/explain/separators.ts`: busca en la autoridad cruda los
  puntos de código de `catalog.separators` y devuelve `unicode-separator-mapped` o `-absorbed` según
  su `effect`, con el host analizado. Hace pasar T032
  Hecha el 2026-12-13: `packages/core/src/tools/explain/separators.ts`.
- [x] T041 [P] [US4] `packages/core/src/tools/explain/schemes.ts`: compara `url.scheme` con
  `catalog.appSchemes`. Hace pasar T033
  Hecha el 2026-12-13, en `packages/core/src/tools/explain/platform.ts`, junto con la búsqueda de
  sitios de T042.
- [x] T041a [FR-024] Campo opcional `publishedAt` en `packages/rules/data/check/shared-platforms.json`
  con los sitios de `validation/shared-platforms.md`; su esquema en `checkSharedPlatforms` de
  `packages/rules/schema/criteria.schema.json`; en `packages/rules/build/compile.ts`, que cada `at`
  sea único y su host pertenezca al `domain` de su plataforma; y `publishedAt?` en `SharedPlatform` de
  `packages/core/src/tools/check/types.ts`. Con prueba en `packages/rules/tests/check.test.ts`
  Hecha el 2026-12-13.
- [x] T042 [FR-024] Señal `shared-platform` en `packages/core/src/tools/explain/index.ts`, con el host,
  la ruta y los sitios `publishedAt` de `catalog.check?.sharedPlatforms`, sin tocar `packages/core/src/tools/check/full.ts`
  (FR-025). Hace pasar T034
  Hecha el 2026-12-13: la búsqueda del sitio vive en `platform.ts`; `index.ts` solo emite la señal.
- [x] T043 `SIGNAL_IDS` y `signals()` en `packages/core/src/tools/explain/index.ts` con los cuatro
  identificadores, cada uno junto a su señal afín (data-model, «Flujo»); los mismos en el contrato
  (`packages/contracts/src/v1/explain.ts`, `specs/001-mvp-url-toolkit/contracts/openapi.yaml`),
  contrato a la siguiente MINOR, `pnpm build:contracts` y SDK regenerado
  Hecha el 2026-12-13: contrato 1.16.0.
- [x] T044 Códigos en `packages/core/src/codes.ts` (`explain.signal.*` y `check.reason.*` de los
  cuatro) y filas en `packages/rules/data/check/levels.json` (research R12):
  `unicode-separator-absorbed` → `deception`/`yellow`, `unicode-separator-mapped` → `deception`/`info`,
  `app-scheme` → `deception`/`yellow`, `shared-platform` → `real-domain`/`info`; todas `tool:
  "explain"` y `phase: 1`. Hace pasar T003 y T036
  Hecha el 2026-12-13.
- [x] T045 [P] Textos en `packages/i18n/src/{es,en,de}.json`: `unicode-separator-mapped` dice que el
  navegador lo convierte y que **la URL va al sitio que parece**; `-absorbed`, que no es un separador y
  cuál es el dominio real (FR-021); `app-scheme`, que abre un programa del dispositivo y que lo que
  sigue son sus argumentos; `shared-platform` nombra la plataforma y dice que **no es la sospechosa**,
  sino que no responde de lo que publican terceros, sin afirmar nada del contenido (FR-024). Con sus
  `check.reason.*`, SC-009 y las claves alemanas en la lista de 014/T040
  Hecha el 2026-12-13. `opens` y `platform` son nombres propios, iguales en los tres idiomas.
- [x] T046 [P] FR-004 y SC-002: casos de la etapa B en `packages/rules/tests/corpus/urls.json`, y la
  prueba de T024 ampliada a sus señales (ninguna URL del corpus anterior gana una, salvo
  `shared-platform` en un sitio `publishedAt`, enumeradas una por una: SC-002, corregido el 2026-12-13)
  Hecha el 2026-12-13, con una excepción que FR-004 no prevé: `app-scheme` no tiene caso en el
  corpus, porque todos sus casos son limpiezas y Smart Cleaner rechaza un esquema que no es web
  (`url.unsupported-scheme`). Sus casos están en `reference.json` y en
  `packages/rules/tests/explain.test.ts`. La persona aceptó la excepción el 2026-12-14 (spec, FR-004).

### Cierre de la etapa B

- [x] T047 [P] FR-007: filas de 3.4 (separadores), 3.8 (esquemas) y 1.8 (plataforma compartida) de
  `docs/compendio-ataques-url.md`, y A3, A8 y A11 del anexo A
  Hecha el 2026-12-13.
- [x] T048 SC-007: `pnpm build && pnpm size` con las dos listas nuevas cargadas en el navegador por
  Explain URL y Smart Check, anotado en `quality-gates.md`
  Hecha el 2026-12-13: menos de 1 KB más por página; SC-006 también medido (`quality-gates.md`).
- [x] T049 Todas las puertas en verde y los escenarios B1–B6 del quickstart; estado en `CLAUDE.md` y
  `README.md`
  Hecha el 2026-12-13: todas en verde (`quality-gates.md`), B1–B6 como dice el quickstart.

**Checkpoint**: etapas A y B entregables.

---

## Phase 5: Etapa C — criterio de interpretación

**Goal**: destino codificado (US3), cuatro formas de carga (FR-032) y token o dato personal aparente
(FR-033), todas `info` y **fuera de la tabla de niveles** (research R12).

**Independent Test**: escenarios C1–C4 de [quickstart.md](./quickstart.md).

### Conjunto de falsos positivos (antes que nada)

- [x] T050 SC-005: `apps/api/tests/fixtures/explain/legit.json` con **al menos 200** URLs legítimas y
  variadas (tiendas, prensa, documentos compartidos, aplicaciones de una sola página, enlaces con
  identificadores largos de producto o de sesión inventados). Sin tokens, correos ni datos reales de
  nadie: los valores se inventan con la misma forma (Principio V)
  Hecha el 2026-12-14: 224 URLs (219 legítimas sin señal esperada y 5 casos `expected`), generadas con identificadores inventados con la forma del real.

### Tests for Etapa C ⚠️

- [x] T051 [P] [US3] Ampliar `packages/core/tests/unit/explain/nested.test.ts` (research R5):
  `?u=aHR0cHM6Ly9leGFtcGxlLm5ldC9waGlzaA==` da `encoded-destination`, `info`, con el destino
  decodificado y `encoding: 'base64'`; lo mismo en `base64url` y sin relleno; `?to=//example.net/` lo da
  con `encoding: 'relative'`; `?id=aGVsbG8gd29ybGQ=` no da nada (no decodifica a una URL absoluta
  válida, FR-031); un parámetro ya reconocido como envoltorio del catálogo no lo da
  Hecha el 2026-12-14, en rojo antes de T056.
- [x] T052 [P] [FR-032] `packages/core/tests/unit/explain/payload.test.ts` con los casos de C2 del
  quickstart: `..%2f..%2fetc%2fpasswd` → `payload-traversal`; `%0d%0aSet-Cookie:` → `payload-crlf`;
  `rol=usuario&rol=admin` → `payload-repeated-param` (y `a=1&a=1`, mismo valor, no); `url=http://169.254.169.254/`
  → `payload-internal-target`, también en sus formas decimal, hexadecimal, octal e IPv4 en IPv6 y con
  `localhost` y `metadata.google.internal` (research R6); `url=http://127.0.0.1.nip.io/` **no** da
  nada; una forma de carga dentro de un `?url=` anidado se señala una vez (Edge Cases)
  Hecha el 2026-12-14, en rojo antes de T057. Además: un `%0A` en un texto para compartir no da `payload-crlf` (research R6, precisado).
- [x] T053 [P] [FR-033] `packages/core/tests/unit/explain/secrets.test.ts` con los casos de C3: JWT →
  `secret-jwt`; `correo=alguien%40example.com` → `secret-email`; un valor hexadecimal de 32 caracteres
  → `secret-token`; un ISBN en la ruta no da nada; un parámetro del catálogo de seguimiento o de las
  excepciones funcionales no da `secret-token` (research R7). En todos, `evidence` lleva el nombre del
  parámetro y el principio del valor, **nunca el valor completo** (data-model, «Regla de `evidence`»)
  Hecha el 2026-12-14, en rojo antes de T058. Añadido después el caso del identificador de Teams, que la medida de T055 destapó como falso `secret-email`.
- [x] T054 [P] Caso de privacidad en `apps/api/tests/integration/observability.test.ts`, junto a los
  de la 010 y la 011: una petición a `/v1/explain` con un token y un correo aparentes no deja ni el
  valor ni la señal en las trazas, las métricas ni el servicio de errores (FR-034)
  Hecha el 2026-12-14: trazas, métricas (`safeAttributes`) y servicio de errores (`scrubEvent`).
- [x] T055 SC-005: `apps/api/tests/unit/explain-legit.test.ts` (nombre del quickstart, C4) pasa las
  tres señales de la etapa C por `legit.json` y escribe la tasa de falsos positivos de cada una; la
  prueba solo falla si una señal pasa del umbral que se decida en T062
  Hecha el 2026-12-14. Mientras T062 no se decida, el límite de cada señal es la tasa medida ese día. Comprueba además que los casos `expected` dan su señal y nada más.

### Implementation for Etapa C

- [x] T056 [P] [US3] `encoded-destination` en `packages/core/src/tools/explain/nested.ts`: base64
  estándar y `base64url`, con y sin relleno, y valores que empiezan por `//` seguido de un host válido;
  solo si el resultado es una URL absoluta `http`/`https` válida; cede ante los envoltorios del
  catálogo. Hace pasar T051
  Hecha el 2026-12-14. Un valor que decodifica a una URL no da además `secret-token`.
- [x] T057 [P] [FR-032] `packages/core/src/tools/explain/payload.ts`: las cuatro formas, con la
  normalización de IP que ya existe y la lista corta de nombres de research R6 en código; sin resolver
  nada (Principio I). Hace pasar T052
  Hecha el 2026-12-14 (research R6, precisado al implementar).
- [x] T058 [P] [FR-033] `packages/core/src/tools/explain/secrets.ts`: JWT por estructura (tres partes,
  la primera decodifica a JSON con `alg`), correo por forma, y token genérico con longitud ≥ 24 y
  entropía de Shannon por carácter por encima de un umbral **provisional**, en una constante con su
  comentario (lo fija T062). Hace pasar T053
  Hecha el 2026-12-14, con `TOKEN_ENTROPY = 3.5`, que T062 dejó como definitivo; también mira los parámetros del fragmento (research R7, precisado al implementar).
- [x] T059 `SIGNAL_IDS`, `signals()`, códigos `explain.signal.*` de los ocho identificadores (sin
  `check.reason.*`: no entran en la tabla), contrato a la siguiente MINOR, `openapi.yaml` de la 001,
  `pnpm build:contracts` y SDK, como en T043
  Hecha el 2026-12-14: contrato 1.17.0.
- [x] T060 Exención en el `source` de `packages/rules/data/check/levels.json`: los ocho identificadores
  de la etapa C con el motivo de research R12, en el formato de T003. Hace pasar T003. Si el fichero
  solo cambia en su `source`, no cambia la versión del catálogo
  Hecha el 2026-12-14. El catálogo sigue en 1.10.0; el bloqueo se regeneró.
- [x] T061 [P] Textos de los ocho en `packages/i18n/src/{es,en,de}.json`: describen la forma,
  recomiendan URL Parser para verla decodificada y **no** afirman que haya una vulnerabilidad
  (FR-032); `payload-internal-target` dice que un nombre público que resuelve a una dirección interna
  no se detecta (research R6); los `secret-*` explican dónde queda escrita una URL (historial,
  `Referer`, registros, el chat donde se pegó) sin reproducir el valor (FR-033). SC-009 y las claves
  alemanas en la lista de 014/T040
  Hecha el 2026-12-14; las claves alemanas, en la fila «012, etapa C» de la lista de 014/T040.

### Decisión (no es código)

- [x] T062 Con el resultado de T055, anotar en `specs/012-url-signals/validation/false-positives.md` la
  tasa de cada señal y **preguntar a la persona** el umbral de entropía definitivo de `secret-token`
  y si alguna señal de la etapa C debe cambiar de criterio. Mientras no conteste, la etapa C se
  entrega con el umbral provisional y fuera de la tabla, como ya dice la spec («Pendiente de
  decisión»)
  Hecha el 2026-12-14: la persona mantiene el umbral de 3,5; ningún criterio cambia (`false-positives.md`).

### Cierre de la etapa C

- [x] T063 [P] FR-007: filas de 2.3 (redirección abierta), 4 (carga contra el servidor) y 5.3 (token en
  la URL) de `docs/compendio-ataques-url.md`, y A7, A9 y A10 del anexo A; T6 de
  `docs/compendio-seguimiento-enlaces.md` pasa a «Hecha» por FR-033
  Hecha el 2026-12-14, con la fila 3.6, que también nombraba A9, y la fila «Nombre genérico» del compendio de seguimiento.
- [x] T064 Todas las puertas en verde y los escenarios C1–C4; estado en `CLAUDE.md` y `README.md`
  Hecha el 2026-12-15. `pnpm lhci` falló el 2026-12-14 por el FCP que Lighthouse agrupa bajo `/es/account/sign-in/`. Es el de `/es/account/` y `/es/account/history/`, que sin sesión redirigen a la entrada y rondan los 1000 ms con o sin la 012 (medido sin sus 23 textos, `quality-gates.md`). La pasada completa del 2026-12-15 pasó.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T065 [P] SC-008: confirmar que ningún fichero de `packages/core/tests/unit/inspect.test.ts` ni de
  `apps/api/tests/integration/inspect.test.ts` cambió en toda la feature (`git diff --stat` sobre esas
  rutas)
  Hecha el 2026-12-14: sin cambios en los dos ficheros (`quality-gates.md`, «Polish»).
- [x] T066 [P] Confirmar que lotes, historial e informes aceptan las señales nuevas sin columna nueva
  (`ROW_COLUMNS` de `apps/api/src/reports/rows.ts` y `URLkit-Report-Format` no cambian) y que el
  historial valida un resultado de Explain URL con señales nuevas (`TOOL_RESULTS`)
  Hecha el 2026-12-14, con una prueba nueva en `apps/api/tests/unit/history/service.test.ts`.
- [x] T067 Ejecutar el [quickstart](./quickstart.md) completo y anotarlo en
  `specs/012-url-signals/validation/quality-gates.md`
  Hecha el 2026-12-14, por la API en proceso. A1 del quickstart se corrigió: el tabulador va en la ruta.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (fase 1)**: sin dependencias.
- **Foundational (fase 2)**: depende de la fase 1 y **bloquea todas las etapas**.
- **Etapa A (fase 3)**: depende de la fase 2.
- **Etapa B (fase 4)**: depende de la fase 2. Funcionalmente es independiente de A, pero **comparten
  ficheros** (`index.ts`, `codes.ts`, `levels.json`, los catálogos de `i18n`, el contrato y la versión
  del catálogo): va después de A, no en paralelo. T029 y T030 pueden hacerse antes, mientras se
  implementa A.
- **Etapa C (fase 5)**: depende de la fase 2 y comparte los mismos ficheros: va después de B. T050
  puede prepararse en cualquier momento.
- **Polish (fase 6)**: depende de las etapas que entren en la entrega.

### Within Each Etapa

- Las pruebas primero, en rojo; después códigos y datos; después la lógica; después contrato, textos y
  compendio.
- A: T015 necesita T013 y T014; T019 necesita T016, T017 y T018; T020 va después de T019; T021
  después de T013.
- B: T037 y T038 necesitan T029 y T030; T039 necesita T037 y T038; T040–T042 necesitan T039.
- C: T055 necesita T050 y T056–T058; T062 necesita T055.

### Parallel Opportunities

- Fase 2: T003 y T004.
- Etapa A: T005–T012 juntas; después T016 y T017, y T022 y T024.
- Etapa B: T030–T036 juntas (T029 aparte, porque puede parar la etapa); T037 y T038; T040 y T041.
- Etapa C: T051–T054; T056, T057 y T058; T061.
- Polish: T065 y T066.

---

## Parallel Example: Etapa A

```text
# Las pruebas, juntas:
T005 explain/invisible.test.ts · T006 explain/parser-contract.test.ts · T007 url-edge.test.ts
T008 explain/backslash.test.ts · T009 explain/nested.test.ts · T010 explain/stage-a.test.ts
T011 fixtures/check/reference.json · T012 contract/explain.test.ts

# Después, la lógica que no se pisa:
T016 explain/invisible.ts · T017 explain/nested.ts
```

---

## Implementation Strategy

### MVP First (Etapa A)

1. Fase 1 y fase 2.
2. Etapa A completa.
3. **Parar y validar**: escenarios A1–A5 y todas las puertas. Es el primer lanzamiento posible.

### Incremental Delivery (lo que propone el plan)

1. A → publicar si se quiere (una MINOR del contrato y del catálogo).
2. B, con sus dos revisiones previas (T029, T030) → publicar.
3. C, con su conjunto de falsos positivos primero y la decisión de T062 al final.

Cada etapa vale por sí sola y la C puede posponerse sin dejar nada a medias (spec, Assumptions).
Ninguna se publica mientras `production` no pueda avanzar por la 014 (T040 y T041 de la 014).

### Notes

- Ninguna tarea commitea: la persona agrupa los cambios (`CLAUDE.md`, «Reglas de operación»).
- Ningún texto, fixture ni registro lleva un token, un correo ni una URL reales de nadie.
- Ninguna señal nueva puede dar rojo (FR-003) ni toca la red (FR-005).

### Notas sobre los documentos

Tres puntos en los que los documentos de diseño, anteriores a la 013 y a la 014, no cuadraban entre sí
o con el código. **La persona aprobó las tres resoluciones el 2026-12-13**, y research R10, el plan,
contracts/catalog-data.md y el quickstart ya las recogen:

1. **Versión del catálogo en la etapa A.** research R10 dice que la etapa A no cambia la versión del
   catálogo porque no añade datos, pero añade tres filas a `levels.json`, y contracts/signal-codes.md
   dice que añadir una fila es MINOR. Las tareas siguen al contrato y al Principio X: la etapa A sube
   una MINOR (T021), y la B, la siguiente (T039). La 1.9.0 que el plan reservaba para la B será la
   de la A.
2. **Versión del contrato `/v1`.** El Constitution Check del plan (Principio IV) dice «sin cambio de
   versión de la API», pero contracts/signal-codes.md clasifica añadir a `SIGNAL_IDS` como MINOR, y
   `url.invalid-char` amplía `ErrorCode`, que puede salir en **cualquier** herramienta que analice una
   URL. Las tareas suben una MINOR por etapa (T020, T043, T059).
3. **Esquemas de los ficheros nuevos.** El plan habla de «dos esquemas» en `schema/`; desde la 002 los
   datos que no son reglas se validan como `$defs` de `schema/criteria.schema.json`. T039 sigue la
   convención del código.

**Decidido el 2026-12-13** (hallado al escribir T005, comprobado en Node 24 y 26; spec,
Clarifications del 2026-12-13, y research R2):

4. **`U+200C` y `U+200D` no se eliminan: hacen inválida la URL.** FR-010 y research R2 los ponen
   entre los que IDNA quita, pero `new URL` rechaza las dos (reglas CONTEXTJ de IDNA) entre letras
   latinas. **Pasan a FR-011** (`url.invalid-char`).
5. **`U+FEFF` no llega al analizador.** `new URL` lo quita, pero `parseUrl` parte antes la entrada por
   `\s`, que en JavaScript incluye `U+FEFF`, y analiza `https://exam` con el aviso
   `input.multiple-urls`. **Se corrige** como cambio de la 001 (spec FR-011a, T015a): esa partición
   no corta por `U+FEFF`, y la URL da `invisible-char`.

**Decidido el 2026-12-13**, al revisar T029 (spec, Clarifications; research R9):

6. **La plataforma compartida, solo donde publican terceros.** Por dominio entero, `shared-platform`
   salía en 38 de las 282 URLs del corpus y en el inicio de sesión de Google, Gmail y Outlook. Cada
   plataforma gana el campo opcional `publishedAt` (T041a), y la señal solo sale en esos sitios.
   contracts/catalog-data.md decía «no modificado en su forma»: ahora gana un campo opcional, que es
   MINOR, y ninguna entrada sale de la lista.
