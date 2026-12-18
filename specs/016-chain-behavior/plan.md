# Implementation Plan: Lo que dice el recorrido de una cadena — dominios, bucles por cookie y acortadores por su comportamiento

**Branch**: `016-chain-behavior` | **Date**: 2026-12-17 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/016-chain-behavior/spec.md`

## Summary

Tres señales nuevas sobre la cadena de redirecciones que ya se sigue, todas decididas en
`inspect()` (`packages/core/src/tools/inspect/logic.ts`) con lo que el adaptador ya entrega
([R1](./research.md)), en tres etapas que se publican por separado:

- **A — R4, dominios de la cadena** (P1): `RedirectChain.domains`, el número de dominios registrables
  distintos de sus saltos, con la misma función que la marca `domain-change` ([R2](./research.md)).
  Redirect Inspector y Smart Check lo muestran cuando es 2 o más; nunca cambia el nivel
  ([R3](./research.md)).
- **B — R6, bucle por cookie** (P2): si alguna respuesta del bucle fijó una cookie, la cadena termina
  con el motivo nuevo `cookie-loop` y `final: null` ([R4](./research.md), [R5](./research.md)). Smart
  Check da «incompleto» y Security Analysis da la parte de redirecciones por incompleta. Del
  `Set-Cookie` solo se mira que existe.
- **C — R3, acortador por su comportamiento** (P3), **retirada el 2026-12-17** porque T054 no cumplió SC-004 (spec,
  Clarifications; `validation/shortener-like.md`); lo que sigue queda como registro: la marca de salto `shortener-like` para una
  redirección HTTP a otro dominio, desde un host que la lista no conoce y con una ruta corta
  ([R6](./research.md)). Información en Smart Check, sin cambiar el nivel ([R7](./research.md)).

Sin endpoint, tabla, dependencia ni página nuevos, y sin ninguna petición más. Cada etapa es una MINOR
del contrato `/v1`; B y C, también del catálogo ([R8](./research.md)).

## Technical Context

**Language/Version**: TypeScript estricto; Node.js ≥ 24. Sin Python.

**Primary Dependencies**: ninguna nueva.

**Storage**: ninguno. Los resultados guardados (lotes, historial) llevan los campos nuevos cuando se
guardan después de cada etapa; los anteriores no se tocan (FR-033). Sin migración.

**Testing**:

- Vitest, núcleo primero, en rojo antes de implementar (Principio VI): `packages/core/tests/unit/inspect.test.ts`
  con un `fetchHop` falso por escenario de la spec, y `packages/core/tests/unit/check/` para las
  condiciones nuevas y la tabla de niveles.
- Un corpus de cadenas con su recuento esperado, contado a mano (SC-001).
- Adaptador: `apps/api/tests/integration/inspect.test.ts` contra el servidor local que ya existe, con
  una respuesta que fija una cookie y redirige a sí misma (SC-003).
- Privacidad: una prueba que pide una cadena con `Set-Cookie` y comprueba que ni la respuesta de la API
  ni los registros contienen el nombre ni el valor de la cookie (FR-013, SC-003).
- Catálogo: esquema, *lock* y versión de `levels.json` en B y C.
- Contrato: `apps/api/tests/contract/` para los campos y valores nuevos; regeneración de
  `openapi.json` y del SDK.
- Referencia de Smart Check (011 SC-003): un caso por condición nueva, y el resto con el mismo nivel
  (SC-005).
- e2e: Redirect Inspector y Smart Check pintan los textos nuevos en es, en y de; axe sin regresiones.
- Manual, en `validation/`: los dos conjuntos de enlaces reales de SC-004 (etapa C) y los bucles por
  cookie reales que se encuentren (etapa B).

**Target Platform**: la misma. La lógica corre en la API y en `batch-worker`; seguir una cadena nunca
corre en el navegador.

**Project Type**: aplicación web (monorepo existente).

**Performance Goals**: sin peticiones nuevas. Contar dominios, recorrer un bucle y mirar la ruta de un
salto no se notan frente a una petición de red; Redirect Inspector y la fase 2 de Smart Check siguen en
su presupuesto (SC-002).

**Constraints**:

- Núcleo puro y adaptador delgado (Principios I y VIII; regla 3 del proyecto).
- Ninguna cookie se guarda, se envía ni se devuelve; su valor ni siquiera se lee (FR-013).
- Las cabeceras recibidas no se registran (Principio V); `stopReason` ya está en la lista de campos
  permitidos del registro (`apps/api/src/privacy/logger.ts`), y `cookie-loop` es un valor más.
- La lista de acortadores no se amplía sola con lo que marque R3.

**Scale/Scope**:

- 1 campo en la cadena y 1 en el resultado de Smart Check; 1 motivo de fin; 1 marca de salto; 3
  códigos de mensaje; 2 filas de `levels.json`.
- 0 endpoints, 0 páginas, 0 tablas, 0 peticiones nuevas.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. Herramientas modulares | Ninguna herramienta nueva. Redirect Inspector mejora su lógica y las demás la heredan por `inspect()` | ✅ |
| II. Corrección según estándares | R4 usa el dominio registrable de la lista de sufijos públicos, como la marca `domain-change`. R6 reconoce `Set-Cookie` por su nombre (RFC 6265), sin interpretarlo. R3 no tiene norma: es una heurística declarada como tal, medida y sin veredicto | ✅ |
| III. Minimalismo funcional | Sin controles ni páginas: una línea en el resumen de la cadena, un texto de fin y una marca de salto, en sitios que ya existen | ✅ |
| IV. API-first y SaaS | Ampliaciones compatibles del contrato `/v1`, una MINOR por etapa; SDK regenerado | ✅ |
| V. Privacidad y seguridad | Ninguna petición nueva. Del `Set-Cookie` solo se mira el nombre de la cabecera; el valor no se lee, no se guarda, no se registra ni se devuelve, y no se envía ninguna cookie. La protección SSRF no cambia | ✅ |
| VI. Calidad con pruebas | Núcleo primero; corpus de recuentos; servidor local con cookies; prueba de que el valor de la cookie no sale; conjuntos reales medidos para R3 | ✅ |
| VII. Simplicidad | Se reutilizan `siteOf`, `loopKey`, `HopResponse.headers` y `catalog.shorteners`. Los umbrales de R3 son constantes con nombre, no un sistema configurable | ✅ |
| VIII. Adaptadores delgados | El adaptador no cambia; el núcleo decide. `apps/api/src/routes` no se toca | ✅ |
| IX. Fronteras explícitas | El contrato público gana un campo, un valor de `StopReason` y uno de `HopFlag`, documentados en [contracts/](./contracts/). La frontera adaptador → núcleo no cambia | ✅ |
| X. Datos declarativos versionados | Las condiciones de Smart Check son filas del catálogo, con su MINOR. Códigos nuevos; ninguno publicado cambia de significado | ✅ |
| Restricciones (rendimiento, i18n) | Sin coste medible; textos es/en/de en la web y es/en en la API, con la prueba de mismas claves | ✅ |

**Resultado de la puerta (antes de la fase 0)**: PASA, sin infracciones que justificar.

**Revisión tras la fase 1**: PASA. La fase 0 hizo dos precisiones, ninguna contra la spec:

- **El `303` también cuenta para R3** ([R6](./research.md)): la spec citaba cuatro códigos; FR-020 se
  precisó para incluir los cinco que Redirect Inspector ya sigue.
- **`cookie-loop` lleva `final: null`** ([R4](./research.md)), a diferencia de `loop`, que devuelve la
  última URL pedida. La spec no lo decía; es coherente con «el destino no se ha visto» (FR-011) y con
  `challenge`.

## Project Structure

### Documentation (this feature)

```text
specs/016-chain-behavior/
├── plan.md              # Este fichero
├── research.md          # Fase 0: R1–R8
├── data-model.md        # Fase 1
├── quickstart.md        # Fase 1
├── contracts/           # Fase 1
│   ├── chain-contract.md   # domains, cookie-loop, shortener-like, códigos y textos
│   └── catalog-data.md     # Las dos filas de levels.json
├── checklists/requirements.md
├── spec.md
└── tasks.md             # /speckit-tasks, no lo crea /speckit-plan
```

### Source Code (repository root)

Solo los ficheros nuevos (`+`) o modificados (`~`), con la etapa entre corchetes.

```text
packages/
├── core/src/
│   ├── codes.ts                          ~ [B] inspect.cookie-loop, check.reason.chain-cookie-loop
│   │                                       [C] check.reason.shortener-like
│   └── tools/
│       ├── inspect/
│       │   ├── types.ts                  ~ [A] RedirectChain.domains; [B] StopReason 'cookie-loop';
│       │   │                               [C] HopFlag 'shortener-like'
│       │   ├── logic.ts                  ~ [A] recuento en done(); [B] seen como Map y el bucle;
│       │   │                               [C] la marca en flagsFor
│       │   └── shortener-like.ts         + [C] la ruta corta y sus constantes (R6)
│       ├── check/
│       │   ├── types.ts                  ~ [A] destination.domains; [B,C] ChainCondition
│       │   └── full.ts                   ~ [A] domains; [B,C] chainConditions
│       └── security/index.ts             ~ [B] cookie-loop deja la parte de redirecciones incompleta
├── core/tests/unit/
│   ├── inspect.test.ts                   ~ [A,B,C] un caso por escenario, en rojo primero
│   ├── inspect-domains-corpus.test.ts    + [A] SC-001
│   ├── shortener-like.test.ts            + [C] la ruta corta, con los ejemplos de R6
│   ├── check/full.test.ts                ~ [A,B,C] condiciones y domains
│   └── security-review.test.ts           ~ [B]
├── rules/
│   ├── data/check/levels.json            ~ [B] chain-cookie-loop; [C] shortener-like
│   ├── schema/criteria.schema.json       ~ [B,C] los dos valores de when.chain
│   └── package.json                      ~ [B] 1.13.0, [C] 1.14.0 + catalog.lock.json
├── contracts/
│   ├── src/v1/inspect.ts                 ~ [A] domains; [C] flags con 'shortener-like'
│   ├── src/v1/common.ts                  ~ [B] StopReason con 'cookie-loop'
│   ├── src/v1/check.ts                   ~ [A] destination.domains
│   ├── src/openapi.ts                    ~ versión e info.description en cada etapa
│   └── openapi.json                      ~ regenerado
├── i18n/src/{es,en,de}.json              ~ textos de los códigos y de la web (contracts/chain-contract.md)
└── sdk/src/generated/                    ~ regenerado (pnpm --filter @urlkit/sdk generate)

apps/
├── api/tests/
│   ├── integration/inspect.test.ts       ~ [B] servidor local que fija una cookie y redirige a sí mismo
│   ├── integration/cookie-privacy.test.ts + [B] ni la respuesta ni los registros llevan la cookie
│   ├── contract/inspect.test.ts          ~ [A,B,C] campos y valores nuevos frente al esquema
│   └── unit/check-reference.test.ts      ~ [B,C] un caso por condición nueva (SC-005)
└── web/
    ├── src/results/InspectResult.vue     ~ [A] recuento junto al resumen; [C] la marca usa la lista de flags
    ├── src/results/CheckResult.vue       ~ [A] recuento en «Dónde termina»; [B] título de cookie-loop
    └── tests/e2e/                        ~ [A,B,C] textos nuevos en los tres idiomas

docs/compendio-acortadores-redirecciones.md  ~ filas 1.3, 1.4, 3.4, 3.5 y candidatas R3, R4, R6
specs/016-chain-behavior/validation/         + conjuntos reales de SC-004 y bucles por cookie reales
specs/014-swiss-german-ui/validation/translation-review.md  ~ los textos alemanes nuevos (T040)
CLAUDE.md                                    ~ estado de la 016 al cerrar cada etapa
```

**Structure Decision**: el monorepo no cambia de forma. La heurística de R3 va en un fichero propio
(`shortener-like.ts`), como `cloaked.ts` y `challenge.ts`, para que `logic.ts` no crezca con ella y sus
umbrales tengan pruebas propias. `pnpm boundaries` no necesita reglas nuevas.

## Delivery Order

Incrementos utilizables (Principio VII). Cada etapa pasa todas las puertas de calidad por sí sola y se
puede publicar sin la siguiente.

1. **Etapa A (R4)**: recuento en `inspect()` y en `CheckResult`; corpus de SC-001; contrato 1.20.0 y
   SDK; textos y web. Es el **primer lanzamiento posible**.
2. **Etapa B (R6)**: `seen` como `Map`, el bucle y la cookie; motivo `cookie-loop`; Security Analysis;
   fila de `levels.json` y catálogo 1.13.0; contrato 1.21.0; textos y web; prueba de privacidad;
   bucles reales en `validation/`.
3. **Etapa C (R3)**: `shortener-like.ts` con sus pruebas; la marca en `flagsFor`; fila de `levels.json`
   y catálogo 1.14.0; contrato 1.22.0; textos y web. Antes de publicarla, los dos conjuntos de SC-004
   en `validation/`; si no se cumple, se ajustan los umbrales de [R6](./research.md) con la medida
   registrada.
4. **Cierre**: el compendio al día (filas 1.3, 1.4, 3.4, 3.5 y candidatas R3, R4, R6) y `CLAUDE.md`.

## Complexity Tracking

Sin infracciones de la constitución que justificar.
