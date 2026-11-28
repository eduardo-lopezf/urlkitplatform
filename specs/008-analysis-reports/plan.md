# Implementation Plan: Versión 3 de URLkit, sexta parte — informes

**Branch**: `008-analysis-reports` | **Date**: 2026-11-26 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/008-analysis-reports/spec.md`

## Summary

La API genera, en la misma petición y sin guardar nada, el informe de una selección del historial
(`GET /v1/account/history/report`, con la sesión) o de un lote terminado (`GET /v1/batches/{id}/report`,
con la clave), en dos formatos: un documento HTML autocontenido e inerte que se imprime o guarda como
PDF desde el navegador, y un CSV con una fila por análisis ([research R1, R4 y R5](./research.md)).

El informe se construye con los resultados que ya existen y nunca vuelve a analizar. `reports/rows.ts`
saca de cada resultado su fila por herramienta y `reports/summary.ts` la agrega (R2, R3); el texto lo
ponen `presentation/report-html.ts` y `report-csv.ts`, el único sitio que puede usar `packages/i18n`.
En la web, la página del historial gana «Descargar informe» con los filtros que ya tiene (R10). Ni el
núcleo, ni las herramientas, ni el historial, ni los lotes cambian.

## Technical Context

**Language/Version**: TypeScript en modo estricto; Node.js ≥ 24 (probado en 26.5.0). Sin Python

**Primary Dependencies**: las de la 007, sin ninguna nueva. HTML y CSV se escriben a mano, con una
función de escape cada uno (R4, R5); sin biblioteca de PDF

**Storage**: nada nuevo. Lee `history_entries` (007) y `batches`/`batch_items` (005); Valkey solo para el
grupo `reports` del limitador. Ningún informe se escribe en ningún almacenamiento (FR-030, R8)

**Testing**: Vitest. Pruebas primero en `reports/`; vectores hostiles como datos; contrato de las dos
rutas con las diez herramientas; integración con PostgreSQL real (instantánea, sin copias); privacidad
(sin URLs en registros); e2e con Playwright y axe, también sobre el documento descargado (R12)

**Target Platform**: la misma. Web estática en Cloudflare Pages; API en la imagen de siempre

**Project Type**: aplicación web (monorepo existente). La feature vive en `apps/api`,
`packages/contracts`, `packages/i18n` y `apps/web`

**Performance Goals**:

- SC-002: informe de 1 000 entradas en menos de 5 s (p95), en los dos formatos y las dos fuentes.
- SC-001: tres acciones desde la página del historial.
- SC-008: la página del historial sigue dentro del presupuesto por página (hoy 122,3 KB de 150).

**Constraints**:

- Ninguna copia de un informe en tablas, Valkey, colas, cachés ni disco (FR-030, SC-004).
- El historial y el lote no cambian, y el plazo del lote no se alarga (FR-003, FR-004).
- Ninguna URL ni contenido de informe en registros, trazas ni errores (FR-034).
- El documento no ejecuta scripts, no carga nada de fuera y no tiene enlaces; el CSV neutraliza las
  fórmulas (FR-020, FR-021, FR-024).
- El núcleo no conoce los informes (FR-035).

**Scale/Scope**:

- 2 operaciones, 5 códigos, 1 sección de plan, 1 grupo del limitador.
- 3 módulos de `reports/` y 2 de `presentation/`; 1 botón con su confirmación en la isla del historial.
- Hasta 10 000 entradas por informe en `organization`, 1 000 en `trial`.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. Herramientas modulares | Ninguna herramienta cambia. El informe lee sus resultados con los esquemas de `TOOL_RESULTS`; añadir una herramienta exige su función en `rows.ts`, y una prueba falla si falta (R12) | ✅ |
| II. Corrección según estándares | CSV según RFC 4180 (R5); HTML válido con su CSP (R4). El dominio para agrupar es el que ya guardó el historial o el `registrableDomain` del núcleo, sin reglas nuevas | ✅ |
| III. Minimalismo funcional | Un botón junto a los filtros, con la elección de formato y el aviso en línea, sin ventanas emergentes (R10). Documento sobrio, legible impreso, es/en, WCAG 2.2 AA | ✅ |
| IV. API-first y SaaS | Lo que hace la web está en `/v1/account/history/report`; el informe de lotes, en `/v1/batches/{id}/report` (R11). Límites como datos del plan (R7). Cada informe declara las versiones de datos de cada fila y la de su formato: el informe es reproducible, como pide el principio, sin necesidad de almacenarlo. Procesos sin estado | ✅ |
| V. Privacidad y seguridad | Nada se guarda (R1, R8). El aviso dice que el fichero lleva las URLs completas (FR-031). Contenido escapado, sin enlaces ni scripts, CSP en el documento y en la respuesta; fórmulas neutralizadas (R4, R5). Nada en registros (R9). Limitado por cuenta y organización | ✅ |
| VI. Calidad con pruebas | Pruebas primero en `reports/`; vectores hostiles como datos; contrato, integración con PostgreSQL, privacidad y e2e con axe sobre el propio documento (R12) | ✅ |
| VII. Simplicidad | Sin dependencias, tablas ni servicios nuevos. Sin PDF en el servidor, sin enlaces ni informes guardados, como decidió la persona | ✅ |
| VIII. Adaptadores delgados | Las rutas validan, autentican, limitan, invocan `reports/service.ts` y escriben con `presentation/`. Seleccionar y contar es de `reports/`; la semántica de URLs sigue en el núcleo | ✅ |
| IX. Fronteras explícitas | Un solo dueño del esquema; sin migración. Dos operaciones nuevas, cinco códigos, cabecera `URLkit-Report-Format`, columnas del CSV documentadas como contrato (contracts/api-reports.md). Tipos del SDK regenerados | ✅ |
| X. Datos declarativos versionados | Sección `report` y grupo `reports` en `plans.json` con su esquema. Formato de informe versionado con semver (R11). Códigos nuevos con textos es/en y prueba de paridad | ✅ |
| Restricciones (rendimiento, i18n) | Filas pequeñas en memoria, resultados descartados al leerlos (R6). Textos solo en `presentation/` | ✅ |

**`docs/arquitectura.md`**: su tabla de la pila dice que PostgreSQL guarda, entre otras cosas,
«informes». Con esta parte los informes no se guardan; la tarea de cierre lo precisa («los informes se
generan al pedirlos y no se guardan») en esa fila. Es una precisión, no una desviación: no se añade
tecnología.

**Resultado de la puerta (antes de la fase 0)**: PASA.

**Revisión tras la fase 1**: PASA.

- Ninguna tabla nueva ni columna nueva: el informe solo lee. `BatchStore` gana una lectura de las
  entradas con su `input` (data-model.md), que ya está en `batch_items`.
- El contrato solo añade: dos operaciones, cinco códigos, una cabecera. Ninguna respuesta existente
  cambia.
- El documento y el CSV son contrato público versionado; sus vectores hostiles son datos de prueba.

## Project Structure

### Documentation (this feature)

```text
specs/008-analysis-reports/
├── plan.md              # Este archivo
├── research.md          # Fase 0: decisiones técnicas (R1–R12)
├── data-model.md        # Fase 1: informe, fila, resumen, plan; lo que se lee
├── quickstart.md        # Fase 1: guía de validación
├── contracts/
│   └── api-reports.md   # Las dos operaciones, códigos, formatos y columnas
├── checklists/
│   └── requirements.md
└── tasks.md             # Fase 2 (/speckit-tasks; no lo crea este comando)
```

### Source Code (repository root)

Solo los ficheros nuevos (`+`) o modificados (`~`).

```text
apps/api/
├── src/
│   ├── reports/                         + informes (plataforma, no núcleo)
│   │   ├── rows.ts                      + fila de cada una de las diez herramientas (R3)
│   │   ├── summary.ts                   + resumen agregado de las filas
│   │   └── service.ts                   + fuente, vacío, máximo, filas y resumen
│   ├── presentation/
│   │   ├── report-html.ts               + documento autocontenido e inerte (R4)
│   │   └── report-csv.ts                + CSV con fórmulas neutralizadas (R5)
│   ├── routes/v1/reports.ts             + GET /v1/account/history/report y /v1/batches/{id}/report
│   ├── history/store.ts                 ~ lectura de una selección completa en una instantánea
│   ├── db/history-store.ts              ~ ídem sobre PostgreSQL (REPEATABLE READ)
│   ├── batch/store.ts                   ~ entradas de un lote con su input
│   ├── db/batch-store.ts                ~ ídem sobre PostgreSQL
│   ├── quota/{plans.json,plans.schema.json,plans.ts,types.ts} ~ sección report, grupo reports
│   └── app.ts                           ~ registra las rutas
└── tests/                               + unitarias, vectores, contrato, integración y privacidad de informes

apps/web/
├── src/islands/HistoryIsland.vue        ~ «Descargar informe», formato y aviso
└── tests/e2e/history-report.spec.ts     + descarga, filtros, idiomas, 320 px, axe sobre el documento

packages/
├── contracts/src/v1/reports.ts          + consultas y respuestas de las dos operaciones
├── contracts/src/errors.ts              ~ códigos report.* y batch.not-finished
├── contracts/src/openapi.ts             ~ operaciones nuevas; versión del contrato
├── contracts/openapi.json               ~ regenerado
├── sdk/src/generated/openapi.ts         ~ regenerado, sin métodos nuevos
└── i18n/src/{es,en}.json                ~ textos del documento, del CSV, del botón y de los códigos

docs/privacidad.md                       ~ informes: no se guardan, qué llevan, que el fichero lleva las URLs (FR-036)
docs/arquitectura.md                     ~ la fila de PostgreSQL ya no dice que guarda informes
apps/web/src/pages/[lang]/api.astro      ~ un párrafo sobre los informes y su límite
CLAUDE.md                                ~ estado de la v3; los informes no se guardan
```

**Structure Decision**: los informes viven en `apps/api/src/reports/`, junto a `history/` y `batch/`,
sin textos; el documento y el CSV, en `presentation/`, que es el único módulo con acceso a
`packages/i18n`. La web no gana dependencias ni reglas de `pnpm boundaries`: la isla del historial ya
tiene la sesión. `packages/core` no cambia.

## Delivery Order

Incrementos utilizables, en el orden de la spec (Principio VII):

1. **Base**:
   - contrato (`reports.ts`, códigos, cabecera), sección `report` y grupo `reports`; SDK regenerado;
   - vectores hostiles como datos.
2. **Núcleo del informe** (pruebas primero): `rows.ts` de las diez herramientas, `summary.ts`, y los
   dos escritores de `presentation/` con los vectores.
3. **P1, informe del historial**:
   - lectura en instantánea de una selección; servicio y `GET /v1/account/history/report`;
   - «Descargar informe» en la página del historial;
   - e2e con axe sobre el documento; pruebas de privacidad y de ninguna copia.
4. **P2, informe de un lote**: lectura de entradas con su `input`; `GET /v1/batches/{id}/report`, con
   `batch.not-finished`, entradas canceladas y el plazo intacto.
5. **Cierre**:
   - `docs/privacidad.md`, `docs/arquitectura.md`, página de la API, `CLAUDE.md`;
   - protocolo de SC-007 en `validation/usability.md` (grupo A, con la 007);
   - tiempos de SC-002, quickstart y puertas de calidad.

## Complexity Tracking

Sin infracciones de la constitución que justificar.
