# Implementation Plan: Versión 3 de URLkit, quinta parte — historial personal

**Branch**: `007-analysis-history` | **Date**: 2026-11-24 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/007-analysis-history/spec.md`

## Summary

Una persona con cuenta pulsa «Guardar en el historial» bajo el resultado de cualquiera de las diez
herramientas, confirma el aviso en línea, y la página envía a `/v1/account/history` la entrada y el
resultado que ya tiene, con su sesión: es la única petición de una página de herramienta que la
lleva, y el código que lee la sesión solo se carga al confirmar ([research R1 y R2](./research.md)).
La API valida la entrada y el resultado con los esquemas del contrato de cada herramienta, calcula
el dominio registrable con el núcleo y la guarda en una tabla nueva, `history_entries`, que se borra
en cascada con la cuenta (R4). Los límites son datos del plan (R5) y guardar es idempotente (R6).

En `/[lang]/account/history` la persona lista, filtra, abre, descarga y borra sus entradas. Una
entrada se muestra con el mismo componente de resultado que usa la herramienta, extraído de su isla
(R3), y «Volver a analizar» abre la herramienta con el enlace compartible de la 001. Ni el núcleo ni
las herramientas cambian.

## Technical Context

**Language/Version**: TypeScript en modo estricto; Node.js ≥ 24 (probado en 26.5.0). Sin Python

**Primary Dependencies**: las de la 006, sin ninguna nueva en la API ni en la web

**Storage**: PostgreSQL 17 (el de la 003) con una tabla nueva, `history_entries`
([data-model.md](./data-model.md)). Valkey, para el grupo `history-save`. En el navegador, nada
nuevo: el token de sesión de la 006, leído solo al confirmar un guardado

**Testing**: Vitest. `HistoryStore` en memoria para el servicio y las rutas; integración contra
PostgreSQL real; contrato de `/v1/account/history` con las diez herramientas; privacidad (sin URLs
del historial en registros); e2e con Playwright y axe, con `/v1/account` simulado (R10)

**Target Platform**: la misma. La web sigue siendo estática en Cloudflare Pages; la API, en la imagen
de siempre

**Project Type**: aplicación web (monorepo existente). La feature vive en `apps/api`,
`packages/contracts`, `packages/i18n` y `apps/web`

**Performance Goals**:

- SC-001: guardar con dos acciones desde que se ve el resultado.
- SC-008: las páginas de las herramientas, con el botón, y la del historial, dentro del presupuesto
  por página (JS inicial < 150 KB comprimido; hoy la más pesada tiene 123,55 KB).
- Guardar, listar y abrir responden en menos de 200 ms (p95) con 1 000 entradas en la cuenta.

**Constraints**:

- Ninguna petición con la sesión ni lectura de la sesión en las páginas de las herramientas, salvo la
  de guardar confirmada (FR-002, SC-002).
- Ninguna URL, entrada ni resultado del historial en registros, trazas ni errores (FR-031).
- Una entrada no se recorta ni se modifica; el máximo no se supera con dos pestañas (R5).
- El núcleo no conoce el historial (FR-032).

**Scale/Scope**:

- 1 tabla, 6 operaciones en `/v1/account/history`, 5 códigos, 1 sección de plan, 1 grupo del
  limitador, 1 página, 1 isla, 1 componente de botón y 10 componentes de resultado extraídos.
- Hasta 1 000 entradas por cuenta en `trial`, con pocas cuentas al principio.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. Herramientas modulares | Ninguna herramienta cambia de lógica. Sus resultados se extraen a componentes propios, que la isla y el historial comparten (R3). El historial no es una herramienta ni entra en su registro | ✅ |
| II. Corrección según estándares | El dominio para filtrar lo calcula `analyzeHost` del núcleo (PSL), sin reglas nuevas (R4). Errores con códigos estables | ✅ |
| III. Minimalismo funcional | Un botón bajo el resultado, con el aviso en línea y sin ventanas emergentes (FR-041). Una página de historial con una tarea: encontrar y abrir. Sistema de diseño, WCAG 2.2 AA, 320 px, es/en | ✅ |
| IV. API-first y SaaS | Todo lo que hace la web está en `/v1/account/history`, documentado (R7). Los límites son datos del plan (R5). Las entradas guardan las versiones que declara cada resultado, así que siguen siendo reproducibles, como pide el principio. Los procesos siguen sin estado | ✅ |
| V. Privacidad y seguridad | Se guarda solo lo que la persona pide, con una acción y un aviso explícitos (R2). La página no lee la sesión antes de confirmar. Nada en registros (R9). Borrado de una, de todas y en cascada con la cuenta; copias de 30 días como mucho (R8). Contenido escapado y sin esquemas activos (FR-014) | ✅ |
| VI. Calidad con pruebas | Pruebas primero en `history/`; integración con PostgreSQL real, concurrencia incluida; contrato con las diez herramientas; e2e de privacidad y axe (R10) | ✅ |
| VII. Simplicidad | Sin dependencias ni servicios nuevos. Una tabla y un módulo. Sin cifrado de columnas, sin etiquetas ni guardado automático, todo justificado en R4 y en la spec | ✅ |
| VIII. Adaptadores delgados | Las rutas validan, identifican la sesión, limitan, invocan `history/service.ts` y responden. El cálculo del dominio es del núcleo; el máximo, el tamaño y la idempotencia son del servicio, con sus pruebas | ✅ |
| IX. Fronteras explícitas | Un solo dueño del esquema, `apps/api`. Migración `0004-history` con `down`. `TOOL_RESULTS` en el contrato, junto a `TOOL_REQUESTS`. Modos de fallo declarados (contracts/api-history.md). Tipos del SDK regenerados | ✅ |
| X. Datos declarativos versionados | Sección `history` en `plans.json` con su esquema. Códigos nuevos de contrato con textos es/en y la prueba de paridad. Las entradas antiguas se muestran con sus códigos aunque se deprequen después | ✅ |
| Restricciones (rendimiento, i18n) | Botón de pocos KB y código de la sesión cargado bajo demanda (R2); la página del historial carga un solo componente de resultado cada vez (R3) | ✅ |

**Cambios en la 006** (precisión, no desviación): FR-052 y SC-003 de la 006 dicen que las páginas de
las herramientas no envían identificadores «con sesión o sin ella». Pasan a decir «salvo en la
petición de guardar confirmada». La primera tarea los actualiza, junto con la regla de
`pnpm boundaries` y la frase de `docs/privacidad.md` («en las páginas de las herramientas no verás
ninguna cabecera `Authorization`»), y la prueba e2e de privacidad gana esa única excepción.

**`docs/arquitectura.md`**: la tabla de la v3 ya dice que PostgreSQL guarda el historial. No cambia.

**Resultado de la puerta (antes de la fase 0)**: PASA.

**Revisión tras la fase 1**: PASA.

- `history_entries` guarda solo lo que la persona envió y el resultado que vio (FR-034). Es la única
  tabla con URLs sin plazo propio, y por eso su borrado tiene tres caminos y una prueba que busca la
  URL en todas las tablas (SC-004).
- El contrato solo añade cosas: seis operaciones con la etiqueta `account`, cinco códigos y
  `TOOL_RESULTS`. Ninguna respuesta existente cambia.
- La CLI gana una columna de recuento, sin contenido.

## Project Structure

### Documentation (this feature)

```text
specs/007-analysis-history/
├── plan.md              # Este archivo
├── research.md          # Fase 0: decisiones técnicas (R1–R10)
├── data-model.md        # Fase 1: tabla, planes, validación y borrado
├── quickstart.md        # Fase 1: guía de validación
├── contracts/
│   └── api-history.md   # Operaciones de /v1/account/history, códigos, web y CLI
├── checklists/
│   └── requirements.md
└── tasks.md             # Fase 2 (/speckit-tasks; no lo crea este comando)
```

### Source Code (repository root)

Solo los ficheros nuevos (`+`) o modificados (`~`); el resto es el árbol de las features anteriores.

```text
apps/api/
├── src/
│   ├── history/                         + historial (plataforma, no núcleo)
│   │   ├── store.ts                     + interfaz HistoryStore y versión en memoria
│   │   └── service.ts                   + guardar (validación, dominio, tamaño, máximo, idempotencia), listar, leer, exportar, borrar
│   ├── db/
│   │   ├── migrations/0004-history.ts   + history_entries
│   │   ├── history-store.ts             + HistoryStore sobre PostgreSQL, con el bloqueo de la cuenta (R5)
│   │   ├── migrate.ts                   ~ registra 0004-history
│   │   └── schema.ts                    ~ tabla nueva
│   ├── routes/v1/history.ts             + las operaciones de /v1/account/history
│   ├── quota/
│   │   ├── plans.json                   ~ sección history; grupo history-save
│   │   ├── plans.schema.json            ~ valida lo nuevo
│   │   ├── plans.ts                     ~ historyLimitsFor()
│   │   └── types.ts                     ~ grupo history-save
│   ├── admin/cli.ts                     ~ account list con la columna history
│   └── app.ts                           ~ HistoryStore en AppDeps; registra las rutas
└── tests/                               + unitarias, integración, contrato y privacidad del historial; ~ backup.test.ts

apps/web/
├── src/results/                         + CleanResult.vue … SecurityResult.vue, extraídos de las islas (R3)
├── src/islands/*Island.vue              ~ las diez herramientas usan su componente de resultado y el botón
├── src/islands/HistoryIsland.vue        + lista, filtros, entrada, volver a analizar, descarga y borrado
├── src/islands/AccountIsland.vue        ~ enlace «Historial» con el recuento
├── src/components/SaveToHistory.vue     + botón, aviso en línea y estados (R2)
├── src/lib/history-save.ts              + lee la sesión y guarda; solo lo importa SaveToHistory.vue, bajo demanda
├── src/pages/[lang]/account/history.astro + la página del historial
└── tests/e2e/history.spec.ts            + guardar, abrir, filtros, descarga, borrado; ~ privacy.spec.ts

packages/
├── contracts/src/v1/history.ts          + esquemas de /v1/account/history
├── contracts/src/v1/batches.ts          ~ TOOL_RESULTS junto a TOOL_REQUESTS
├── contracts/src/errors.ts              ~ códigos history.*
├── contracts/src/openapi.ts             ~ operaciones nuevas
├── contracts/openapi.json               ~ regenerado
├── sdk/src/generated/openapi.ts         ~ regenerado, sin métodos nuevos
└── i18n/src/{es,en}.json                ~ textos del botón, del historial y de los códigos

.dependency-cruiser.cjs                  ~ history-save.ts puede importar la sesión; solo SaveToHistory.vue importa history-save.ts
specs/006-user-accounts/spec.md          ~ FR-052 y SC-003 con la excepción del guardado
infrastructure/README.md                 ~ copias: llevan el historial y sus URLs (R8)
docs/privacidad.md                       ~ historial: qué se guarda, cuánto, quién lo ve, descarga y borrado (FR-033)
CLAUDE.md                                ~ estado de la v3; history_entries es la segunda tabla con URLs
```

**Structure Decision**: el historial vive en `apps/api/src/history/`, al lado de `account/` y
`batch/`, y la API sigue siendo el único dueño del esquema. En la web, los resultados pasan a
`src/results/` para que la herramienta y el historial los muestren con el mismo código. El único
camino de una página de herramienta a la sesión es `SaveToHistory.vue` → `history-save.ts`
(importación dinámica) → `account-session.ts`, y `pnpm boundaries` impide cualquier otro.
`packages/core` no cambia.

## Delivery Order

Incrementos utilizables, en el orden de la spec (Principio VII):

1. **Base**:
   - precisar la 006 (FR-052, SC-003) y la regla de `pnpm boundaries`;
   - medir el resultado más grande de los conjuntos de referencia (R5);
   - migración `0004-history`, `HistoryStore`, sección `history` y grupo `history-save`;
   - `TOOL_RESULTS`, contrato y códigos; SDK regenerado.
2. **Extracción de resultados** (R3): las diez islas usan su componente de `src/results/`, con sus
   e2e sin cambios.
3. **P1, guardar y ver la lista**:
   - servicio y `POST` / `GET /v1/account/history`;
   - `SaveToHistory.vue` en las diez herramientas;
   - página del historial con la lista;
   - pruebas de privacidad de las páginas de las herramientas.
4. **P2, abrir y volver a analizar**: `GET /v1/account/history/{id}`, la entrada con su componente de
   resultado, «Volver a analizar».
5. **P3, buscar, descargar y borrar**: filtros, exportación, borrado de una y de todas; cascada con la
   cuenta; columna en la CLI.
6. **Cierre**:
   - `docs/privacidad.md`, `infrastructure/README.md`, `CLAUDE.md`;
   - protocolo de SC-007 en `validation/usability.md`;
   - quickstart y puertas de calidad.

## Complexity Tracking

Sin infracciones de la constitución que justificar. La única pieza que cruza una regla anterior es
que una página de herramienta envíe la sesión al guardar. La pide la spec (FR-002) y se acota en
R2: solo tras confirmar, cargada bajo demanda y comprobada por `pnpm boundaries` y por una prueba
e2e. La 006 se precisa en el mismo cambio.
