# Implementation Plan: El final de una cadena de redirecciones — cabecera `Refresh` y páginas de verificación

**Branch**: `013-chain-endings` | **Date**: 2026-12-12 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/013-chain-endings/spec.md`

## Summary

Tres cambios en **cómo decide la lógica pura de Redirect Inspector que una cadena ha terminado**,
que hoy dan «Llegó al destino.» en casos en los que el navegador de la persona iría a otra parte:

- **R2, la página de verificación** (P1): una respuesta con la marca de verificación que el proveedor
  documenta en sus cabeceras (Cloudflare `cf-mitigated: challenge`; AWS WAF `x-amzn-waf-action` si se
  comprueba) termina la cadena con el motivo `challenge`. Las marcas son datos del catálogo.
- **R1, la cabecera `Refresh`** (P2): se sigue como un salto nuevo, `refresh-header`, con la sintaxis
  y la precedencia frente al `meta` que siguen los navegadores ([R1](./research.md), corregido el
  2026-12-12).
- **US3, la redirección por script calculada** (P3): la detección que ya existe deja de concluir
  «final» y termina la cadena con `computed-redirect`.

Todo se decide en `packages/core/src/tools/inspect/logic.ts`. El adaptador de red solo añade a lo que
ya entrega las cabeceras de la respuesta ([R4](./research.md)). Como todas las herramientas que
siguen cadenas usan esa lógica, el cambio llega solo a Smart Check, URL Reputation, Security
Analysis, HTTP Headers, Metadata y los lotes. Lo que hay que tocar en cada una es poco y está
inventariado en [R8](./research.md).

Sin endpoint, tabla, dependencia ni página nuevos. El contrato `/v1` gana valores en dos enumerados
que ya existen, en una MINOR ([R6](./research.md)).

## Technical Context

**Language/Version**: TypeScript estricto; Node.js ≥ 24. Sin Python.

**Primary Dependencies**: ninguna nueva.

**Storage**: ninguno. Los resultados guardados (lotes, historial) llevan un valor nuevo de
`stopReason` cuando corresponda; sin migración.

**Testing**:

- Vitest, núcleo primero, en rojo antes de implementar (Principio VI): `inspect.test.ts` con un
  `fetchHop` falso para cada caso de la spec, y `check/full.test.ts` para las condiciones nuevas.
- Adaptador: `apps/api/tests/integration/inspect.test.ts` contra un servidor local que responde con
  `Refresh`, con `cf-mitigated: challenge` y con un script calculado.
- Catálogo: esquema, identificadores únicos, *lock* y versión del fichero de marcas.
- Contrato: `apps/api/tests/contract/inspect.test.ts` y la regeneración de `openapi.json` y del SDK.
- Conjunto de referencia de Smart Check (011 SC-003): un caso por motivo de fin nuevo (SC-004).
- e2e: Redirect Inspector y Smart Check pintan los textos nuevos; axe sin regresiones.
- Manual, en `validation/`: los navegadores frente a `Refresh` ([R1](./research.md)), una respuesta
  real de cada proveedor ([R3](./research.md)) y las ≥ 20 páginas con widget de SC-003.

**Target Platform**: la misma. La lógica corre en la API y en `batch-worker`; nada de esto corre en
el navegador, porque seguir la cadena siempre es del servidor.

**Project Type**: aplicación web (monorepo existente).

**Performance Goals**: sin peticiones nuevas. Leer una cabecera y recorrer una lista de dos marcas
no se nota frente a una petición de red. La fase 2 de Smart Check sigue en su presupuesto (SC-006).

**Constraints**:

- Núcleo puro y adaptador delgado (Principio I y VIII; regla 3 del proyecto).
- No se ejecuta nada del destino, y nada se intenta para superar una verificación (001 FR-033).
- Un salto por `Refresh` pasa por la misma protección SSRF que cualquier otro (Principio V): la
  decisión la toma el núcleo y la petición la hace `safeFetch`, como siempre.
- Las cabeceras recibidas no se registran (Principio V).

**Scale/Scope**:

- 1 tipo de salto, 2 motivos de fin, 4 códigos de mensaje, 2 filas de `levels.json`, 1 fichero de
  catálogo con 1–2 marcas.
- 0 endpoints, 0 páginas, 0 tablas.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. Herramientas modulares | Ninguna herramienta nueva. Redirect Inspector mejora su lógica y las demás la heredan por el mismo punto (`inspect()`), sin cambiar de responsabilidad | ✅ |
| II. Corrección según estándares | R1 sigue el estándar HTML para `Refresh` (mismos pasos que el `meta`, procesado al crear el documento); la precedencia frente al `meta`, la que siguen los navegadores, comprobada en `validation/refresh.md` | ✅ |
| III. Minimalismo funcional | Sin controles ni páginas. Textos nuevos en sitios que ya existen: el motivo de fin de Redirect Inspector y el título de Smart Check | ✅ |
| IV. API-first y SaaS | Ampliación compatible del contrato `/v1`, con el precedente de la 1.10.0 y la 1.11.0; `catalogVersion` ya viaja en la cadena; SDK regenerado | ✅ |
| V. Privacidad y seguridad | Ninguna petición nueva fuera de la cadena que ya se sigue. El salto por `Refresh` se valida en cada salto como cualquier otro. Las cabeceras pasan al núcleo en memoria y no se registran. No se intenta superar ninguna verificación | ✅ |
| VI. Calidad con pruebas | Núcleo primero; un `fetchHop` falso por caso; integración contra servidor local; referencia de Smart Check; comprobación manual registrada | ✅ |
| VII. Simplicidad | Se reutiliza el parser de `meta refresh` y las `rawHeaders` que el adaptador ya tiene. Solo cabeceras documentadas, sin heurística de HTML ([R2](./research.md)) | ✅ |
| VIII. Adaptadores delgados | El adaptador entrega cabeceras; el núcleo decide qué es un `Refresh` y qué es una verificación ([R4](./research.md)). `apps/api/src/routes` no se toca | ✅ |
| IX. Fronteras explícitas | La frontera adaptador → núcleo (`HopResponse`) gana un campo; el contrato público, valores en enumerados. Los dos documentados en [contracts/](./contracts/) | ✅ |
| X. Datos declarativos versionados | Las marcas de verificación son datos del catálogo con `source` y `reviewed`; MINOR. Códigos nuevos, ninguno publicado cambia de significado | ✅ |
| Restricciones (rendimiento, i18n) | Sin coste medible; textos es/en con la prueba de mismas claves | ✅ |

**Resultado de la puerta (antes de la fase 0)**: PASA, sin infracciones que justificar.

**Revisión tras la fase 1**: PASA. La fase 0 hizo tres precisiones, ninguna contra la spec:

- **TLS no sigue la cadena** ([R8](./research.md)): la spec la citaba en FR-002 y FR-027 y se
  corrigió. Security Analysis sí, y es donde se comprueba TLS sobre la cadena.
- **`Refresh` vale también en páginas `4xx` y `5xx`** ([R1](./research.md)), lo que la spec dejaba a
  la investigación (Edge Cases, Assumptions). FR-010 ya lo permite: habla de respuestas sin `3xx` con
  `Location`, no de `2xx`.
- **Un fin desconocido ya da «incompleto»** en Smart Check (`chainConditions` cae en `network`): el
  riesgo de desplegar el núcleo sin la tabla de niveles es un motivo equivocado, no un «sin señales»
  falso.

## Project Structure

### Documentation (this feature)

```text
specs/013-chain-endings/
├── plan.md              # Este fichero
├── research.md          # Fase 0: R1–R9
├── data-model.md        # Fase 1
├── quickstart.md        # Fase 1
├── contracts/           # Fase 1
│   ├── chain-contract.md   # Tipo de salto, motivos de fin, códigos, HopResponse
│   └── catalog-data.md     # inspect/challenges.json y las filas de levels.json
├── checklists/requirements.md
├── spec.md
└── tasks.md             # /speckit-tasks, no lo crea /speckit-plan
```

### Source Code (repository root)

Solo se muestran los ficheros nuevos (`+`) o modificados (`~`), con la historia entre corchetes.

```text
packages/
├── core/src/
│   ├── codes.ts                          ~ [US1,US3] inspect.challenge, inspect.computed-redirect,
│   │                                       check.reason.chain-challenge, .chain-computed-redirect
│   └── tools/
│       ├── inspect/
│       │   ├── types.ts                  ~ HopType 'refresh-header'; StopReason 'challenge',
│       │   │                               'computed-redirect'; HopResponse.headers
│       │   ├── logic.ts                  ~ orden de R5; parseRefreshValue compartido con el meta
│       │   └── challenge.ts              + [US1] marca del catálogo frente a las cabeceras
│       ├── clean/catalog.ts              ~ [US1] RuleCatalog.challenges
│       ├── check/
│       │   ├── types.ts                  ~ ChainCondition 'challenge', 'computed-redirect'
│       │   └── full.ts                   ~ chainConditions: los dos motivos
│       └── security/index.ts             ~ redirects 'incomplete' con los dos motivos
├── core/tests/unit/
│   ├── inspect.test.ts                   ~ un caso por escenario de la spec, en rojo primero
│   ├── check/full.test.ts                ~ condiciones nuevas
│   └── security-review.test.ts           ~ parte redirects incompleta
├── rules/
│   ├── data/inspect/challenges.json      + [US1] marcas de verificación (R2, R3)
│   ├── data/check/levels.json            ~ [US1,US3] chain-challenge, chain-computed-redirect
│   ├── schema/criteria.schema.json       ~ esquema del fichero nuevo
│   ├── build/compile.ts                  ~ challenges: 'inspect/challenges.json'
│   ├── tests/challenges.test.ts          + ids únicos, nombres de cabecera en minúsculas, fuente
│   └── package.json                      ~ siguiente MINOR (R9) + catalog.lock.json
├── contracts/
│   ├── src/v1/inspect.ts                 ~ Hop.type 'refresh-header'
│   ├── src/v1/common.ts                  ~ StopReason con los dos valores
│   ├── src/openapi.ts                    ~ versión e info.description
│   └── openapi.json                      ~ regenerado
├── i18n/src/{es,en}.json                 ~ textos de los códigos, ui.inspect.type.refresh-header,
│                                           ui.inspect.stop.{challenge,computed-redirect},
│                                           ui.check.title.{challenge,computed-redirect}
└── sdk/src/generated/                    ~ regenerado (pnpm --filter @urlkit/sdk generate)

apps/
├── api/
│   ├── src/inspect/fetch-hop.ts          ~ HopResponse.headers = rawHeaders (R4)
│   └── tests/
│       ├── integration/inspect.test.ts   ~ servidor local con Refresh, marca y script calculado
│       ├── contract/inspect.test.ts      ~ valores nuevos válidos frente al esquema
│       └── unit/check-reference.test.ts  ~ un caso por motivo de fin nuevo (SC-004)
└── web/src/results/
    ├── InspectResult.vue                 ~ tipo refresh-header; proveedor en el salto de verificación
    └── CheckResult.vue                   ~ títulos de los dos motivos; última dirección como en FR-027a

docs/compendio-acortadores-redirecciones.md  ~ cobertura de 4.4, 5.2, 5.4 y anexo A (FR-005)
specs/013-chain-endings/validation/          + navegadores, proveedores y SC-003
CLAUDE.md                                    ~ estado de la 013 al cerrarla
```

**Structure Decision**: el monorepo no cambia de forma. La marca de verificación va en un fichero
propio (`challenge.ts`), como el enlace encubierto (`cloaked.ts`), para que `logic.ts` no crezca con
cada clase de dato del catálogo. Los datos van en `packages/rules/data/inspect/`, junto a
`cloaked-links.json` y `shorteners.json`. `pnpm boundaries` no necesita reglas nuevas.

## Delivery Order

Incrementos utilizables (Principio VII). Cada uno pasa todas las puertas de calidad por sí solo.

1. **Base común**: `HopResponse.headers` en el adaptador y en el tipo, sin cambiar ninguna decisión.
   Pruebas en verde sin modificar (SC-005).
2. **US1, verificación** (P1): `challenges.json` con Cloudflare, su esquema y la MINOR del catálogo;
   `challenge.ts` y el paso 2 del orden de [R5](./research.md); motivo `challenge`, códigos, fila de
   `levels.json`, Security Analysis, textos y web; contrato y SDK. Comprobación de SC-003 y de la
   respuesta real de Cloudflare en `validation/`. AWS WAF entra aquí si se captura su respuesta.
   Es el **primer lanzamiento posible**.
3. **US3, script calculado** (P3, pero va aquí): comparte con US1 el motivo `incomplete` y las
   mismas piezas de Smart Check, la web y el contrato. Entregarlas juntas evita publicar dos MINOR
   seguidas.
4. **R1, cabecera `Refresh`** (P2): `parseRefreshValue` compartido, paso 4 del orden, tipo
   `refresh-header`, etiqueta en la web, contrato. Comprobación en navegadores en `validation/`.
   Pequeño e independiente: puede ir antes que el paso 2 si conviene.
5. **Cierre**: el compendio al día (FR-005) y `CLAUDE.md` con el estado.

## Complexity Tracking

Sin infracciones de la constitución que justificar.
