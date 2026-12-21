# Research: El seguimiento dentro del fragmento

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Date**: 2026-12-20

Cada decisión con su razón y lo que se descartó. Lo que se lee del código es de `main` en `93cd90c`.

## R1. Cómo se reconoce un fragmento con forma de consulta

**Decisión**: una función pura del núcleo, `fragmentParams(fragment)`, devuelve la lista de parámetros
o `null`. Devuelve `null` si el fragmento es `null` o vacío, si empieza por `/` o por `!`, si contiene
`:~:`, o si alguna parte separada por `&` no tiene `=` o tiene el nombre vacío. Si no, parte el
fragmento con el mismo `parseQuery` de la consulta (`packages/core/src/url/parse.ts`), que da
`name` decodificado y `rawName`/`rawValue` tal como vienen.

**Razón**: FR-001 es una regla de forma, sin catálogo, y tiene que dar lo mismo en las tres
herramientas. Reutilizar `parseQuery` garantiza que un nombre se decodifica igual en la consulta y en
el fragmento (`+`, `%xx`), y conservar `rawName`/`rawValue` permite devolver lo que queda sin
normalizarlo (FR-011).

**Alternativas descartadas**:

- **Aceptar partes sin `=`** (como hace `parseQuery` en la consulta, donde `?a&b=1` es válido): un
  fragmento `#seccion&utm_source=x` dejaría de ser un ancla. La spec prefiere no tocar lo dudoso.
- **Leer la consulta de una ruta de aplicación** (`#/ruta?utm_source=x`): queda fuera por la spec.
- **Quitar solo la parte anterior a `:~:`**: la directiva se puede combinar con un ancla y con otras
  directivas, y partirla obliga a reproducir su sintaxis. Con `:~:` el fragmento entero se conserva.

## R2. Dónde se quita: `cleanParams`, no un paso aparte

**Decisión**: `cleanParams` (`packages/core/src/tools/clean/clean.ts`) filtra los parámetros del
fragmento con el mismo predicado que la consulta: `matchParamRule(name, registrableDomain, catalog)`,
la misma comprobación de modo y la misma lista `keep`. Cada elemento quitado lleva
`location: 'fragment'`, y los de la consulta, `location: 'query'`. Al serializar, `parts.fragment` es
lo que queda unido con `&` con su texto original, o `null` si se quitó todo y algo se quitó.

**Razón**: una sola implementación para las dos partes (Principio VII). La vista previa de `max`
(`maxPreview`) sale sola, porque `clean()` ya llama a `cleanParams` en los dos modos.

**Alternativas descartadas**: un segundo recorrido tras `cleanParams`, que duplicaría el filtro y la
vista previa.

## R3. Las reglas por sitio de `max` no tocan el fragmento

**Decisión**: las reglas de `domains/` (forma canónica de la ruta y `query: "drop"`) siguen mirando
solo la ruta y la consulta. Las reglas de parámetros acotadas a dominios o en modo `max` (las de
`tracking-params.json`, como `tracking.affiliate-networks`) sí valen en el fragmento, porque pasan
por `matchParamRule`.

**Razón**: una regla `drop` dice qué consulta necesita una página de producto, no qué hace su
fragmento. Si borrara también el fragmento, quitaría anclas y parámetros sin catalogar, que es lo que
FR-013 prohíbe. La spec, en «Edge Cases», distingue lo mismo.

## R4. Conservar un elemento: por nombre, en las dos partes

**Decisión**: `keep` sigue siendo una lista de nombres, sin cambios en la petición. Conservar
`utm_source` lo conserva en la consulta y en el fragmento, y cada uno vuelve a su sitio porque nunca
se quitó.

**Razón**: hoy ya es por nombre (dos `utm_source` en la consulta se conservan juntos), y la web
(`CleanResult.vue`) emite `toggle-keep` con el nombre. Cambiarlo a «por posición» cambiaría el
contrato de la petición y la interfaz para un caso raro: el mismo nombre en las dos partes.

**Precisión de la spec**: FR-012 dice «uno a uno». Se cumple por nombre, como en la consulta; la nota
va en FR-012.

## R5. Contrato: `RemovedItem.location`

**Decisión**: `RemovedItem` gana `location: 'query' | 'fragment'`, **opcional**, presente solo en los
elementos `kind: 'param'`. Contrato `/v1` 1.23.0 (MINOR).

**Razón**: un campo opcional nuevo es compatible hacia atrás (FR-042); un cliente que no lo conoce ve
lo mismo que hoy. Un valor nuevo de `kind` (`fragment-param`) habría sido más corto, pero rompe a los
clientes que hacen `switch` sobre `kind`, y `ui.clean.kind.*` tiene un texto por valor.

**Alternativas descartadas**: `kind: 'fragment-param'`, por lo anterior; un campo obligatorio, que
rompería las respuestas guardadas en el historial, validadas con el esquema (007).

## R6. Explain URL: partes del fragmento

**Decisión**: con un fragmento con forma de consulta, Explain URL añade, después de la parte
`fragment` de siempre, una parte por parámetro con `component: 'fragment-param'`. Uno del catálogo
lleva `explain.part.param.tracking` con su plataforma, como en la consulta; el resto, el código nuevo
`explain.part.fragment.param`: «{name}: parámetro que lee la página; no se envía al servidor.». Si el
fragmento es de un enlace encubierto (`explain.part.fragment.cloaked`), no se parte.

**Razón**: `component` es un `string` libre en el contrato (`ExplanationSchema`), así que no cambia el
esquema. `explain.part.param.functional` no sirve para el fragmento, porque dice que lo usa «el sitio»
y el servidor nunca lo ve.

## R7. URL Diff: `ignoreTracking` en el fragmento

**Decisión**: con `ignoreTracking`, `side()` (`packages/core/src/tools/diff/index.ts`) quita del
fragmento los parámetros del catálogo, y el componente `fragment` se compara con lo que queda,
reconstruido con su texto original. Si no queda nada, el fragmento cuenta como ausente.

**Razón**: así dos enlaces que solo difieren en el seguimiento del fragmento son equivalentes
(SC-005), con la misma regla que ya filtra la consulta.

## R8. Smart Check y el resto

**Decisión**: sin cambios de código. La fase 1 usa el resultado de `clean()` en modo `safe`
(`check/local.ts`), así que lo quitado del fragmento entra en `tracking.removed` y en `cleaned`. El
seguimiento no está en `levels.json`, así que el nivel no cambia (FR-040). Los informes cuentan
`clean_removed`, que es un número (`apps/api/src/reports/rows.ts`); sus columnas no cambian.

## R9. Los conjuntos de SC-001 y SC-002

**Decisión**:

- **SC-001**: `apps/api/tests/fixtures/clean/fragment-tracking.json`, con al menos 30 URLs, cada una
  con su salida esperada y su procedencia: reales cuando se encuentren, y si no, con la forma que
  documenta cada herramienta (las `utm_*` en el fragmento de Google Analytics, `#xtor=` de AT
  Internet / Piano). Se marca cuál es cuál.
- **SC-002**: `apps/api/tests/fixtures/clean/fragment-legit.json`, con al menos 100 URLs legítimas
  con fragmento: anclas de documentación, aplicaciones de una sola página (`#/`, `#!/`), fragmentos de
  texto, el enlace compartible del producto (`#u=…`), y respuestas de OAuth 2.0 con el token en el
  fragmento.
- Una prueba, `apps/api/tests/unit/clean-fragment.test.ts`, las recorre con el catálogo real: la
  primera exige el 100 %, la segunda 0 cambios. La de SC-003 reutiliza `explain/legit.json`.

**Razón**: el núcleo se prueba con catálogos sintéticos (regla 2 del proyecto), pero estos criterios
hablan del catálogo real; por eso van en `apps/api`, como `explain-legit.test.ts`.

## R10. Corpus y catálogo

**Decisión**: el catálogo no cambia de versión: ninguna regla nueva ni cambiada. El corpus
(`packages/rules/tests/corpus/urls.json`) gana casos con el fragmento, de `safe` y de `max`.

**Razón**: Principio X: cambia dónde se aplica una regla, que es código del núcleo, no un dato.
