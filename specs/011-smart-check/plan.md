# Implementation Plan: Smart Check — comprobación sencilla de un enlace recibido

**Branch**: `011-smart-check` | **Date**: 2026-12-10 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/011-smart-check/spec.md`

## Summary

Smart Check, la duodécima herramienta, traduce a lenguaje llano lo que ya dicen Explain URL, Smart
Cleaner, Redirect Inspector y URL Reputation sobre un enlace recibido por un mensaje. El resultado es
un nivel con sus motivos, una lista breve, recomendaciones y consejos. Sustituye a la tarjeta de
sugerencia de la página de inicio y tiene además su propia página.

La herramienta es una sola (`check`), con un endpoint, `POST /v1/check`, y un campo `follow`
([research R1](./research.md)):

- **Fase 1** (`follow: false`): compone funciones puras del núcleo, en el navegador y sin red (R2).
  Antes, `extractLinks` saca el enlace del texto pegado (R3).
- **Fase 2** (`follow: true`): sigue la cadena con `fetchChain` y busca su reputación con
  `reputationOfChain`. Lee la validez del certificado de la propia cadena, sin sonda TLS aparte ni
  cabeceras ni DNS (R4).

El nivel lo decide el núcleo con una **tabla versionada** del catálogo de reglas (1.6.0), junto con
la lista de plataformas compartidas (R5). Sin servicio, dependencia, tabla de base de datos ni
lenguaje nuevos. Se entrega en dos partes: primero la fase 1, que no necesita nada del servidor
salvo el endpoint local, y después la fase 2.

## Technical Context

**Language/Version**: TypeScript estricto; Node.js ≥ 24, igual que el resto. Sin Python.

**Primary Dependencies**: las existentes. Ninguna nueva: la extracción de enlaces es una función propia
(R3); la cadena y la reputación, las de la 001 y la 010.

**Storage**: ninguno. Sin tablas, sin migraciones y sin caché por URL. Valkey, solo para el contador
nuevo `check` (R7). Los datos nuevos son dos ficheros del catálogo de reglas.

**Testing**:

- Vitest con núcleo primero: `extractLinks`, fase 1, cálculo del nivel y conjunto de referencia de
  SC-003 con cadenas y observaciones sintéticas (R10).
- Pruebas del catálogo: esquemas, versión y plataformas compartidas frente a la PSL.
- Contrato de `/v1/check` en la API y en el SDK.
- Playwright + axe en la página de inicio y en `/check`, con la prueba de red de SC-004.
- Prueba de palabras prohibidas en los catálogos de idioma (SC-005).
- `size-limit` y Lighthouse CI.

**Target Platform**: la misma. Web estática en Cloudflare Pages y contenedor OCI de la API detrás de
Caddy y `egress-guard`. La fase 2 sale a la red por el mismo `safeFetch` que Redirect Inspector.

**Project Type**: aplicación web (monorepo existente).

**Performance Goals**:

- Fase 1: el nivel visible en menos de 100 ms tras pegar en el 95 % de los casos, en un móvil de
  gama media (SC-001). Son funciones puras sobre una URL: el riesgo está en cargar el catálogo, no en
  el cálculo.
- Fase 2: el 95 % en menos de 5 s (SC-002). Cuesta lo mismo que URL Reputation, porque hace la misma
  cadena y la búsqueda en memoria tarda menos de 1 ms.
- La página de inicio por debajo de 150 KB de JS (SC-009).

**Constraints**:

- Fase 1 sin ninguna petición de red con el enlace (FR-010, SC-004).
- Fase 2 solo con el botón; `follow` nunca viaja en un enlace compartible (FR-020).
- Ninguna URL activa en el resultado (FR-050); sin «seguro» en los textos (FR-036).
- Sin URLs en registros ni trazas (FR-051).
- WCAG 2.2 AA, desde 320 px, es/en, nivel con texto e icono además del color (FR-071).

**Scale/Scope**:

- 1 herramienta, 2 páginas (`/es/check`, `/en/check`), la página de inicio modificada, 1 endpoint.
- 1 grupo de cuota, 2 ficheros del catálogo y unos 60 códigos `check.*`.
- La misma escala de red que URL Reputation, y solo cuando alguien pulsa el botón.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. Herramientas modulares | `packages/core/src/tools/check/` con un `ToolId` nuevo en el registro común ([tool-registry.md](./contracts/tool-registry.md)). Compone las funciones puras de las otras herramientas sin modificarlas (R2) | ✅ |
| II. Corrección según estándares | Las URLs extraídas pasan por el análisis WHATWG de siempre; la extracción solo decide dónde empieza y acaba un enlace (R3). Una entrada inválida da `url.invalid`, nunca un nivel | ✅ |
| III. Minimalismo funcional | Una tarea: «¿abro este enlace?». Nivel y dominio real visibles sin desplazarse (FR-072). Sistema de diseño, AA con axe, copiar en un clic. Sustituye a la tarjeta de sugerencia en lugar de añadir otra | ✅ |
| IV. API-first y SaaS | `POST /v1/check` con las dos fases ([api-check.md](./contracts/api-check.md)), el `Subject` de siempre, la cuota fuera del núcleo, `catalogVersion` y el SDK | ✅ |
| V. Privacidad y seguridad | Fase 1 en el navegador. Fase 2 solo con acción explícita y aviso previo (FR-021), con la protección SSRF de `safeFetch`. Nada sale hacia las listas (010). URLs como texto inerte, sin caché, sin registros, límite por grupo | ✅ |
| VI. Calidad con pruebas | Núcleo primero; conjunto de referencia en datos y en CI; contrato en API y SDK; e2e con axe y vigilancia de red (R10) | ✅ |
| VII. Simplicidad | Sin servicio, dependencia, tabla ni lenguaje nuevos. Se descartaron la sonda TLS aparte, las cabeceras y el DNS (R4) y una librería de enlaces (R3). Entrega en dos partes | ✅ |
| VIII. Adaptadores delgados | Extraer, componer, decidir el nivel, elegir recomendaciones y consejos son del núcleo. La ruta valida → identifica → cuota (`local` o `check`) → invoca → mide → responde (R7). La web solo pinta | ✅ |
| IX. Fronteras explícitas | Sin frontera nueva. Los fallos de la cadena y de las listas tienen un efecto declarado en la tabla (incompleto), nunca un error opaco (R4, R5) | ✅ |
| X. Datos declarativos versionados | `levels.json` y `shared-platforms.json` en el catálogo 1.6.0 (MINOR), con esquema y *lock*. Las reglas de versionado de cada fila están en [levels-catalog.md](./contracts/levels-catalog.md). Códigos `check.*` nuevos, sin tocar los publicados | ✅ |
| Restricciones (rendimiento, i18n) | `size-limit` y Lighthouse cubren la página de inicio y `/check`. Textos en `packages/i18n` (es/en), con la prueba de las mismas claves | ✅ |

**Excepción de producto** (no de la constitución): Smart Check es la única herramienta con un nivel
global. Lo autoriza la spec (FR-063) como excepción acotada a 002 FR-064 y 010 FR-004. El cierre
añade en esas dos specs una nota que remite a la 011, sin cambiar sus requisitos.

**Resultado de la puerta (antes de la fase 0)**: PASA, sin infracciones que justificar.

**Revisión tras la fase 1**: PASA.

- El modelo de datos no persiste nada ([data-model.md](./data-model.md)).
- El contrato solo añade: un endpoint, un valor de `ToolId`, un grupo de cuota y códigos. El enum de
  herramientas de los lotes no cambia, gracias a `StorableToolId` (R8).
- Dos decisiones de producto se toman aquí, y no en la spec: el contenido inicial de
  `shared-platforms.json`, que se cierra con datos en la entrega 2 (R5), y la regla de las tres
  recomendaciones, que sigue el orden de efecto ([levels-catalog.md](./contracts/levels-catalog.md)).

## Project Structure

### Documentation (this feature)

```text
specs/011-smart-check/
├── plan.md                  # Este archivo
├── research.md              # Fase 0: R1–R10
├── data-model.md            # Fase 1: entrada, condiciones, tabla, resultado
├── quickstart.md            # Fase 1: guía de validación por entregas
├── contracts/
│   ├── api-check.md         # POST /v1/check, cuotas, códigos y garantías
│   ├── levels-catalog.md    # levels.json y shared-platforms.json (catálogo 1.6.0)
│   └── tool-registry.md     # ToolId 'check', StorableToolId, RuleCatalog.check
├── checklists/
│   └── requirements.md
└── tasks.md                 # Fase 2 (/speckit-tasks)
```

### Source Code (repository root)

Solo se muestran los ficheros nuevos (`+`) o modificados (`~`).

```text
packages/
├── core/src/
│   ├── codes.ts                       ~ check.*
│   ├── registry.ts                    ~ ToolId 'check'; StorableToolId
│   ├── index.ts                       ~ exporta checkTool, extractLinks
│   └── tools/
│       ├── check/                     + extract.ts (R3), local.ts (R2), level.ts (R5),
│       │                                full.ts (R4), result.ts (lista, recomendaciones,
│       │                                consejos), types.ts, index.ts
│       ├── explain/index.ts           ~ exporta la función de señales, sin cambiar su conducta
│       └── clean/catalog.ts           ~ RuleCatalog.check
├── core/tests/
│   ├── unit/check/                    + extract, local, level, recommend, advice, full
│   └── fixtures/check/messages.json   + textos de mensajes para extractLinks
├── rules/
│   ├── data/check/                    + levels.json, shared-platforms.json
│   ├── schema/                        + levels.schema.json, shared-platforms.schema.json
│   ├── build/compile.ts               ~ expone check con la versión
│   ├── tests/check.test.ts            + esquemas, ids únicos, PSL
│   └── package.json                   ~ 1.6.0 (+ catalog.lock.json)
├── contracts/
│   ├── src/v1/check.ts                + petición y SmartCheck
│   ├── src/v1/common.ts               ~ ToolId 'check'; StorableToolIdSchema
│   ├── src/v1/batches.ts              ~ TOOL_REQUESTS/RESULTS/ITEM_FIELDS con StorableToolId;
│   │                                    BatchCreateRequest.tool con StorableToolIdSchema
│   └── openapi.json                   ~ regenerado
├── i18n/src/{es,en}.json              ~ check.* y textos de la página
└── sdk/                               ~ check(), tipos regenerados

apps/
├── api/
│   ├── src/
│   │   ├── routes/v1/check.ts         + ruta delgada; grupo según follow (R7)
│   │   ├── tools/invoke.ts            ~ check; bucketOf con StorableToolId
│   │   ├── quota/plans.json           ~ grupo check en cada plan, con los límites de inspect
│   │   ├── quota/types.ts             ~ LimitBucket 'check'
│   │   ├── reports/rows.ts            ~ ROW_COLUMNS con StorableToolId
│   │   └── app.ts                     ~ registra la ruta
│   └── tests/
│       ├── contract/check.test.ts     +
│       ├── unit/check-reference.test.ts + conjunto de referencia de SC-003 con la tabla real
│       ├── unit/check-catalog.test.ts + plataformas compartidas frente a la PSL
│       ├── fixtures/check/reference.json + ≥ 60 casos
│       └── sdk/check.test.ts          +
└── web/
    ├── src/pages/[lang]/check.astro   +
    ├── src/islands/CheckIsland.vue    + entrada, elección de enlace, botón de fase 2
    ├── src/results/CheckResult.vue    + nivel, lista, recomendaciones, consejos
    ├── src/islands/HomeIsland.vue     ~ CheckIsland en el lugar de la tarjeta de sugerencia
    ├── src/lib/{api,tools,api-limits}.ts ~ check()
    └── tests/e2e/check.spec.ts        + página de inicio y /check, red de SC-004; ~ navigation

docs/
├── arquitectura.md                    ~ §2 (tabla de la v3) y §15 (registro): Smart Check
└── privacidad.md                      ~ Smart Check: qué se procesa en cada fase
specs/002-v2-network-analysis/spec.md  ~ nota en FR-064 que remite a la 011 (cierre)
specs/010-url-reputation/spec.md       ~ nota en FR-004 que remite a la 011 (cierre)
CLAUDE.md                              ~ estado de la 011 (al cerrar la implementación)
```

**Structure Decision**: el monorepo no cambia de forma.

- La herramienta va con las demás, en `packages/core/src/tools/check/`.
- Sus tablas son datos del catálogo, en `packages/rules/data/check/`.
- `pnpm boundaries` no necesita reglas nuevas: `check` solo importa del propio núcleo, y la isla no
  importa `account-session.ts`.

## Delivery Order

Incrementos utilizables, en el orden de la spec (Principio VII):

1. **Base**:
   - catálogo 1.6.0 con `levels.json` (filas de la fase 1) y su esquema;
   - `ToolId 'check'`, `StorableToolId`, códigos `check.*` y textos es/en;
   - prueba de palabras prohibidas.
2. **Entrega 1, P1, fase 1** (historias 1, 2 y 4):
   - `extractLinks`, `checkLocal`, nivel, lista breve, recomendaciones y consejos, con pruebas
     primero;
   - `POST /v1/check` con `follow: false` (grupo `local`) y `400 check.follow-unavailable`;
   - `CheckIsland`, `CheckResult`, `/check` y la página de inicio sin tarjeta de sugerencia;
   - e2e con axe y vigilancia de red; `size` y `lhci`; SC-001 medido.
   - Es el **primer lanzamiento posible**.
3. **Entrega 2, P3, fase 2** (historia 3):
   - `shared-platforms.json`, comprobado contra la PSL y registrado en
     `validation/shared-platforms.md`;
   - filas de la fase 2 en `levels.json`; `full.ts`; grupo `check` en `plans.json`;
   - `follow: true` en la ruta; botón, aviso de FR-021 y estados de error en la web;
   - conjunto de referencia completo (SC-003) y SC-002 medido.
4. **Cierre**:
   - SDK (`check()`), `docs/privacidad.md` y `docs/arquitectura.md`;
   - notas en 002 FR-064 y 010 FR-004;
   - `CLAUDE.md`;
   - protocolo de SC-006 y SC-007 en `validation/usability.md` (grupo A).

## Complexity Tracking

Sin infracciones de la constitución que justificar.
