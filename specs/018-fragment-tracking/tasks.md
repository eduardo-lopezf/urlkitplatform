---

description: "Task list for tracking parameters in the fragment (018)"
---

# Tasks: El seguimiento dentro del fragmento

**Input**: Design documents from `/specs/018-fragment-tracking/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUIDOS. El Principio VI exige pruebas primero en el núcleo: escribe cada prueba,
comprueba que falla y solo entonces implementa. Las pruebas de Smart Cleaner, Explain URL y URL Diff
que ya existen pasan sin modificarse (FR-013).

**Organization**: una fase por historia. US1 (P1) quita el seguimiento del fragmento; US2 (P1) es su
condición, no romper los enlaces que usan el fragmento para otra cosa; US3 (P2) lleva lo mismo a
Explain URL y URL Diff. Salen en una sola entrega (plan, «Delivery Order»): US1 no se publica sin US2.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (ficheros distintos, sin dependencias pendientes)
- **[Story]**: historia de usuario a la que pertenece (US1, US2, US3)
- Cada descripción incluye la ruta exacta del fichero

## Path Conventions

Es el monorepo de las features 001–017 (ver [plan.md](./plan.md), «Source Code»). Las rutas son
relativas a la raíz del repositorio. Los identificadores de tarea son de esta feature; cuando se cita
otra se escribe «014/T*nnn*».

Los identificadores son definitivos. Si más adelante hace falta una tarea nueva, lleva sufijo de letra
(`T012a`) y no se renumera nada (`CLAUDE.md`).

**Red**: nada de esta feature hace peticiones (FR-041). Las URLs de los conjuntos se escriben a mano a
partir de fuentes públicas; ninguna prueba sale a internet.

**Versiones** (research R5, R10): contrato `/v1` 1.22.0 → **1.23.0**; el catálogo de reglas **no
cambia** (1.14.0). Si otra feature toma la 1.23.0 antes, la siguiente MINOR libre.

**FR-001, la forma estricta**: un fragmento tiene forma de consulta solo si no está vacío, no empieza
por `/` ni por `!`, no contiene `:~:` y cada parte separada por `&` tiene `=` con un nombre no vacío.
Si no, se conserva entero.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: dónde se registra lo medido y la referencia de «antes» para SC-003.

- [X] T001 Crear `specs/018-fragment-tracking/validation/` con `quality-gates.md` (apartados vacíos
  para las puertas de calidad, SC-003 y el p95 de SC-004) y `fixtures-sources.md` (columnas: conjunto,
  URL o forma, tipo — real o documentada —, fuente pública y fecha), con la nota de que no se anota
  ningún dato personal ni ningún token real
- [X] T002 Antes de tocar el núcleo, guardar la salida actual de `clean()` en `safe` y en `max`, con el
  catálogo real, de cada URL de `apps/api/tests/fixtures/explain/legit.json` en
  `apps/api/tests/fixtures/clean/legit-baseline.json` (`{ url, safe: { output, removed }, max: { output, removed } }`),
  con un script de un solo uso en el scratchpad, no en el repositorio. Es la referencia de SC-003

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: `fragmentParams`, la regla de forma (FR-001) que usan las tres herramientas (research R1).

**⚠️ CRITICAL**: ninguna historia puede empezar hasta que esta fase esté completa.

- [X] T003 Escribir `packages/core/tests/unit/fragment.test.ts` y comprobarla **en rojo**:
  `fragmentParams` devuelve `null` con `null`, `''`, `/carrito?utm_source=x`, `!/perfil`,
  `:~:text=frase`, `utm_source=x:~:text=frase`, `seccion&utm_source=x`, `=x`, `a=1&&b=2` e
  `instalacion`; y devuelve la lista con `utm_source=x&utm_medium=y`, `xtor=RSS-1`, `a=` (valor vacío),
  `a%20b=1` (nombre decodificado `a b`, `rawName` `a%20b`), `a+b=1&c=d;e` (el `;` es parte del valor) y
  `x=1&x=2` (dos entradas, en orden). Cada entrada tiene la forma de `ParsedUrl.query` (`name`,
  `value`, `rawName`, `rawValue`)
- [X] T004 Implementar `fragmentParams(fragment: string | null): QueryParam[] | null` en
  `packages/core/src/url/fragment.ts`, que comprueba FR-001 y parte con `parseQuery` de
  `packages/core/src/url/parse.ts` (research R1), y exportarla donde se exporta `parseQuery`; hace pasar
  T003

**Checkpoint**: `pnpm vitest run packages/core/tests/unit/fragment.test.ts` en verde.

---

## Phase 3: User Story 1 - Limpiar el seguimiento que va en el fragmento (Priority: P1) 🎯 MVP

**Goal**: Smart Cleaner quita del fragmento con forma de consulta los parámetros que el catálogo
quitaría en la consulta, y cada elemento quitado dice dónde estaba (FR-010–FR-012).

**Independent Test**: limpiar en `safe` y en `max` URLs con parámetros catalogados en el fragmento y
comprobar la salida y `removed[].location`.

### Tests for User Story 1 ⚠️

> Escríbelas primero y comprueba que fallan.

- [X] T005 [US1] Añadir a `packages/core/tests/unit/clean.test.ts`, con el catálogo sintético del
  fichero ampliado si hace falta, y comprobar **en rojo**:
  - `https://example.com/articulo#utm_source=x&utm_medium=y` en `safe` da
    `https://example.com/articulo`, sin `#`, y dos elementos `kind: 'param'` con
    `location: 'fragment'`, su `ruleId` y su `reason` (escenario 1);
  - un parámetro global de una sola regla en el fragmento (equivalente sintético de `#xtor=RSS-1`) se
    quita (escenario 2);
  - `https://example.com/?utm_source=a#utm_source=b&seccion=3` da `https://example.com/#seccion=3`,
    con un elemento `location: 'query'` y otro `location: 'fragment'`, en ese orden (escenario 3);
  - lo mismo con `keep: ['utm_source']` no cambia la URL y no quita nada (escenario 4; research R4:
    conservar es por nombre, en las dos partes);
  - un parámetro acotado a un dominio en el fragmento de otro dominio se conserva (escenario 5);
  - lo que se conserva del fragmento mantiene su orden y su texto original (`seccion=%41`, `a+b=1`),
    sin normalizar (FR-011);
  - un parámetro de una regla `max` en el fragmento: se conserva en `safe`, aparece en `maxPreview`, y
    se quita en `max` (edge case «El modo `max`»);
  - una regla de dominio con forma canónica y `query: 'drop'` en `max` reduce la ruta y vacía la
    consulta, pero el fragmento con forma de consulta solo pierde los parámetros catalogados, y uno
    sin forma de consulta se conserva entero (research R3);
  - un envoltorio cuyo destino lleva `#utm_source=x` se desenvuelve y el destino sale sin `#` (edge
    case «Un envoltorio»);
  - los elementos `kind: 'wrapper'` y `kind: 'path'` no llevan `location`

### Implementation for User Story 1

- [X] T006 [US1] Ampliar el tipo `RemovedItem` del núcleo con `location?: 'query' | 'fragment'`
  («Solo en `kind: 'param'`: dónde estaba», data-model) donde se declara el resultado de Smart Cleaner
  en `packages/core/src/tools/clean/`
- [X] T007 [US1] En `cleanParams` de `packages/core/src/tools/clean/clean.ts` (research R2): poner
  `location: 'query'` en lo quitado de la consulta; con `fragmentParams(url.fragment)` distinto de
  `null`, filtrar esos parámetros con el mismo `matchParamRule(name, registrableDomain, catalog)`, la
  misma comprobación de modo y la misma lista `keep`, con `location: 'fragment'`; al serializar,
  `parts.fragment` es lo que queda unido con `&` desde `rawName`/`rawValue`, o `null` si se quitó todo.
  Si no se quitó nada del fragmento, se deja exactamente como estaba (también un `#` vacío). Las reglas
  de dominio de `max` (forma canónica, `query: 'drop'`) no miran el fragmento (research R3). Hace pasar
  T005 sin tocar las pruebas que ya existían
  - *Hecho (2026-12-20)*: una prueba que ya existía sí cambió. La que compara `removed` entero
    («removes tracking params with their reason…») gana `location: 'query'` en sus dos elementos,
    porque desde la 1.23.0 todo parámetro quitado dice dónde estaba (research R5). Ningún otro
    resultado cambia
- [X] T008 [US1] Comprobar que `maxPreview` incluye lo del fragmento sin código propio (sale de la
  segunda llamada a `cleanParams`, research R2) y que `packages/core/src/tools/check/local.ts` no
  necesita cambios (research R8): ejecutar `pnpm --filter @urlkit/core exec vitest run` en verde
- [X] T009 [P] [US1] `RemovedItemSchema` en `packages/contracts/src/v1/clean.ts`: añadir `location`
  opcional, `enum: ['query', 'fragment']`, con la descripción de
  [contracts/clean-contract.md](./contracts/clean-contract.md)
- [X] T010 [US1] Subir `version` a `'1.23.0'` y añadir la frase de la 018 a `info.description` en
  `packages/contracts/src/openapi.ts`; regenerar `packages/contracts/openapi.json` y el SDK
  (`pnpm --filter @urlkit/sdk generate`, que reescribe `packages/sdk/src/generated/`)
- [X] T011 [P] [US1] Añadir `location` a `RemovedItem` en
  `specs/001-mvp-url-toolkit/contracts/openapi.yaml`, igual que en T009, para el arnés de contrato
- [X] T012 [US1] Añadir a `apps/api/tests/contract/clean.test.ts` un caso con
  `https://example.com/?utm_source=a#utm_source=b&seccion=3` que valida la respuesta contra el esquema
  y comprueba los dos `location`; y a `apps/api/tests/contract/history-save.test.ts` (o el fichero que
  valide los resultados de Smart Cleaner guardados) un caso que guarda y lee una respuesta de Smart
  Cleaner **sin** `location`, que sigue siendo válida (data-model, `RemovedItem`)
  - *Hecho (2026-12-20)*: las dos comprobaciones están en `apps/api/tests/contract/clean.test.ts`; la
    del resultado guardado valida con `TOOL_RESULTS.clean`, el esquema con el que el historial (007)
    y los lotes validan lo guardado
- [X] T013 [P] [US1] Añadir `ui.clean.location.fragment` («en el fragmento», «in the fragment», «im
  Fragment») a `packages/i18n/src/es.json`, `en.json` y `de.json` (de-CH, «ss» y nunca «ß»)
- [X] T014 [US1] En `apps/web/src/results/CleanResult.vue`, mostrar la etiqueta
  `ui.clean.location.fragment` junto al nombre de cada elemento con `location === 'fragment'`, en la
  lista interactiva y en la de texto; un elemento sin `location` se muestra como hasta ahora.
  «Conservar» sigue emitiendo `toggle-keep` con el nombre (research R4)
- [X] T015 [US1] Añadir a `apps/web/tests/e2e/clean.spec.ts` un caso con
  `https://example.com/articulo#utm_source=x` en `/es/clean`, `/en/clean` y `/de/clean`: el resultado
  no lleva `#`, la etiqueta del fragmento se ve en el idioma de la página, y marcar «Conservar» devuelve
  `#utm_source=x`; axe sin infracciones nuevas

**Checkpoint**: Smart Cleaner quita el seguimiento del fragmento por la web y por `/v1/clean`.

---

## Phase 4: User Story 2 - No romper los enlaces que usan el fragmento para otra cosa (Priority: P1)

**Goal**: ningún enlace legítimo con fragmento cambia (FR-001, FR-013, SC-002, SC-003).

**Independent Test**: limpiar los conjuntos legítimos y comprobar que ninguna URL cambia.

### Tests for User Story 2 ⚠️

- [X] T016 [US2] Añadir a `packages/core/tests/unit/clean.test.ts` los escenarios 1–6 de la historia
  2, en `safe` y en `max`, cada uno con salida idéntica a la entrada y `removed` vacío:
  `#instalacion`, `#/carrito?utm_source=x`, `#!/perfil`, `#:~:text=frase%20exacta`,
  `#utm_source=x:~:text=frase`, `#seccion&utm_source=x` y
  `#access_token=abc&token_type=bearer&expires_in=3600` (este último con nombres que no están en el
  catálogo sintético). Deben pasar ya con T007; si alguno falla, se corrige T004 o T007, no la prueba

### Implementation for User Story 2

- [X] T017 [P] [US2] Crear `apps/api/tests/fixtures/clean/fragment-legit.json` con **al menos 100**
  URLs legítimas con fragmento (`{ url, kind }`): anclas de documentación, aplicaciones de una sola
  página (`#/`, `#!/`, `#/ruta?utm_source=x`), fragmentos de texto (`#:~:text=`, con y sin otro
  ancla), el enlace compartible del producto (`#u=…`) y respuestas de inicio de sesión con el token en
  el fragmento (OAuth 2.0 implícito, OpenID Connect `id_token`), con tokens inventados. Registrar su
  procedencia en `specs/018-fragment-tracking/validation/fixtures-sources.md`
- [X] T018 [US2] Crear `apps/api/tests/unit/clean-fragment.test.ts` con el catálogo real de
  `@urlkit/rules`: cada URL de `fragment-legit.json`, en `safe` y en `max`, sale idéntica y sin
  elementos con `location: 'fragment'` (SC-002, 0 falsos positivos)
- [X] T019 [US2] Añadir a `apps/api/tests/unit/clean-fragment.test.ts` la comprobación de SC-003: cada
  URL de `apps/api/tests/fixtures/explain/legit.json` da el mismo `output` y `removed` que en
  `apps/api/tests/fixtures/clean/legit-baseline.json` (T002), salvo las que lleven parámetros
  catalogados en el fragmento, que se listan en la prueba una a una y se anotan con su motivo en
  `validation/quality-gates.md`. Si una URL legítima cambia sin deberlo, se ajusta FR-001 en la spec
  antes de seguir (plan, «Delivery Order», paso 5)
- [X] T020 [US2] Añadir a `packages/rules/tests/corpus/urls.json` casos con fragmento: al menos uno
  que se limpia en `safe`, uno de una regla `max` y uno de cada forma que se conserva (ruta `#/`,
  `#!/`, `:~:`, parte sin `=`); `pnpm --filter @urlkit/rules exec vitest run` en verde y la versión del
  catálogo sin cambiar (research R10)

**Checkpoint**: US1 y US2 juntas son entregables: limpian el seguimiento del fragmento sin romper
enlaces.

---

## Phase 5: User Story 3 - Verlo explicado y compararlo (Priority: P2)

**Goal**: Explain URL y URL Diff dicen lo mismo que Smart Cleaner sobre el fragmento (FR-020, FR-030,
SC-005).

**Independent Test**: explicar y comparar URLs con seguimiento en el fragmento.

### Tests for User Story 3 ⚠️

- [X] T021 [P] [US3] Añadir a `packages/core/tests/unit/explain.test.ts` y comprobar **en rojo**:
  `https://example.com/#utm_source=x&seccion=3` da, tras la parte `fragment` de siempre, dos partes
  `component: 'fragment-param'`, una con `explain.part.param.tracking` y la plataforma de la regla y
  otra con `explain.part.fragment.param` y `params: { name: 'seccion' }` (escenario 1); un fragmento
  sin forma de consulta (`#instalacion`, `#/ruta`) no añade partes (escenario 4); un fragmento de
  enlace encubierto (`explain.part.fragment.cloaked`) no se parte (research R6)
- [X] T022 [P] [US3] Añadir a `packages/core/tests/unit/diff.test.ts` y comprobar **en rojo**:
  `https://example.com/#utm_source=a` frente a `https://example.com/#utm_source=b` con
  `ignoreTracking` son equivalentes (escenario 2); sin la opción, la diferencia sale en `fragment`
  (escenario 3); `#utm_source=a&seccion=1` frente a `#seccion=1` con `ignoreTracking` son equivalentes;
  `#utm_source=a` frente a la URL sin `#` con `ignoreTracking` son equivalentes (fragmento vacío =
  ausente, research R7); un fragmento sin forma de consulta se compara como hoy (escenario 4)

### Implementation for User Story 3

- [X] T023 [US3] Añadir el código `explain.part.fragment.param` (`params: { name }`) a
  `packages/core/src/codes.ts`, y su texto a `packages/i18n/src/es.json` («{name}: parámetro que lee
  la página; no se envía al servidor.»), `en.json` y `de.json` (de-CH)
- [X] T024 [US3] En `packages/core/src/tools/explain/index.ts`, tras la parte `fragment` y salvo con
  `explain.part.fragment.cloaked`, añadir una parte `component: 'fragment-param'` por cada entrada de
  `fragmentParams(url.fragment)`, con `matchParamRule` como en la consulta (research R6); hace pasar
  T021
- [X] T025 [US3] En `side()` de `packages/core/src/tools/diff/index.ts`, con `options.ignoreTracking &&
  catalog`, quitar del fragmento los parámetros catalogados y comparar lo que queda reconstruido con su
  texto original, o el fragmento como ausente si no queda nada (research R7); hace pasar T022
- [X] T026 [US3] Añadir a `apps/api/tests/unit/clean-fragment.test.ts` la comprobación de SC-005 sobre
  `fragment-tracking.json` (T027): Explain URL marca con `explain.part.param.tracking` exactamente los
  parámetros del fragmento que Smart Cleaner quita, y URL Diff con `ignoreTracking` da la URL original
  y la limpia como equivalentes
- [X] T027 [P] [US3] Crear `apps/api/tests/fixtures/clean/fragment-tracking.json` con **al menos 30**
  URLs con parámetros catalogados en el fragmento (`{ url, expected, removed: [names], source }`),
  reales o con la forma que documenta cada herramienta (las `utm_*` en el fragmento de Google
  Analytics, `#xtor=` de AT Internet / Piano), marcando cuál es cuál en
  `specs/018-fragment-tracking/validation/fixtures-sources.md`; y en `clean-fragment.test.ts`, que
  Smart Cleaner quita el 100 % de esos parámetros y nada más (SC-001). Puede hacerse en cuanto T007
  esté hecha
- [X] T028 [US3] Añadir a `apps/web/tests/e2e/explain.spec.ts` un caso con
  `https://example.com/#utm_source=x&seccion=3` en es, en y de: el parámetro del fragmento sale como
  seguimiento y `seccion` con el texto nuevo; axe sin infracciones nuevas

**Checkpoint**: las tres historias funcionan y dicen lo mismo sobre el mismo enlace.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T029 [P] Medir SC-004: en `apps/api/tests/unit/clean-fragment.test.ts`, el p95 de `clean()` sobre
  `fragment-tracking.json` y `fragment-legit.json`, con un límite holgado de 100 ms por URL para no
  fallar en CI por ruido; anotar el p95 medido en `validation/quality-gates.md`, sin otros procesos
  midiendo a la vez
- [X] T030 [P] Notas de enmienda de la 018 en `specs/001-mvp-url-toolkit/spec.md`, en FR-010, FR-014,
  FR-041 y FR-051 (con enlace a esta spec), y en `specs/011-smart-check/spec.md` si su FR de la fase 1
  describe lo que quita Smart Cleaner (FR-040)
- [X] T031 [P] Actualizar `docs/compendio-seguimiento-enlaces.md` (FR-043): la fila «El fragmento» de
  la sección 0, la fila «Parámetros en el fragmento» de la técnica 7, la nota de `xtor` en el
  fragmento (fila de AT Internet / Piano y candidata T3), la candidata T4 del anexo A como hecha y la
  frase de §9/anexo A que dice que T4 cambia lo que hace Smart Cleaner
- [X] T032 [P] Añadir los textos alemanes nuevos (`ui.clean.location.fragment`,
  `explain.part.fragment.param`) a `specs/014-swiss-german-ui/validation/translation-review.md`, con
  una fila 018 y la fecha
- [X] T033 [P] Actualizar `CLAUDE.md` (estado de la 018, feature activa de Spec Kit, contrato 1.23.0
  y la fila del compendio de seguimiento: «Queda T4» pasa a decir que salió la 018) y `README.md`
  (el estado de la 018)
- [X] T034 Puertas de calidad: `pnpm lint`, `pnpm typecheck`, `pnpm boundaries`, `pnpm test`,
  `pnpm build`, `pnpm size`, `pnpm test:e2e` y `pnpm lhci` (si solo falla el FCP de
  `/es/account/sign-in/`, se repite la pasada, `CLAUDE.md`); anotar el resultado en
  `specs/018-fragment-tracking/validation/quality-gates.md`
- [X] T035 Ejecutar [quickstart.md](./quickstart.md) entero en local (API y web, es/en/de) y anotar el
  resultado en `validation/quality-gates.md`
- [X] T036 Borrar `apps/api/tests/fixtures/clean/legit-baseline.json` si T019 ya no lo necesita, o
  dejar dicho en `validation/quality-gates.md` por qué se conserva (es la referencia de SC-003)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (fase 1)**: sin dependencias. T002 va **antes** de cualquier cambio en el núcleo.
- **Foundational (fase 2)**: depende de la fase 1; bloquea todas las historias.
- **US1 (fase 3)**: depende de la fase 2.
- **US2 (fase 4)**: depende de T007 (US1); sus pruebas comprueban el mismo filtro.
- **US3 (fase 5)**: depende de la fase 2; T026 y T027 dependen además de T007.
- **Polish (fase 6)**: depende de las tres historias.

### Within Each User Story

- Las pruebas del núcleo, en rojo antes de implementar (T003 → T004, T005 → T007, T021 → T024,
  T022 → T025).
- Contrato (T009–T011) antes de su prueba (T012) y de la web (T014–T015).
- Los textos (T013, T023) antes de la web y de los e2e.

### Parallel Opportunities

- T009, T011 y T013 tocan ficheros distintos y pueden ir a la vez tras T007.
- T017 (conjunto legítimo) y T027 (conjunto de seguimiento) son datos y pueden prepararse en paralelo
  con el código.
- T021 y T022 (pruebas de Explain URL y URL Diff) van a la vez.
- En la fase 6, T030–T033 son documentos distintos.

---

## Parallel Example: User Story 1

```bash
# Tras T007, a la vez:
Task: "T009 RemovedItemSchema.location en packages/contracts/src/v1/clean.ts"
Task: "T011 RemovedItem.location en specs/001-mvp-url-toolkit/contracts/openapi.yaml"
Task: "T013 ui.clean.location.fragment en packages/i18n/src/{es,en,de}.json"
```

## Parallel Example: User Story 3

```bash
Task: "T021 pruebas fragment-param en packages/core/tests/unit/explain.test.ts"
Task: "T022 pruebas ignoreTracking en packages/core/tests/unit/diff.test.ts"
Task: "T027 conjunto apps/api/tests/fixtures/clean/fragment-tracking.json"
```

---

## Implementation Strategy

### MVP

Fases 1–4: `fragmentParams`, Smart Cleaner con `location` y los conjuntos legítimos. US1 sola no es
publicable: sin US2 no se sabe si rompe enlaces.

### Entrega

Una sola entrega con las tres historias (plan, «Delivery Order»): Explain URL tiene que señalar lo que
Smart Cleaner quita (SC-005). El contrato 1.23.0 sale una sola vez.

### Notas

- Sin red, sin registros de URLs (FR-041, regla 5 del proyecto).
- El catálogo no cambia de versión; el corpus sí gana casos.
- El CSV de los informes no cambia: `clean_removed` es un recuento (spec, Assumptions).
- No commitees: la persona agrupa los cambios (`CLAUDE.md`).
