# Implementation Plan: Versión 3 de URLkit, octava parte — reputación de enlaces

**Branch**: `010-url-reputation` | **Date**: 2026-11-27 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/010-url-reputation/spec.md`

## Summary

URL Reputation, la undécima herramienta, comprueba si un enlace, cada salto de su cadena de
redirecciones o su dominio aparecen en listas públicas de phishing y malware. Sus coincidencias entran
además como hallazgos en Security Analysis.

La fuente inicial es TweetFeed (CC0), una lista descargable. Es la única de las tres que estudió
[research R1](./research.md) que pasó la comprobación de licencia y procedencia
([validation/sources.md](./validation/sources.md), 2026-11-27). Así **ninguna consulta sale del servidor**: cada proceso
descarga las listas con un calendario fijo, independiente de las peticiones, y las consulta en memoria
como huellas de 8 bytes (R2, R3).

La división es la de la 002:

- el núcleo calcula las formas canónicas e interpreta lo observado (R5, R6);
- una sonda en `apps/api/src/probes/reputation/` mantiene las instantáneas.

Sin servicio nuevo, sin dependencia nueva y sin tabla nueva. Las fuentes y sus criterios son datos del
catálogo de reglas (1.4.0, R4). Sin `REPUTATION_SOURCES` la función queda desactivada, también en
producción (R8).

## Technical Context

**Language/Version**: TypeScript estricto; Node.js ≥ 24, igual que el resto. Sin Python
(`docs/arquitectura.md` §11 no se reabre: no hay sondas nuevas de red, solo descargas)

**Primary Dependencies**: las existentes. Ninguna nueva: huellas con `node:crypto` y descargas con el
`safeFetch` del inspector (R2, R9)

**Storage**:

- Instantáneas en la memoria de cada proceso que ejecuta herramientas (API y `batch-worker`), que se
  reconstruyen solas desde las fuentes (R2).
- Sin base de datos nueva y sin caché de resultados.
- Valkey, solo para el contador nuevo `reputation`.

**Testing**: Vitest (núcleo primero con observaciones sintéticas; adaptador contra un servidor HTTPS
local con listas de prueba; contrato; prueba de salida de SC-005); Playwright + axe con
`REPUTATION_SNAPSHOT_DIR`; `size-limit`; Lighthouse CI. Conjunto de referencia de SC-002 fuera de CI
(R12)

**Target Platform**: la misma. Web estática en CDN y contenedor OCI de la API detrás de Caddy y
`egress-guard`. Las descargas van a hosts públicos por el 443, que la red `egress` ya permite

**Project Type**: aplicación web (monorepo existente)

**Performance Goals**:

- El 95 % de las comprobaciones, en menos de 5 s (SC-001). Ese tiempo es el de la cadena de
  redirecciones: la consulta en memoria tarda menos de 1 ms.
- Security Analysis mantiene sus presupuestos.
- La página nueva cumple el presupuesto de carga y el de JS.

**Constraints**:

- Nada que identifique un enlace sale hacia una fuente (FR-020). Las descargas no dependen de las
  peticiones (FR-025).
- Memoria de las instantáneas: 64 MiB como máximo por proceso, medido en la validación.
- Sin URLs en registros ni en trazas.
- Sin veredicto.
- WCAG 2.2 AA, desde 320 px, es/en.

**Scale/Scope**:

- 1 herramienta, 2 páginas, 1 endpoint, 1 parte nueva en Security Analysis.
- 3 fuentes, del orden de cientos de miles de entradas en total.
- La misma escala de análisis de red que la 002.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. Herramientas modulares | `packages/core/src/tools/reputation/` con su sonda en `apps/api/src/probes/reputation/`. Se registra en el registro común con un `ToolId` nuevo ([tool-registry.md](./contracts/tool-registry.md)). Security Analysis la usa como a las demás herramientas: llama a sus funciones puras, sin pasar por el registro | ✅ |
| II. Corrección según estándares | Las claves canónicas salen del análisis WHATWG existente, con IDN en ASCII (R5). Una línea de lista que no se puede analizar se descarta y se cuenta, nunca se interpreta a medias | ✅ |
| III. Minimalismo funcional | Una página con el sistema de diseño. El alcance va pegado al resultado. Copiar con un clic. AA con axe (R11) | ✅ |
| IV. API-first y SaaS | `POST /v1/reputation` como ampliación compatible ([api-reputation.md](./contracts/api-reputation.md)). Mismo `Subject`, cuota por plan fuera del núcleo y `catalogVersion` en la respuesta. Las instantáneas se reconstruyen solas, así que los procesos siguen sin estado (R2) | ✅ |
| V. Privacidad y seguridad | Consulta local: nada del enlace sale (R1–R3). Descargas con `safeFetch` (R9). Sin caché de resultados, sin URLs en registros, `InertLink`, límites por herramienta. `docs/privacidad.md` gana la sección y las filas de las fuentes | ✅ |
| VI. Calidad con pruebas | Núcleo primero; adaptador con un servidor local; contrato en los dos lados (API y SDK); e2e con axe; prueba de salida de SC-005 (R12) | ✅ |
| VII. Simplicidad | Sin servicio, lenguaje, dependencia ni tabla nuevos. Las alternativas más pesadas (Valkey, PostgreSQL, un proceso de refresco aparte) se descartaron en R2. Entrega por historias | ✅ |
| VIII. Adaptadores delgados | La sonda solo descarga y responde qué contiene cada instantánea. Canonicalizar, decidir URL frente a dominio, desactualización, gravedad y alcance son del núcleo (R5–R7). La ruta sigue la secuencia validar → identificar → cuota → invocar → medir → responder | ✅ |
| IX. Fronteras explícitas | Sin frontera nueva entre procesos. La frontera con cada fuente declara sus modos de fallo: plazo, límite de tamaño, rechazo de una instantánea rota y `not-consulted` con motivo ([sources-catalog.md](./contracts/sources-catalog.md), R9) | ✅ |
| X. Datos declarativos versionados | Fuentes y criterios en el catálogo 1.4.0 (MINOR), con JSON Schema y *lock*. Las categorías de URLkit son códigos propios, con la original como parámetro (FR-011). `dataAsOf` por fuente. El código `security.not-checked.reputation` conserva su significado (R7) | ✅ |
| Restricciones (rendimiento, i18n) | `size-limit` y Lighthouse cubren la página nueva. Textos en `packages/i18n` (es/en) | ✅ |

**Resultado de la puerta (antes de la fase 0)**: PASA, sin infracciones que justificar.

**Revisión tras la fase 1**: PASA.

- El modelo de datos no persiste nada nuevo. Las instantáneas son copias de datos públicos de terceros
  y viven solo en memoria ([data-model.md](./data-model.md)).
- El contrato solo añade cosas: un endpoint, un valor de `ToolId`, valores de `enum` y una clave en
  `parts` de Security Analysis.
- La única decisión de producto que se ha tomado aquí, en lugar de en la spec, es qué tres fuentes se
  usan (R1). Su activación queda condicionada a la comprobación de licencias, que es la primera tarea.

## Project Structure

### Documentation (this feature)

```text
specs/010-url-reputation/
├── plan.md                  # Este archivo
├── research.md              # Fase 0: R1–R12
├── data-model.md            # Fase 1: fuentes, instantáneas, consultas y resultado
├── quickstart.md            # Fase 1: guía de validación
├── contracts/
│   ├── api-reputation.md    # POST /v1/reputation, códigos y cambios en /v1/security
│   ├── tool-registry.md     # ToolId, ToolContext.lookupReputation y sendTo
│   └── sources-catalog.md   # Esquema de sources.json y criteria.json; modos de fallo de una fuente
├── checklists/
│   └── requirements.md
└── tasks.md                 # Fase 2 (/speckit-tasks)
```

### Source Code (repository root)

Solo se muestran los ficheros nuevos (`+`) o modificados (`~`).

```text
packages/
├── core/src/
│   ├── codes.ts                       ~ reputation.*
│   ├── registry.ts                    ~ ToolId 'reputation'; ToolContext.lookupReputation
│   └── tools/
│       ├── reputation/                + keys.ts (R5), check.ts (resultado y hallazgos), index.ts
│       └── security/                  ~ review.ts y targets.ts: parte reputation (R7)
├── core/tests/unit/reputation/        + claves canónicas, interpretación, desactualización
├── rules/
│   ├── data/reputation/               + sources.json, criteria.json
│   ├── schema/                        ~ esquema de fuentes y criterios
│   ├── build/compile.ts               ~ expone las fuentes con la versión
│   └── package.json                   ~ 1.4.0 (+ catalog.lock.json)
├── contracts/
│   ├── src/v1/reputation.ts           + esquemas de petición y respuesta
│   ├── src/v1/security.ts             ~ parts.reputation, FindingTool, scope
│   ├── src/v1/common.ts               ~ ToolId
│   ├── src/v1/batches.ts              ~ TOOL_REQUESTS / TOOL_RESULTS
│   └── openapi.json                   ~ regenerado
├── i18n/src/{es,en}.json              ~ textos de reputation.* y de la página
└── sdk/                               ~ reputation(), tipos regenerados

apps/
├── api/
│   ├── src/
│   │   ├── probes/reputation/         + snapshot.ts (huellas y búsqueda), refresh.ts (calendario y
│   │   │                                defensas, R9), sources.ts (carga desde el catálogo o el directorio)
│   │   ├── tools/invoke.ts            ~ reputation; securityAdapters con lookupReputation
│   │   ├── routes/v1/reputation.ts    + ruta delgada
│   │   ├── quota/plans.json           ~ bucket reputation en cada plan (R10)
│   │   ├── reports/rows.ts            ~ ROW_COLUMNS.reputation
│   │   ├── app.ts, server.ts          ~ AppDeps.reputation; REPUTATION_SOURCES y REPUTATION_SNAPSHOT_DIR
│   │   └── batch/worker.ts            ~ arranca su propio refresco
│   ├── scripts/reputation-reference.ts + conjunto de referencia de SC-002 (fuera de CI)
│   └── tests/
│       ├── fixtures/reputation/       + listas de prueba (URL y dominio, rota, vacía)
│       ├── unit/reputation/           + instantánea, defensas
│       ├── integration/               + refresco contra HTTPS local; salida de SC-005
│       └── contract/                  ~ reputation y security
└── web/
    ├── src/pages/[lang]/reputation.astro  +
    ├── src/islands/ReputationIsland.vue   +
    ├── src/results/ReputationResult.vue   +
    ├── src/lib/{api,tools,api-limits}.ts  ~
    └── tests/e2e/reputation.spec.ts       + y ~ security

docs/
├── arquitectura.md                    ~ §2, tabla de la v3: reputación con listas en memoria
└── privacidad.md                      ~ sección «Reputación» y filas de las tres fuentes
.env.example                           ~ REPUTATION_SOURCES, REPUTATION_SNAPSHOT_DIR
CLAUDE.md                              ~ estado de la 010 (al cerrar la implementación)
```

**Structure Decision**: el monorepo no cambia de forma.

- La sonda nueva va con las de la 002, en `apps/api/src/probes/`.
- Las fuentes son datos del catálogo, en `packages/rules`.
- `pnpm boundaries` no necesita reglas nuevas: el núcleo no importa la sonda, y la sonda no importa
  `packages/i18n`.

## Delivery Order

Incrementos utilizables, en el orden de la spec (Principio VII):

1. **Base**:
   - comprobación de licencias y procedencia de las tres fuentes en `validation/sources.md` (R1), que
     es lo que permite activarlas;
   - catálogo 1.4.0 con las fuentes y los criterios (R4);
   - códigos e `ToolId`;
   - bucket de cuota.
2. **P1, comprobar un enlace y su dominio**:
   - núcleo de claves e interpretación;
   - instantáneas y refresco;
   - endpoint y página.
   - Es el **primer lanzamiento posible**.
3. **P2, la cadena de redirecciones**: `fetchChain` y reputación por salto.
4. **P3, Security Analysis**: la parte `reputation`, los hallazgos y el alcance.
5. **P4, plataforma**: lotes, historial, informes, SDK y métricas.
6. **Cierre**:
   - «Enviar a»;
   - `docs/privacidad.md`, `docs/arquitectura.md` y `CLAUDE.md`;
   - SC-002 y SC-005 registrados en `validation/`;
   - protocolo de SC-007 en `validation/usability.md` (grupo A).

## Complexity Tracking

Sin infracciones de la constitución que justificar.
