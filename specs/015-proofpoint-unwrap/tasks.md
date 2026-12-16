---

description: "Task list for Proofpoint URL Defense unwrapping (015)"
---

# Tasks: Desenvolver los enlaces de Proofpoint URL Defense

**Input**: Design documents from `/specs/015-proofpoint-unwrap/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUIDOS. El Principio VI exige pruebas primero en el núcleo: escribe cada prueba,
comprueba que falla y solo entonces implementa. Las pruebas de envoltorios que ya existen pasan sin
modificarse: un envoltorio sin `encoding` se comporta como hoy.

**Organization**: por historia de usuario, en orden de prioridad: US1 (Smart Cleaner, P1) y US2
(Explain URL y Smart Check, P2). US2 depende del decodificador y de `readWrapper` de US1, y la spec
las entrega juntas (US2, «Why this priority»), pero cada una se comprueba por separado.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (ficheros distintos, sin dependencias pendientes)
- **[Story]**: historia de usuario a la que pertenece (US1, US2)
- Cada descripción incluye la ruta exacta del fichero

## Path Conventions

Es el monorepo de las features 001–014 (ver [plan.md](./plan.md), «Source Code»). Las rutas son
relativas a la raíz del repositorio. Los identificadores de tarea son de esta feature: `T001` aquí no
es el de otra; cuando se cita otra se escribe «001/T*nnn*».

Los identificadores son definitivos. Si más adelante hace falta una tarea nueva, lleva sufijo de letra
(`T012a`) y no se renumera nada (`CLAUDE.md`).

**Red**: nada de esta feature sale a la red en las pruebas ni en el producto. Solo T002 y T003 leen
sitios públicos, para reunir los enlaces reales, y ninguna traza registra URLs (regla 5 del proyecto).

**Versiones**: contrato `/v1` 1.17.0 → **1.18.0** (T009). Catálogo de reglas → **siguiente MINOR libre**
al publicar (research R4: 1.12.0 si la 1.11.0 sale antes), con T016 y T021.

**Licencia**: ninguna línea del decodificador de Proofpoint ni del *gist* (GPL v3) entra en el
repositorio (research R8). T003 lo ejecuta fuera del repositorio, solo como referencia.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: dónde se registra lo que se comprueba a mano.

- [x] T001 Crear `specs/015-proofpoint-unwrap/validation/real-links.md` con sus apartados vacíos y la
  fecha: «Fuentes», «Enlaces» (tabla: fuente, versión, qué caso cubre, destino esperado),
  «Mal formados», «Lo que deciden» (orden del porcentaje en la v3, tabla de `**X`, `$` final; research
  R1 y R2) y «Casos que no aparecieron». Nota al principio: solo se guardan enlaces cuyo destino es una
  página pública, y de cada fuente solo se anota el dominio y la fecha

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: comprobar el formato con enlaces reales (research R6) y preparar el catálogo, el contrato
y los textos, **sin cambiar ningún resultado**. Todas las pruebas que ya existen siguen en verde.

**⚠️ CRITICAL**: ningún decodificador se implementa antes de T004.

- [x] T002 Reunir al menos 20 enlaces reales de Proofpoint de las tres versiones en fuentes públicas
  (archivos de listas de correo, gestores de incidencias, foros) y anotarlos en
  `specs/015-proofpoint-unwrap/validation/real-links.md`. Tienen que cubrir, entre todos: `*` y `**X`,
  consulta, fragmento, un `%XX` en el destino y caracteres no ASCII (SC-001). Lo que no aparezca va a
  «Casos que no aparecieron». Un enlace cuyo destino no es público no se guarda
  Hecho el 2026-12-15: 30 enlaces (22 de la v3, 6 de la v2 y 2 de la v1) de cinco archivos de listas,
  dos incidencias de GitHub y los ejemplos de la API de Proofpoint. Cubren `*`, consulta, fragmento,  `%XX`, seguimiento y la v3 con una sola barra. El único con texto no ASCII (y `**X`) es un perfil de
  LinkedIn de la incidencia 7 de cardi, que no se guarda: el fichero lleva un caso de la misma forma, y
  las demás tiras `**X` las cubren las pruebas CC0 de cardi.
- [x] T003 Pedir a la persona permiso para descargar el decodificador de Proofpoint
  (`urldecoder.py`, enlazado desde su página de ayuda; nombre, origen y tamaño en la petición). Con
  permiso, guardarlo en un directorio propio del *scratchpad*, nunca en el repositorio, ejecutarlo
  con `python3 -I` sobre los enlaces de T002 y anotar cada destino esperado. Comprobar a mano cada uno
  contra el contexto de su fuente. Sin permiso, el destino esperado sale solo del contexto, y se dice
  No se descargó: 10 destinos tienen copia en claro o son ejemplos de Proofpoint, el resto se lee a la
  vista, y la unidad de `**X` la decide un enlace real con «í» (incidencia 7 de cardi)
  (`validation/real-links.md`, «T003»). Se puede comparar con el script después, si la persona quiere.
- [x] T004 Decidir con T002 y T003 los tres detalles abiertos y anotarlos en «Lo que deciden» de
  `validation/real-links.md`: el orden del porcentaje en la v3, la tabla de `**X` (valor, sin dividir,
  en caracteres) y si todo enlace v3 termina en `$`. Si los enlaces reales contradicen el
  decodificador de Proofpoint, ganan los enlaces: corregir `specs/015-proofpoint-unwrap/research.md`
  (R1 y R2) y, si cambia algo observable, el quickstart  Hecho: porcentaje antes de sustituir, como el script; tabla de `**X` con sus valores, sin dividir,
  pero **en bytes**, porque un enlace real con «í» (incidencia 7 de cardi) contradice al script, que
  cuenta caracteres; **el `$` final no se exige**, porque un archivo de correo lo deja fuera del
  vínculo. Corregidos research R1 y R2, data-model, el caso límite de la spec, Q6 del quickstart, T005,
  T011 y T013.
- [x] T005 Crear `packages/core/tests/fixtures/proofpoint.json` con dos listas: `real` (los ≥ 20 de
  T002, cada uno con `source`, `version`, `input` y `expected`) y `broken` (≥ 10 derivados de los
  reales, cada uno con `input` y `why`: cortado en cada parte antes del `!` de los sustituidos, un sustituido de más, uno de
  menos, base64 inválido, `**X` fuera de la tabla, `u` vacío, `u` ausente, `%` inválido y un destino
  que no es `http(s)`) (SC-001, SC-002)
  Hecho: 30 `real` y 19 `broken`. Los casos de `**X` y de texto no ASCII van en la prueba (T011), porque
  son sintéticos o de cardi.
- [x] T006 [P] Ampliar la rama `kind: "wrapper"` de `packages/rules/schema/rule.schema.json` con
  `match.encoding` (`enum`: `proofpoint-v1`, `proofpoint-v2`, `proofpoint-v3`) y permitir `params`
  vacío **solo** con `encoding: "proofpoint-v3"` (contracts/catalog-data.md). Casos en
  `packages/rules/tests/schema.test.ts`: v3 sin parámetros válido; v1 o un envoltorio sin `encoding`
  con `params: []` inválido; `encoding` desconocido inválido. En rojo antes del cambio
- [x] T007 [P] Añadir `WrapperEncoding` y `encoding?: WrapperEncoding` a `WrapperRule` en
  `packages/core/src/tools/clean/catalog.ts`, exportar la lista de codificaciones que el núcleo sabe
  leer, y compilar el campo en `packages/rules/build/compile.ts`, rechazando una codificación que no
  esté en esa lista. Nada lo usa todavía
- [x] T008 [P] Añadir a `packages/core/src/codes.ts` `explain.part.wrapper-encoded`,
  `explain.signal.wrapper-unreadable`, `check.reason.wrapper-unreadable` y
  `check.item.real-domain.unreadable` (contracts/api-contract.md)
  `check.reason.wrapper-unreadable` va sin `platform`: ninguna condición recibe parámetros salvo
  `finding`, tampoco `check.reason.wrapper` (contracts/api-contract.md, corregido).
- [x] T009 Contrato 1.18.0: `wrapper-unreadable` en `SIGNAL_IDS` de
  `packages/contracts/src/v1/explain.ts` y de `packages/core/src/tools/explain/index.ts` (tras
  `nested-url-fragment`); versión y párrafo de la 1.18.0 en `packages/contracts/src/openapi.ts`
  (texto en contracts/api-contract.md); el valor en el enumerado de `Signal` de
  `specs/001-mvp-url-toolkit/contracts/openapi.yaml`; regenerar `packages/contracts/openapi.json` y
  `packages/sdk/src/generated/openapi.ts` (`pnpm --filter @urlkit/sdk generate`). Ninguna respuesta
  cambia todavía
- [x] T010 [P] Textos de los cuatro códigos en `packages/i18n/src/es.json`, `en.json` y `de.json`
  (propuesta en contracts/api-contract.md; en `de`, «ss» y nunca «ß»), y las cuatro claves `de` en
  `specs/014-swiss-german-ui/validation/translation-review.md`, en una fila «015». La prueba de
  mismas claves y la que impide «seguro» en `check.*` siguen en verde

**Checkpoint**: formato decidido, conjunto real listo, catálogo, contrato y textos preparados; ningún
resultado ha cambiado.

---

## Phase 3: User Story 1 - Limpiar un enlace de Proofpoint (Priority: P1) 🎯 MVP

**Goal**: Smart Cleaner desenvuelve sin red los enlaces de Proofpoint de las tres versiones al destino
exacto, y deja tal como llegó uno que no se puede leer.

**Independent Test**: quickstart Q1–Q8 por `/v1/clean`, y Q1 y Q3 en `/es/clean/` sin ninguna
petición de red.

### Tests for User Story 1 ⚠️

> Escríbelas primero y comprueba que fallan antes de implementar.

- [x] T011 [P] [US1] Crear `packages/core/tests/unit/proofpoint.test.ts` para
  `decodeProofpoint(version, text)`:
  - v1: porcentaje y después entidades HTML (`&amp;` → `&`).
  - v2: `-`→`%` y `_`→`/` antes del porcentaje (`-2D` da `-`, `-5F` da `_`), y entidades HTML.
  - v3: `*`, `**X` con la tabla decidida en T004, la segunda barra que falta tras `esquema:/`, el
    orden del porcentaje de T004, un no ASCII contado en bytes (`mart**Anez` con `w60` da «martínez»),
    una tira que parte un carácter y el ejemplo de la API
    de Proofpoint (`q=a*test` con `Kw` da `q=a+test`).
  - Los cuatro controles de research R2, uno por caso, dan `null`.
  - Todos los `real` de `packages/core/tests/fixtures/proofpoint.json` dan su `expected`, y ningún
    `broken` da otra cosa que `null` (SC-001, SC-002).
- [x] T012 [P] [US1] Ampliar `packages/core/tests/unit/clean.test.ts` con un catálogo sintético que
  tenga las tres reglas de contracts/catalog-data.md más Safe Links:
  - Q1, Q3 y Q4 del quickstart dan su destino, con un elemento `kind: "wrapper"` en `removed` con
    `ruleId` `wrapper.proofpoint-v*`, `name` el host y la plataforma (FR-001, FR-004).
  - El destino pasa después por la limpieza de siempre: `utm_source` sale en Q3 (US1, escenario 1).
  - Safe Links que envuelve Proofpoint, y Proofpoint v3 cuyo destino es un Safe Links, quitan los dos
    envoltorios (US1, escenario 4).
  - Un v3 ilegible con `utm_source` en la consulta del enlace sale **idéntico** a la entrada, con
    `removed` vacío (FR-011).
  - `urldefense.com.example.net` no se desenvuelve (Edge Cases).
  - Un envoltorio sin `encoding` sigue igual que hoy.

### Implementation for User Story 1

- [x] T013 [US1] Implementar `decodeProofpoint(version, text): string | null` en
  `packages/core/src/tools/clean/proofpoint.ts` (data-model, «Decodificador por versión»):  - base64 de URL con `atob` tras pasar `-`/`_` a `+`/`/` y rellenar, sin `Buffer`;
  - `*` y `**X` cuentan bytes (T004); el resultado entero se decodifica al final con
    `new TextDecoder('utf-8', { fatal: true })`;
  - sin red, reloj ni texto (regla 1).
  Hace pasar T011
  `**X` y `*` cuentan bytes, y el conjunto se decodifica como UTF-8 al final (T004). La función recibe
  el enlace entero y saca ella el valor de `u` o el texto desde `/v3/__` (data-model, corregido).
- [x] T014 [US1] Implementar `readWrapper(url, catalog)` en `packages/core/src/tools/clean/wrapper.ts`
  (data-model, «Lectura de un envoltorio»):
  - legible, ilegible o nada;
  - con `encoding`, decodifica el texto de `url.input` (research R3): en v3, desde `/v3/__` hasta el
    final; en v1 y v2, el valor de `u` **sin decodificar** de la consulta;
  - sin `encoding`, la lógica de parámetro en claro que hoy está en `unwrapOnce`, sin cambiar lo que
    acepta;
  - un destino legible es una URL `http(s)` absoluta que `parseUrl` acepta.
- [x] T015 [US1] Hacer que `unwrapOnce` de `packages/core/src/tools/clean/clean.ts` use
  `readWrapper`, y que con un envoltorio ilegible `clean` devuelva la entrada tal como llegó, sin
  quitar parámetros (FR-011, research R5). Hace pasar T012
- [x] T016 [US1] Añadir `wrapper.proofpoint-v1`, `-v2` y `-v3` a `packages/rules/data/wrappers.json`
  (contracts/catalog-data.md). Con ellas:
  - subir la MINOR de `packages/rules/package.json`, regenerar `packages/rules/catalog.lock.json`
    (`node build/compile.ts --lock` en `packages/rules`) y poner la versión en
    `apps/api/tests/contract/reputation.test.ts`;
  - añadir a `packages/rules/tests/corpus/urls.json` los casos `wrapper-proofpoint-v1`, `-v2`, `-v3`
    (con un carácter sustituido) y `wrapper-proofpoint-unreadable`, insertados como texto para no
    reformatear el fichero;
  - `packages/rules/tests/signatures.test.ts` y `corpus.test.ts` en verde.
  Catálogo **1.12.0**, no 1.11.0: esa versión tampoco está publicada, pero irá en su propio commit
  (research R4).
- [x] T017 [P] [US1] En `apps/web/tests/e2e/clean.spec.ts`, pegar Q1 y Q3 en `/es/clean/`: sale el
  destino con «Proofpoint URL Defense» en lo eliminado, y la página no hace ninguna petición al limpiar
  (SC-004)

**Checkpoint**: US1 completa. Smart Cleaner desenvuelve Proofpoint; Explain URL y Smart Check todavía
no hablan de él.

---

## Phase 4: User Story 2 - Saber a dónde lleva antes de abrirlo (Priority: P2)

**Goal**: Explain URL y la fase 1 de Smart Check dicen sin red el destino y su dominio, o que no se
puede leer; la fase 2 y Redirect Inspector siguen el enlace tal como llegó.

**Independent Test**: quickstart Q9–Q13, y los pasos 2–4 de «En la web».

### Tests for User Story 2 ⚠️

- [x] T018 [P] [US2] Crear `packages/core/tests/unit/explain/wrapper.test.ts` con el catálogo sintético
  de T012:
  - Legible, en las tres versiones: una parte `explain.part.wrapper-encoded` con `platform`,
    `destination` y `domain` (FR-005).
  - Ninguna parte ni `evidence` contiene los datos del servicio: ni `d`, `c`, `r`, `m`, `s`, `e` o `k`,
    ni la cola `!…$` de la v3 (FR-010).
  - En v3 no salen partes para la consulta del enlace exterior, ni avisos `payload-*` o `secret-*`
    sobre ella.
  - Ilegible: el aviso `wrapper-unreadable`, `info`, con `{ platform }` (FR-011).
  - Safe Links sigue con `explain.part.param.wrapper-destination`.
- [x] T019 [P] [US2] Ampliar `packages/core/tests/unit/check/local.test.ts`:
  - Legible con destino `example-banco.top`: `wrapped` con ese dominio y las condiciones del destino
    con `where: "destination"` (US2, escenario 1).
  - Ilegible: condición `wrapper-unreadable`, `wrapped` `null` y nivel `pending`.
  - Ilegible: el punto `real-domain` con `check.item.real-domain.unreadable` y nunca `urldefense.com`
    (FR-011).
  - `nested-url` no aparece dos veces.
- [x] T020 [P] [US2] Comprobar que la fase 2 sigue el enlace tal como llegó: en
  `packages/core/tests/unit/check/full.test.ts`, con un `fetchChain` falso, el primer salto pedido es
  Q1 entero y no su destino (US2, escenario 3; FR-006)  Pasó ya antes de implementar nada: la fase 2 siempre siguió la entrada. Queda como guarda.


### Implementation for User Story 2

- [x] T021 [US2] Añadir la fila `wrapper-unreadable` a `packages/rules/data/check/levels.json`, tras
  `wrapper` (data-model, «Filas de la tabla de niveles»), regenerar el *lock*, y comprobar
  `packages/rules/tests/check.test.ts` y `explain.test.ts`
  Adelantada al cerrar US1. Hasta T022–T024, `check-reference.test.ts` falló en «covers every phase-1
  row»; ya pasa.
- [x] T022 [US2] En `packages/core/src/tools/explain/index.ts`, usar `readWrapper`:
  - Legible: la parte `explain.part.wrapper-encoded`, que en v3 cubre todo lo que va tras `/v3/` como
    una sola parte, sin desglosar la consulta del enlace exterior.
  - Los avisos que leen la consulta (`payload-*`, `secret-*`, `encoded-destination`) no miran la cola
    de la v3 ni los datos del servicio.
  - Ilegible: el aviso `wrapper-unreadable`.
  - `domain` como en `realDomainOf` de Smart Check.
  Hace pasar T018
  Para cualquier envoltorio con `encoding`, Explain URL no lista ni lee los parámetros del servicio,
  y en la v3 nada tras la ruta; tampoco da `nested-url`, porque la parte o el aviso ya lo dicen.
- [x] T023 [US2] En `packages/core/src/tools/check/local.ts` y `packages/core/src/tools/check/level.ts`:
  - con el aviso `wrapper-unreadable` del enlace, el punto `real-domain` da
    `check.item.real-domain.unreadable` con `{ platform }`, sin tocar `checkLevel`;
  - un dato más en `ItemFacts` si hace falta.
  Hace pasar T019 y T020
  `realDomain` es `null` con un enlace ilegible, para que la caja del nivel nunca diga
  `urldefense.com`; el punto `real-domain` queda en `not-checked` con su código.
- [x] T024 [US2] Añadir a `apps/api/tests/fixtures/check/reference.json` dos casos: el legible
  engañoso de Q11 y el ilegible de Q12, con su nivel y sus condiciones esperadas (011 SC-003)
- [x] T025 [US2] Pintar la parte nueva en `apps/web/src/results/ExplainResult.vue` y el punto nuevo en
  `apps/web/src/results/CheckResult.vue`, si no salen ya por el código y sus parámetros. Toda URL como
  texto plano (011 FR-050), y el reparto del primer fotograma de `CheckResult.vue` sin tocar (011
  SC-001). Pruebas en `apps/web/tests/e2e/explain.spec.ts` y `check.spec.ts`: Q9, Q11 y Q12 en `/es/`,
  y Q12 en `/en/` y `/de/`, sin petición de red en la fase 1 y con axe sin regresiones  Sin cambios en las vistas: pintan cada parte y cada punto por su código. La caja del nivel de un
  ilegible dice «Sin nombre de sitio» y el punto explica por qué. Pruebas en `check.spec.ts` (Q11, y
  Q12 en `/es/`, `/en/` y `/de/`) y `explain.spec.ts` (Q9), con axe.


**Checkpoint**: US1 y US2 completas.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T026 Comprobar SC-003: `apps/api/tests/unit/explain-legit.test.ts` da las mismas tasas que el
  2026-12-14 y el corpus no cambia de resultado salvo en sus cuatro casos nuevos. Anotarlo en
  `specs/015-proofpoint-unwrap/validation/quality-gates.md`
  Comparando el núcleo del último commit y el actual con el mismo catálogo: solo cambian los cuatro
  casos de Proofpoint del corpus, y `secret-token` sigue en 14 de 219.
- [x] T027 Medir SC-005 con un enlace v3 con sustituidos: Smart Cleaner con el método de la 001 y la
  fase 1 de Smart Check con el de 011/T047. Anotar las cifras en
  `specs/015-proofpoint-unwrap/validation/quality-gates.md`
  p95 entre 85 y 94 ms con el enlace v3 (CPU ×4): dentro de los 100 ms.
- [x] T028 [P] Actualizar `docs/compendio-acortadores-redirecciones.md` (FR-012): la fila de cobertura
  de la técnica 7.2 y la candidata R7, «Hecha» en local, con las tres versiones, los hosts y lo que
  decidieron los enlaces reales
- [x] T029 [P] Actualizar el estado de la 015 en `CLAUDE.md` y en `README.md`: implementada en local,
  la versión del catálogo y la del contrato
- [x] T030 Ejecutar el quickstart completo (Q1–Q13 y «En la web») y anotar cada resultado en
  `specs/015-proofpoint-unwrap/validation/quality-gates.md`
  Los trece escenarios dan lo esperado. El paso 3 encontró la caja «Sitio real» de Explain URL con
  `urldefense.com` en un enlace ilegible (FR-011): corregido en `ExplainResult.vue`, con su e2e.
- [x] T031 Pasar todas las puertas: `pnpm lint`, `pnpm typecheck`, `pnpm boundaries`, `pnpm test`,
  `pnpm test:e2e`, `pnpm build`, `pnpm size` y `pnpm lhci` (si solo falla el FCP de
  `/es/account/sign-in/`, se repite la pasada: decisión del 2026-12-15). Anotar el resultado en
  `validation/quality-gates.md`  Todas en verde el 2026-12-16, Lighthouse a la primera (`validation/quality-gates.md`).


---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: sin dependencias.
- **Foundational (Phase 2)**: depende de Setup.
  - T002 → T003 → T004 → T005, en ese orden.
  - T006–T010 pueden ir en paralelo con ellas.
- **US1 (Phase 3)**: depende de toda la fase 2. T011 necesita T005; T013 necesita T004.
- **US2 (Phase 4)**: depende de US1 (T013–T015: decodificador y `readWrapper`) y de T008–T010.
- **Polish (Phase 5)**: depende de US1 y US2.

### Within Each User Story

- Pruebas primero, en rojo (T011, T012; T018–T020).
- US1: T013 → T014 → T015 → T016; T017 tras T016.
- US2: T021 → T022 → T023 → T024 → T025.

### Parallel Opportunities

- T006, T007, T008 y T010 tocan ficheros distintos.
- T011 y T012; T018, T019 y T020.
- T028 y T029.

---

## Parallel Example: User Story 1

```bash
# Las dos pruebas de US1, a la vez y en rojo:
Task: "T011 proofpoint.test.ts (decodificador, conjunto real y roto)"
Task: "T012 clean.test.ts (desenvolver, anidados, ilegible, host parecido)"
```

## Parallel Example: User Story 2

```bash
Task: "T018 explain/wrapper.test.ts"
Task: "T019 check/local.test.ts"
Task: "T020 check/full.test.ts (la fase 2 sigue el enlace tal como llegó)"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Fase 1 y fase 2. **Parar en T004**: si los enlaces reales contradicen el formato, se corrige la
   investigación antes de escribir código.
2. Fase 3 (US1). Validar con Q1–Q8.
3. US1 sola ya es entregable: Smart Cleaner desenvuelve Proofpoint. Pero Explain URL y Smart Check
   seguirían mostrando `urldefense.com` como sitio, así que la spec entrega las dos historias juntas.

### Incremental Delivery

1. Fases 1–2: base común, sin cambios visibles.
2. US1, y US2 con ella, en el mismo commit lógico o en dos seguidos.
3. Polish, con el quickstart completo y todas las puertas.

---

## Notes

- **No commitear** (`CLAUDE.md`, «Reglas de operación»): el trabajo termina en el árbol de trabajo, con
  la lista de ficheros tocados.
- Los enlaces reales de `proofpoint.json` vienen de fuentes públicas; si alguno resultara llevar a
  algo personal, se quita y se sustituye.
- Si T002 no reúne 20 enlaces reales, se dice en `validation/real-links.md` cuántos hay y qué casos
  faltan. SC-001 no se da por cumplido con enlaces inventados.
