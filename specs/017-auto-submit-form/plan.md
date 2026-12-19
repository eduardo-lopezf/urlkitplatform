# Implementation Plan: El formulario que se envía al cargar

**Branch**: `017-auto-submit-form` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/017-auto-submit-form/spec.md`

## Summary

Cuando la página de un salto envía un formulario al cargar, `inspect()`
(`packages/core/src/tools/inspect/logic.ts`) lo detecta con el HTML que el adaptador ya entrega
([R1](./research.md)), sin enviarlo y sin ninguna petición más. El salto pasa al tipo nuevo
`form-submit`, con su método y la dirección del formulario resuelta como la resolvería el navegador
([R4](./research.md)), y la cadena termina con el motivo nuevo `form-submit` y `final: null`
([R5](./research.md)).

- **Detección** en un fichero propio, `form.ts`: llamadas a `submit()` y `requestSubmit()` sobre un
  formulario identificable, al cargar, con la regla de la 013 más los manejadores de `load`
  ([R2](./research.md)). Como en Chrome, el envío gana a `Refresh` y a `meta refresh` salvo con un
  temporizador más largo, y frente a una asignación a `location` gana la primera del script
  ([R3](./research.md), medido en T003).
- **Smart Check** da «incompleto» con la fila nueva `chain-form-submit` del catálogo y muestra el
  dominio del formulario (`destination.formDomain`). **URL Reputation** busca también la dirección del
  formulario ([R7](./research.md)). **Security Analysis** deja la parte de redirecciones incompleta.
- **Privacidad**: el detector solo lee las etiquetas `<form>` y `<base>`; nunca los campos
  ([R6](./research.md)).

Sin endpoint, tabla, dependencia ni página nuevos. Catálogo 1.14.0 y contrato `/v1` 1.22.0, las dos
MINOR ([R8](./research.md)).

## Technical Context

**Language/Version**: TypeScript estricto; Node.js ≥ 24. Sin Python.

**Primary Dependencies**: ninguna nueva. Las etiquetas se leen con expresiones regulares, como `meta
refresh` y las páginas intermedias ([R4](./research.md)).

**Storage**: ninguno. Los resultados guardados (lotes, historial) llevan los valores nuevos cuando se
guardan después de la entrega; los anteriores no se tocan. Sin migración.

**Testing**:

- Vitest, núcleo primero, en rojo antes de implementar (Principio VI):
  `packages/core/tests/unit/inspect-form.test.ts` (nuevo) con las variantes de SC-001 sobre
  `detectAutoSubmit`, y casos en `inspect.test.ts` con un `fetchHop` falso por escenario de la spec
  (incluida la precedencia de [R3](./research.md)).
- Smart Check: `packages/core/tests/unit/check/full.test.ts` para la condición y
  `destination.formAction`/`formDomain`; reputación: el `location` del formulario se busca, en una
  prueba nueva del núcleo (`packages/core/tests/unit/reputation-chain.test.ts`; hoy `reputationOfChain`
  solo se prueba por integración, en `apps/api/tests/integration/reputation-chain.test.ts`).
- Security Analysis: `packages/core/tests/unit/security-review.test.ts`.
- Adaptador: `apps/api/tests/integration/inspect.test.ts`, con una ruta nueva del servidor local que
  sirve una página con formulario autoenviado; se comprueba que no llega ninguna petición a la
  dirección del formulario.
- Privacidad: `apps/api/tests/integration/form-privacy.test.ts` (nuevo), FR-015 y SC-005
  ([R6](./research.md)).
- Catálogo: esquema, *lock* y versión de `levels.json`.
- Contrato: `apps/api/tests/contract/` para los valores y campos nuevos; `openapi.json` y SDK
  regenerados; los `openapi.yaml` de `specs/001` y `specs/002` ampliados.
- Referencia de Smart Check (011 SC-003): un caso del motivo nuevo, y el resto con el mismo nivel
  (SC-004).
- e2e: Redirect Inspector y Smart Check pintan los textos nuevos en es, en y de; axe sin regresiones.
- Manual, en `validation/`: los sitios reales de SC-003 y el orden en navegadores ([R3](./research.md),
  [R9](./research.md)).

**Target Platform**: la misma. La lógica corre en la API y en `batch-worker`; seguir una cadena nunca
corre en el navegador.

**Project Type**: aplicación web (monorepo existente).

**Performance Goals**: sin peticiones nuevas. Buscar `<form>` y llamadas a `submit` en una página ya
leída no se nota frente a una petición de red; la fase 2 de Smart Check sigue en su presupuesto
(SC-007).

**Constraints**:

- Núcleo puro y adaptador delgado (Principios I y VIII; regla 3 del proyecto).
- Nunca se envía el formulario ni se pide su dirección (001 FR-033).
- Los campos del formulario no se leen (FR-015); `stopReason` ya está en la lista de campos permitidos
  del registro, y `form-submit` es un valor más.
- El orden de las demás formas de redirigir no cambia para ninguna página sin formulario autoenviado
  (SC-006).

**Scale/Scope**:

- 1 motivo de fin, 1 tipo de salto, 1 campo de salto y 2 campos del destino de Smart Check; 2 códigos
  de mensaje; 1 fila de `levels.json`; 4 textos de interfaz.
- 0 endpoints, 0 páginas, 0 tablas, 0 peticiones nuevas.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. Herramientas modulares | Ninguna herramienta nueva. Redirect Inspector mejora su lógica y las demás la heredan por `inspect()` | ✅ |
| II. Corrección según estándares | La dirección, el método y el `target` se resuelven como el algoritmo de envío de formularios de WHATWG HTML ([R4](./research.md)); el orden frente a `meta refresh` se confirma en navegadores ([R3](./research.md)) | ✅ |
| III. Minimalismo funcional | Sin controles ni páginas: un tipo de salto, un texto de fin y una línea con el dominio, en sitios que ya existen | ✅ |
| IV. API-first y SaaS | Ampliación compatible del contrato `/v1` (1.22.0); SDK regenerado | ✅ |
| V. Privacidad y seguridad | Ninguna petición nueva; el formulario no se envía y sus campos no se leen. La protección SSRF no cambia, porque no hay conexión nueva | ✅ |
| VI. Calidad con pruebas | Núcleo primero; variantes que cuentan y que no; prueba de privacidad de los campos; sitios reales medidos | ✅ |
| VII. Simplicidad | Se reutilizan `scriptText`, `onLoad`, `inBlock`, `decodeEntities`, `flagsFor` y `siteOf`. Sin dependencia nueva | ✅ |
| VIII. Adaptadores delgados | El adaptador no cambia; el núcleo decide. `apps/api/src/routes` no se toca | ✅ |
| IX. Fronteras explícitas | El contrato público gana un valor de `StopReason`, uno de `HopType` y tres campos opcionales, documentados en [contracts/](./contracts/). La frontera adaptador → núcleo no cambia | ✅ |
| X. Datos declarativos versionados | La condición de Smart Check es una fila del catálogo, con su MINOR. Códigos nuevos; ninguno publicado cambia de significado | ✅ |
| Restricciones (rendimiento, i18n) | Sin coste medible; textos es/en/de en la web y es/en en la API, con la prueba de mismas claves | ✅ |

**Resultado de la puerta (antes de la fase 0)**: PASA, sin infracciones que justificar.

**Revisión tras la fase 1**: PASA. La fase 0 hizo tres precisiones, ninguna contra la spec, anotadas
en FR-011 y FR-014:

- **Los manejadores de `load` y `DOMContentLoaded` cuentan** como al cargar, solo para el formulario
  ([R2](./research.md)); la redirección por `location` sigue con la regla de la 013.
- **`submit()` con argumentos no cuenta**: en jQuery registra un manejador ([R2](./research.md)).
- **`target="_blank"` y `method="dialog"` no cuentan**: la página no se va ([R4](./research.md)).

## Project Structure

### Documentation (this feature)

```text
specs/017-auto-submit-form/
├── plan.md              # Este fichero
├── research.md          # Fase 0: R1–R9
├── data-model.md        # Fase 1
├── quickstart.md        # Fase 1
├── contracts/           # Fase 1
│   ├── chain-contract.md   # form-submit, method, formAction/formDomain, códigos y textos
│   └── catalog-data.md     # La fila de levels.json
├── checklists/requirements.md
├── spec.md
└── tasks.md             # /speckit-tasks, no lo crea /speckit-plan
```

### Source Code (repository root)

Solo los ficheros nuevos (`+`) o modificados (`~`).

```text
packages/
├── core/src/
│   ├── codes.ts                          ~ inspect.form-submit, check.reason.chain-form-submit
│   └── tools/
│       ├── inspect/
│       │   ├── form.ts                   + detectAutoSubmit: <form>, <base>, submit al cargar (R2, R4)
│       │   ├── types.ts                  ~ StopReason y HopType 'form-submit'; Hop.method
│       │   └── logic.ts                  ~ la rama del formulario en la precedencia (R3)
│       ├── reputation/index.ts           ~ busca el location del formulario (R7)
│       ├── check/
│       │   ├── types.ts                  ~ ChainCondition; destination.formAction y formDomain
│       │   └── full.ts                   ~ condición y campos del destino
│       └── security/index.ts             ~ form-submit deja la parte de redirecciones incompleta
├── core/tests/unit/
│   ├── inspect-form.test.ts              + SC-001, en rojo primero
│   ├── inspect.test.ts                   ~ escenarios de la spec y precedencia
│   ├── check/full.test.ts                ~ condición y destino
│   ├── reputation-chain.test.ts          + el location del formulario se busca (R7)
│   └── security-review.test.ts           ~ form-submit
├── rules/
│   ├── data/check/levels.json            ~ chain-form-submit
│   ├── schema/criteria.schema.json       ~ form-submit en when.chain
│   └── package.json, catalog.lock.json   ~ 1.14.0
├── contracts/
│   ├── src/v1/common.ts                  ~ StopReason con 'form-submit'
│   ├── src/v1/inspect.ts                 ~ HopType 'form-submit', Hop.method
│   ├── src/v1/check.ts                   ~ destination.formAction y formDomain
│   ├── src/openapi.ts                    ~ 1.22.0 e info.description
│   └── openapi.json                      ~ regenerado
├── i18n/src/{es,en,de}.json              ~ códigos y textos de la web (contracts/chain-contract.md)
└── sdk/src/generated/                    ~ regenerado (pnpm --filter @urlkit/sdk generate)

apps/
├── api/tests/
│   ├── integration/inspect.test.ts       ~ ruta con formulario autoenviado; ninguna petición a su action
│   ├── integration/form-privacy.test.ts  + los campos no salen (FR-015, SC-005)
│   ├── contract/inspect.test.ts          ~ valores y campos nuevos frente al esquema
│   ├── contract/check.test.ts            ~ formAction y formDomain
│   └── unit/check-reference.test.ts      ~ un caso del motivo nuevo (SC-004)
└── web/
    ├── src/results/InspectResult.vue     ~ el salto con su método y el texto de fin
    ├── src/results/CheckResult.vue       ~ título y dominio del formulario
    └── tests/e2e/                        ~ textos nuevos en los tres idiomas

specs/001-mvp-url-toolkit/contracts/openapi.yaml       ~ los valores y el campo nuevos de la cadena
specs/002-v2-network-analysis/contracts/openapi.yaml   ~ ídem
docs/compendio-acortadores-redirecciones.md            ~ filas 1.5 y 5.5 y candidata R5
specs/017-auto-submit-form/validation/                 + real-forms.md, browser-order.md, quality-gates.md
specs/014-swiss-german-ui/validation/translation-review.md  ~ los textos alemanes nuevos (T040)
CLAUDE.md, README.md                                    ~ estado de la 017
```

**Structure Decision**: el monorepo no cambia de forma. La detección va en `form.ts`, como
`cloaked.ts` y `challenge.ts`, para que `logic.ts` solo gane la rama de la precedencia y el detector
tenga sus pruebas propias. `form.ts` importa de `logic.ts` las funciones de scripts que ya existen
(`scriptText`, `onLoad`, `inBlock`) o se mueven a un módulo común si la importación circular lo exige;
lo decide la implementación. `pnpm boundaries` no necesita reglas nuevas.

## Delivery Order

Una sola entrega (spec, Assumptions), en este orden, con todas las puertas en verde al final:

1. **Núcleo**: pruebas en rojo de `inspect-form.test.ts` e `inspect.test.ts`; tipos; `form.ts`; la
   rama en `logic.ts`.
2. **Consecuencias en el núcleo**: Smart Check (condición, destino), URL Reputation, Security Analysis.
3. **Datos y contrato**: fila de `levels.json` y catálogo 1.14.0; contrato 1.22.0, `openapi.json`,
   `openapi.yaml` de 001 y 002, SDK.
4. **Textos y web**: códigos y textos en es/en/de; `InspectResult.vue` y `CheckResult.vue`; e2e.
5. **Privacidad y adaptador**: la ruta de prueba del servidor local y `form-privacy.test.ts`.
6. **Validación**: orden en navegadores ([R3](./research.md)) y sitios reales de SC-003
   ([R9](./research.md)); si el orden de los navegadores contradice [R3](./research.md), se ajusta la
   precedencia con la medida registrada antes de publicar.
7. **Cierre**: el compendio al día (filas 1.5 y 5.5 y candidata R5), `CLAUDE.md`, `README.md` y la
   lista de revisión del alemán.

## Complexity Tracking

Sin infracciones de la constitución que justificar.
