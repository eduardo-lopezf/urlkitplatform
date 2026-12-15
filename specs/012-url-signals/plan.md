# Implementation Plan: Señales nuevas de URL — huecos del catálogo actual

**Branch**: `012-url-signals` | **Date**: 2026-12-11 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/012-url-signals/spec.md`

## Summary

Nueve señales nuevas sobre la forma de una URL, que cierran los huecos que salieron de cruzar las
once señales actuales de Explain URL y los cinco avisos de URL Parser con las ocho técnicas de
ataque del compendio (`docs/compendio-ataques-url.md`). No hay herramienta nueva, ni endpoint, ni
tabla, ni dependencia, ni red: todas se deciden sobre la cadena de la URL, en funciones puras del
núcleo, y aparecen donde ya aparecen las demás.

Tres etapas, entregables por separado ([research R10](./research.md)):

- **Etapa A**, sin datos nuevos: caracteres invisibles que IDNA elimina, la barra invertida como
  señal además del aviso que ya existe, y la URL anidada en el fragmento. Más el motivo del error
  cuando un carácter impide analizar la URL. Es el primer lanzamiento posible. No añade ficheros al
  catálogo, pero sí filas a `levels.json`, así que sube su MINOR (1.9.0, [R10](./research.md)).
- **Etapa B**, con dos listas nuevas en el catálogo (la siguiente MINOR, [R10](./research.md)):
  separadores Unicode engañosos, esquemas de aplicación, y la plataforma compartida como señal propia.
- **Etapa C**, con criterio de interpretación y falsos positivos medidos antes de darle efecto a sus
  señales: destino de redirección codificado, cuatro formas de carga en la consulta, y el token o
  dato personal aparente.

La fase 0 cambió el alcance dos veces, las dos comprobando el código y el analizador en lugar de
confiar en el compendio: **la etapa D no existe** porque Redirect Inspector ya reconoce y sigue el
`meta refresh` y la redirección por script desde la 001 ([R8](./research.md)), y **los caracteres que
rompen el análisis no dan señal** porque `new URL` los rechaza, así que lo que falta ahí es el motivo
del error ([R2](./research.md)).

## Technical Context

**Language/Version**: TypeScript estricto; Node.js ≥ 24, igual que el resto. Sin Python.

**Primary Dependencies**: ninguna nueva. La entropía de [R7](./research.md) es una función de diez
líneas; los puntos de código de [R2](./research.md) y [R3](./research.md) son literales.

**Storage**: ninguno. Sin tablas, sin migraciones, sin caché. Los datos nuevos son dos ficheros del
catálogo de reglas, en la etapa B.

**Testing**:

- Vitest con núcleo primero, una suite por señal, en rojo antes de implementar (Principio VI).
- **Prueba de contrato contra el analizador** para las listas de [R2](./research.md) y
  [R3](./research.md): para cada punto de código, `new URL` debe hacer lo que la lista declara. Es lo
  que impide que una versión de Node cambie UTS46 y lo descubra la persona.
- Pruebas del catálogo (etapa B): esquema, identificadores únicos, *lock*.
- Contrato: `SIGNAL_IDS` de `packages/contracts/src/v1/explain.ts` y el núcleo no pueden divergir.
- Corpus del catálogo y conjunto de referencia de Smart Check, un caso por señal.
- Conjunto de ≥ 200 URLs legítimas para los falsos positivos de la etapa C (SC-005).

**Target Platform**: la misma. Las señales se calculan en el navegador y en la API, con una sola
implementación.

**Project Type**: aplicación web (monorepo existente).

**Performance Goals**:

- La fase 1 de Smart Check sigue por debajo de 100 ms (011 SC-001, aquí SC-006). Las nueve son
  recorridos de una cadena corta; el riesgo no está en el cálculo, está en cargar dos ficheros más de
  catálogo en el navegador (SC-007).
- Cero peticiones de red nuevas (FR-005).

**Constraints**:

- Núcleo puro: sin DOM, sin red, sin reloj, sin textos (Principio I). La consecuencia más importante
  está en [R6](./research.md): el destino interno solo se reconoce en literales de IP y en una lista
  corta de nombres, nunca resolviendo.
- Cada señal con su efecto declarado y su gravedad por etapa (FR-003, FR-008).
- Ninguna señal nueva puede dar rojo (FR-003).
- El valor de un token aparente no se reproduce, no se registra y no se agrega (FR-033, FR-034).

**Scale/Scope**:

- 9 señales en 15 identificadores de `SIGNAL_IDS` (los separadores son dos, las formas de carga
  cuatro y el token aparente tres), 1 motivo de error nuevo, 2 ficheros de catálogo, 0 endpoints, 0
  páginas nuevas. El detalle está en [contracts/signal-codes.md](./contracts/signal-codes.md).
- 2 herramientas tocadas (Explain URL y URL Parser) de doce, más las filas correspondientes de la
  tabla de niveles de Smart Check.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. Herramientas modulares | Ninguna herramienta nueva y ninguna modificada en su responsabilidad: Explain URL gana entradas en su lista de señales y URL Parser un motivo de error. Cada señal es una función pura con su fichero y su suite en `packages/core/src/tools/explain/` | ✅ |
| II. Corrección según estándares | El análisis sigue siendo el de WHATWG, sin reimplementar IDNA ([R2](./research.md)). Lo que el estándar declara inválido se sigue respondiendo como inválido, y esta spec solo mejora el motivo (FR-011). Las dos listas de puntos de código quedan fijadas por una prueba contra el analizador | ✅ |
| III. Minimalismo funcional | Nada nuevo en la interfaz: son elementos más en listas que ya se pintan. Ninguna señal añade un control, una pestaña ni una página | ✅ |
| IV. API-first y SaaS | Sin endpoint nuevo. `SIGNAL_IDS` y `ErrorCode` (`url.invalid-char`) crecen de forma aditiva, que es una MINOR del contrato `/v1` por etapa publicada ([contracts/signal-codes.md](./contracts/signal-codes.md), decidido el 2026-12-13), y el SDK se regenera; `catalogVersion` ya viaja en las respuestas | ✅ |
| V. Privacidad y seguridad | Cero peticiones nuevas (FR-005). Las señales de la etapa C **no** resuelven nombres ([R6](./research.md)). El token aparente no se registra ni se agrega (FR-034), coherente con no registrar URLs nunca | ✅ |
| VI. Calidad con pruebas | Núcleo primero, una suite por señal; prueba de contrato contra el analizador; corpus y conjunto de referencia; umbral de la etapa C decidido con datos y no antes ([R7](./research.md), [R11](./research.md)) | ✅ |
| VII. Simplicidad | Sin dependencia, servicio, tabla ni lenguaje nuevos. La fase 0 **quitó** una etapa entera al descubrir que ya estaba hecha ([R8](./research.md)), y se descartaron el combosquatting, resolver DNS para el destino interno y probar más codificaciones | ✅ |
| VIII. Adaptadores delgados | Todo el trabajo está en el núcleo. Las rutas de `/v1/explain` y `/v1/parse` no se tocan; la web solo pinta un elemento más | ✅ |
| IX. Fronteras explícitas | Sin frontera nueva. La única que se mueve es el contrato de Explain URL, de forma aditiva y con la prueba de divergencia entre el núcleo y `packages/contracts` | ✅ |
| X. Datos declarativos versionados | Etapa A sin ficheros de datos nuevos (los caracteres invisibles son propiedad de Unicode, no política de producto: [R2](./research.md)), pero con filas en `levels.json`, que suben la MINOR (1.9.0); etapa B a la siguiente MINOR, con esquema y *lock*; códigos nuevos, ninguno publicado cambia de significado | ✅ |
| Restricciones (rendimiento, i18n) | `size-limit` vigila el peso de las dos listas nuevas en el navegador (SC-007); textos es/en con la prueba de las mismas claves | ✅ |

**Resultado de la puerta (antes de la fase 0)**: PASA, sin infracciones que justificar.

**Revisión tras la fase 1**: PASA, con dos decisiones que se toman aquí y no en la spec:

- **Qué señales entran en la tabla de niveles de Smart Check y qué señales no**
  ([R12](./research.md), [contracts/signal-codes.md](./contracts/signal-codes.md)). Las de las etapas
  A y B entran, con su apartado existente; las de la etapa C **no entran**, porque los siete
  apartados de Smart Check son lo que una persona necesita para decidir si abre un enlace y una
  secuencia de recorrido de rutas no es eso. Forzarlas obligaría a inventar un apartado nuevo y a
  cambiar un enum del contrato para enseñar a quien recibe un SMS algo que no le sirve. Esto afina
  FR-003 sin contradecir su decisión: «sin efecto» sigue siendo válido, y «no entra en la tabla, con
  su motivo escrito» es su forma más fuerte.
- **El listón de la lista de plataformas compartidas sube** ([R9](./research.md)): hoy sirve para
  atenuar un hallazgo de reputación y pasará a mostrarse sola, así que la etapa B revisa sus
  candidatas con ese criterio y lo registra en `validation/`.

## Project Structure

### Documentation (this feature)

```text
specs/012-url-signals/
├── plan.md              # Este fichero
├── research.md          # Fase 0: R1–R12
├── data-model.md        # Fase 1
├── quickstart.md        # Fase 1
├── contracts/           # Fase 1
│   ├── signal-codes.md  # Códigos, gravedad, efecto y reglas de versionado
│   └── catalog-data.md  # Los dos ficheros nuevos del catálogo
├── spec.md
└── tasks.md             # /speckit-tasks, no lo crea /speckit-plan
```

### Source Code (repository root)

Solo se muestran los ficheros nuevos (`+`) o modificados (`~`), con la etapa entre corchetes.

```text
packages/
├── core/src/
│   ├── codes.ts                          ~ [A,B,C] códigos nuevos
│   ├── url/parse.ts                      ~ [A] motivo del carácter inválido (FR-011)
│   └── tools/
│       ├── explain/
│       │   ├── index.ts                  ~ SIGNAL_IDS y signals() llaman a lo nuevo
│       │   ├── invisible.ts              + [A] cruda vs analizada (R2)
│       │   ├── separators.ts             + [B] lista con efecto (R3)
│       │   ├── schemes.ts                + [B] esquemas de aplicación (R4)
│       │   ├── nested.ts                 + [A] fragmento; [C] base64 y «//» (R5)
│       │   ├── payload.ts                + [C] cuatro formas (R6)
│       │   └── secrets.ts                + [C] JWT, token, correo (R7)
│       └── clean/catalog.ts              ~ [B] RuleCatalog.separators y .appSchemes
├── core/tests/unit/explain/              + una suite por señal, en rojo primero
│   └── parser-contract.test.ts           + [A,B] los puntos de código frente a new URL (R11)
├── rules/
│   ├── data/explain/                     + [B] unicode-separators.json, app-schemes.json
│   ├── data/check/levels.json            ~ [A,B] filas de las señales que entran (R12)
│   ├── schema/criteria.schema.json       ~ [B] dos $defs, como challenges (013)
│   ├── build/compile.ts                  ~ [B] los dos ficheros nuevos
│   ├── tests/explain.test.ts             + [B] esquema, ids, lista frente al analizador
│   └── package.json                      ~ [A] 1.9.0, [B] siguiente MINOR (+ catalog.lock.json)
├── contracts/
│   ├── src/v1/explain.ts                 ~ [A,B,C] SIGNAL_IDS aditivo
│   └── openapi.json                      ~ regenerado
├── i18n/src/{es,en}.json                 ~ textos de cada señal y del motivo de error
└── sdk/src/generated/                    ~ regenerado (pnpm --filter @urlkit/sdk generate)

apps/
├── api/tests/
│   ├── contract/explain.test.ts          ~ las señales nuevas en la respuesta
│   ├── unit/check-reference.test.ts      ~ un caso por señal que entra en la tabla
│   └── fixtures/explain/legit.json       + [C] ≥ 200 URLs legítimas para SC-005
└── web/
    └── tests/e2e/                        ~ explain y parse siguen pasando; sin interfaz nueva

docs/
└── compendio-ataques-url.md              ~ cobertura de cada técnica tocada, y el anexo A (FR-007)
CLAUDE.md                                 ~ estado de la 012 (al cerrar cada etapa)
```

**Structure Decision**: el monorepo no cambia de forma, y la 012 es la primera funcionalidad que no
añade ni una página ni un endpoint.

- Las señales van donde están las demás, en `packages/core/src/tools/explain/`, una por fichero,
  porque `index.ts` ya tiene 264 líneas y nueve señales más dentro lo harían ilegible.
- Los datos nuevos van en `packages/rules/data/explain/`, carpeta nueva al lado de `check/` e
  `inspect/`, siguiendo la convención de `source` y `reviewed` de todos los ficheros del catálogo.
- `pnpm boundaries` no necesita reglas nuevas: nada importa nada que no importara ya.

## Delivery Order

Incrementos utilizables (Principio VII). Cada etapa pasa todas las puertas de calidad por sí sola.

1. **Etapa A** — tres señales y un motivo de error, sin datos y sin decisiones de producto
   pendientes:
   - `invisible.ts`, la barra invertida como señal, el fragmento en `nested.ts`, y el motivo del
     carácter que impide analizar;
   - `SIGNAL_IDS` en el núcleo y en el contrato, códigos y textos es/en, `openapi.json` y SDK;
   - filas en `levels.json` con su efecto, y el catálogo a 1.9.0; un caso por señal en el corpus y
     en el conjunto de referencia;
   - `parser-contract.test.ts` con los puntos de código de R2.
   - Es el **primer lanzamiento posible**.
2. **Etapa B** — las dos listas y la plataforma compartida:
   - revisión de `shared-platforms.json` con el listón nuevo, registrada en `validation/`
     ([R9](./research.md));
   - `unicode-separators.json` y `app-schemes.json` con sus esquemas, el compilador, el *lock* y la
     siguiente MINOR del catálogo;
   - `separators.ts` y `schemes.ts`, con la lista de separadores comprobada contra el analizador;
   - `size-limit` revisado con las listas nuevas cargadas en el navegador.
3. **Etapa C** — las tres interpretaciones, todas `info`:
   - conjunto de ≥ 200 URLs legítimas (`fixtures/explain/legit.json`);
   - `nested.ts` con base64 y `//`, `payload.ts` con las cuatro formas, `secrets.ts` con las tres;
   - medida de los falsos positivos y **decisión** sobre el umbral de entropía y sobre si alguna
     entra en la tabla de niveles (SC-005, hoy «Pendiente de decisión» en la spec).
4. **Cierre** — con cada etapa, no al final: `docs/compendio-ataques-url.md` al día (FR-007) y
   `CLAUDE.md` con el estado.

## Complexity Tracking

Sin infracciones de la constitución que justificar.
