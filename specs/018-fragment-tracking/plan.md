# Implementation Plan: El seguimiento dentro del fragmento

**Branch**: `018-fragment-tracking` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/018-fragment-tracking/spec.md`

## Summary

Una función pura del núcleo, `fragmentParams()`, decide si un fragmento tiene forma de consulta
(FR-001) y lo parte con el mismo `parseQuery` de la consulta ([R1](./research.md)). Smart Cleaner
filtra esos parámetros en `cleanParams` con el mismo predicado, el mismo modo y la misma lista `keep`
que la consulta, y cada elemento quitado dice dónde estaba con el campo nuevo `location`
([R2](./research.md), [R5](./research.md)). Las reglas por sitio de `max` siguen sin tocar el
fragmento ([R3](./research.md)).

- **Explain URL** describe cada parámetro del fragmento con una parte `fragment-param`: los del
  catálogo con su plataforma y el resto con el código nuevo `explain.part.fragment.param`
  ([R6](./research.md)).
- **URL Diff**, con `ignoreTracking`, ignora también los del fragmento ([R7](./research.md)).
- **Smart Check** lo hereda de Smart Cleaner sin cambios de código; su nivel no cambia
  ([R8](./research.md)).

Sin endpoint, tabla, página, dependencia ni petición de red nuevos. Contrato `/v1` 1.23.0 (MINOR); el
catálogo no cambia de versión ([R10](./research.md)).

## Technical Context

**Language/Version**: TypeScript estricto; Node.js ≥ 24. Sin Python.

**Primary Dependencies**: ninguna nueva.

**Storage**: ninguno. Las respuestas guardadas (historial, lotes) llevan `location` desde la entrega;
las anteriores siguen siendo válidas porque el campo es opcional. Sin migración.

**Testing**:

- Vitest, núcleo primero y en rojo antes de implementar (Principio VI):
  `packages/core/tests/unit/clean.test.ts` (FR-001, FR-010–FR-013 y los escenarios de las historias
  1 y 2, con un catálogo sintético), `explain.test.ts` (FR-020) y `diff.test.ts` (FR-030).
- Catálogo real: `apps/api/tests/unit/clean-fragment.test.ts` (nuevo) con los conjuntos de SC-001 y
  SC-002 ([R9](./research.md)); `explain-legit.test.ts` sin cambios para SC-003. Corpus de
  `packages/rules` con casos de fragmento ([R10](./research.md)).
- Contrato: `apps/api/tests/contract/clean.test.ts` (o el que cubra `/v1/clean`) con `location`;
  `openapi.json` y SDK regenerados; `openapi.yaml` de `specs/001` ampliado.
- Historial: una entrada de Smart Cleaner guardada sin `location` sigue siendo válida.
- e2e: `apps/web/tests/e2e/clean.spec.ts` y `explain.spec.ts` con una URL con seguimiento en el
  fragmento, en es, en y de; axe sin regresiones.
- Rendimiento (SC-004): no hay una prueba de tiempos de Smart Cleaner que reutilizar.
  `clean-fragment.test.ts` mide el p95 de `clean()` sobre los dos conjuntos y lo registra en
  `validation/quality-gates.md`; el límite de la prueba es holgado (100 ms por URL) para no fallar en
  CI por ruido.

**Target Platform**: la misma. Todo corre en el navegador (y en la API para `/v1/clean`,
`/v1/explain` y `/v1/diff`, con el mismo núcleo).

**Project Type**: aplicación web (monorepo existente).

**Performance Goals**: partir un fragmento ya analizado es lineal en su longitud; el presupuesto de
100 ms no se nota (SC-004).

**Constraints**:

- Núcleo puro; el catálogo se inyecta (reglas 1 y 2 del proyecto).
- Lo no catalogado se conserva con su texto original (001 FR-013, FR-011).
- Ninguna URL sin fragmento con forma de consulta cambia de resultado (FR-013, SC-002, SC-003).

**Scale/Scope**:

- 1 función nueva del núcleo, 1 campo opcional del contrato, 1 código de mensaje, 1 texto de la web.
- 0 endpoints, 0 páginas, 0 tablas, 0 reglas del catálogo, 0 peticiones.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. Herramientas modulares | Ninguna herramienta nueva. Smart Cleaner, Explain URL y URL Diff comparten `fragmentParams` y `matchParamRule` | ✅ |
| II. Corrección según estándares | El fragmento se lee del analizador WHATWG que ya se usa; la directiva `:~:` es la de WICG Scroll To Text Fragment, y se conserva | ✅ |
| III. Minimalismo funcional | Sin controles nuevos: una etiqueta «en el fragmento» donde ya se listan los elementos quitados | ✅ |
| IV. API-first y SaaS | Ampliación compatible del contrato `/v1` (1.23.0); SDK regenerado | ✅ |
| V. Privacidad y seguridad | Sin red ni registros; la limpieza sigue en el navegador | ✅ |
| VI. Calidad con pruebas | Núcleo primero; conjuntos de verdaderos positivos y de enlaces legítimos con el catálogo real | ✅ |
| VII. Simplicidad | Un solo filtro para consulta y fragmento; reutiliza `parseQuery` y `matchParamRule` | ✅ |
| VIII. Adaptadores delgados | `apps/api/src/routes` no se toca | ✅ |
| IX. Fronteras explícitas | Un campo opcional en `RemovedItem` y un código nuevo, documentados en [contracts/](./contracts/) | ✅ |
| X. Datos declarativos versionados | El catálogo no cambia: cambia dónde se aplica, que es código. El corpus gana casos | ✅ |
| Restricciones (rendimiento, i18n) | Sin coste medible; textos es/en/de en la web y es/en en la API | ✅ |

**Resultado de la puerta (antes de la fase 0)**: PASA, sin infracciones que justificar.

**Revisión tras la fase 1**: PASA. La fase 0 hizo dos precisiones, ninguna contra la spec:

- **Conservar es por nombre**, en las dos partes, como hoy en la consulta ([R4](./research.md)); se
  anota en FR-012.
- **Las reglas por sitio de `max` no miran el fragmento**; las reglas de parámetros acotadas a
  dominios o en `max`, sí ([R3](./research.md)).

## Project Structure

### Documentation (this feature)

```text
specs/018-fragment-tracking/
├── plan.md              # Este fichero
├── research.md          # Fase 0: R1–R10
├── data-model.md        # Fase 1
├── quickstart.md        # Fase 1
├── contracts/
│   └── clean-contract.md   # RemovedItem.location, partes de Explain URL, URL Diff
├── checklists/requirements.md
├── spec.md
└── tasks.md             # /speckit-tasks, no lo crea /speckit-plan
```

### Source Code (repository root)

Solo los ficheros nuevos (`+`) o modificados (`~`).

```text
packages/
├── core/src/
│   ├── url/fragment.ts                   + fragmentParams (R1)
│   ├── tools/clean/clean.ts              ~ filtro del fragmento y location (R2, R5)
│   ├── tools/explain/index.ts            ~ partes fragment-param (R6)
│   ├── tools/diff/index.ts               ~ ignoreTracking en el fragmento (R7)
│   └── codes.ts                          ~ explain.part.fragment.param
├── core/tests/unit/
│   ├── fragment.test.ts                  + FR-001, en rojo primero
│   ├── clean.test.ts                     ~ historias 1 y 2
│   ├── explain.test.ts                   ~ FR-020
│   └── diff.test.ts                      ~ FR-030
├── rules/tests/corpus/urls.json          ~ casos con fragmento (R10)
├── contracts/
│   ├── src/v1/clean.ts                   ~ RemovedItem.location
│   ├── src/openapi.ts                    ~ 1.23.0 e info.description
│   └── openapi.json                      ~ regenerado
├── i18n/src/{es,en,de}.json              ~ explain.part.fragment.param, ui.clean.location.fragment
└── sdk/src/generated/                    ~ regenerado

apps/
├── api/tests/
│   ├── fixtures/clean/fragment-tracking.json   + SC-001 (R9)
│   ├── fixtures/clean/fragment-legit.json      + SC-002 (R9)
│   ├── fixtures/clean/legit-baseline.json      + salida de antes en legit.json, referencia de SC-003
│   ├── unit/clean-fragment.test.ts             + los dos conjuntos con el catálogo real
│   └── contract/                               ~ location frente al esquema
└── web/
    ├── src/results/CleanResult.vue       ~ «en el fragmento» junto al elemento
    └── tests/e2e/{clean,explain}.spec.ts ~ una URL con seguimiento en el fragmento

specs/001-mvp-url-toolkit/contracts/openapi.yaml       ~ RemovedItem.location
specs/001-mvp-url-toolkit/spec.md                       ~ notas de enmienda en FR-010, FR-014, FR-041 y FR-051
docs/compendio-seguimiento-enlaces.md                   ~ sección 0, fila de la técnica 7 y candidata T4 (FR-043)
specs/018-fragment-tracking/validation/                 + quality-gates.md, fixtures-sources.md
specs/014-swiss-german-ui/validation/translation-review.md  ~ los textos alemanes nuevos (T040)
CLAUDE.md, README.md                                    ~ estado de la 018
```

**Structure Decision**: el monorepo no cambia de forma. `fragmentParams` va en `url/`, junto a
`parseQuery`, porque la usan tres herramientas y no es de ninguna. `pnpm boundaries` no necesita
reglas nuevas.

## Delivery Order

Una sola entrega, en este orden, con todas las puertas en verde al final:

1. **Núcleo**: `fragment.test.ts` en rojo, `fragmentParams`; pruebas de `clean.test.ts` en rojo y el
   filtro de `cleanParams` con `location`.
2. **Explain URL y URL Diff**: sus pruebas en rojo y los cambios.
3. **Contrato y textos**: `RemovedItem.location`, 1.23.0, `openapi.json`, `openapi.yaml` de 001, SDK;
   el código y el texto nuevos en es/en/de.
4. **Web**: la etiqueta en `CleanResult.vue`; e2e.
5. **Conjuntos y corpus**: los dos ficheros de SC-001 y SC-002 con su procedencia, la prueba con el
   catálogo real y los casos del corpus. Si un enlace legítimo cambia, se ajusta FR-001 antes de
   seguir, con el caso registrado.
6. **Cierre**: el compendio al día (FR-043), las notas de enmienda en la 001, `CLAUDE.md`,
   `README.md`, la lista de revisión del alemán y las puertas de calidad en
   `validation/quality-gates.md`.

## Complexity Tracking

Sin infracciones de la constitución que justificar.
