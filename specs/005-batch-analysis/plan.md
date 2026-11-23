# Implementation Plan: Versión 3 de URLkit, tercera parte — análisis por lotes

**Branch**: `005-batch-analysis` | **Date**: 2026-11-17 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/005-batch-analysis/spec.md`

## Summary

Una organización con clave envía a `POST /v1/batches` una herramienta y hasta 1 000 entradas. La
API responde 202 con el lote, y un proceso de trabajo aparte las analiza llamando a las mismas
funciones que los endpoints. La organización consulta el estado, recoge los resultados por partes,
cancela o borra. Todo se borra solo 24 horas después de terminar.

Las entradas, los resultados y el estado viven en **PostgreSQL**, que ya posee `apps/api`. La tabla
de entradas es la propia cola, repartida con `FOR UPDATE SKIP LOCKED` y con arrendamientos que
recuperan lo que deja un proceso caído ([research R1, R5](./research.md)). La arquitectura preveía
BullMQ o arq; la persona eligió PostgreSQL y `docs/arquitectura.md` se enmienda en la primera tarea.

El proceso de trabajo es `apps/api/src/batch/worker.ts`, de la misma imagen, para que el análisis no
compita con las peticiones individuales (R2). Un solo `invokeTool()` arma el contexto de cada
herramienta para las rutas y para el proceso de trabajo (R3). La cuota de lotes es una sección nueva
de `plans.json`: entradas por día (reservadas al crear), entradas por lote y lotes simultáneos (R7).
El contrato solo crece: seis operaciones con la etiqueta `batches` y tres códigos nuevos (R11). El
núcleo no cambia.

## Technical Context

**Language/Version**: TypeScript en modo estricto; Node.js ≥ 24 (probado en 26.5.0). Sin Python

**Primary Dependencies**: las de la 003, sin ninguna nueva. Kysely y `pg` para las tablas y la cola
(R1); el limitador y Valkey existentes para la cuota diaria (R7)

**Storage**: PostgreSQL 17 (el de la 003) con dos tablas nuevas, `batches` y `batch_items`
([data-model.md](./data-model.md)). Es la primera tabla con URLs: solo en `batch_items.input` y
`batch_items.result`, y como mucho 48 horas. Valkey, para el contador diario `batch`

**Testing**: Vitest. `BatchStore` en memoria para rutas y proceso de trabajo; integración contra
PostgreSQL real con `DATABASE_URL` (obligatoria en CI); equivalencia con los endpoints para las diez
herramientas; contrato; privacidad; un script de medición fuera de CI para SC-001 y SC-003 (R13)

**Target Platform**: la misma. Un servicio más en Compose, `batch-worker`, de la imagen de la API, en
las redes `internal` y `egress`, detrás de las mismas reglas de `egress-guard`

**Project Type**: aplicación web (monorepo existente). La feature vive en `apps/api` y
`packages/contracts`

**Performance Goals**:

- SC-001: 1 000 entradas de Security Analysis en menos de 30 minutos (unos 5 con destinos variados,
  R6).
- SC-003: el p95 de las peticiones individuales no empeora más de un 10 % con dos lotes máximos en
  marcha.
- Crear un lote de 1 000 entradas responde en menos de 1 s: una transacción y un incremento en Valkey.

**Constraints**:

- Entradas y resultados borrados a las 24 horas de terminar, y nunca más de 48 desde la creación
  (FR-040, R10).
- Ninguna URL de lotes en logs, trazas, métricas ni errores; como mucho el dominio registrable
  (FR-042).
- Cada entrada se analiza con la misma protección SSRF y los mismos plazos que su endpoint (FR-010).
- Las herramientas individuales siguen funcionando si PostgreSQL o el proceso de trabajo caen
  (FR-045).
- El núcleo no conoce lotes, organizaciones ni planes (FR-046).

**Scale/Scope**:

- 2 tablas, 6 operaciones nuevas en `/v1`, 3 códigos de contrato, 1 orden de CLI, 1 proceso de
  trabajo y ninguna página web.
- Con el plan inicial, como mucho 10 000 entradas por organización y día y 3 lotes a la vez.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. Herramientas modulares | Ninguna herramienta cambia. El lote usa el registro común: admite cualquier `ToolId`, y una herramienta nueva entra en los lotes sin tocar su código (R3) | ✅ |
| II. Corrección según estándares | Cada entrada se valida con el esquema de su endpoint y da el mismo resultado o el mismo error explícito (R4). 202 para un trabajo aceptado y no terminado, 404, 409 y 503 con códigos estables (R11) | ✅ |
| III. Minimalismo funcional | Sin interfaz nueva: los lotes son solo de la API | ✅ |
| IV. API-first y SaaS | Seis operaciones nuevas en `/v1`, sin versión nueva ni cambios en las existentes. La cuota de lotes es parte del plan, en la capa de cuotas; mismas cabeceras `RateLimit-*` y mismo `quota.exceeded` (R7). Los procesos siguen sin estado: el estado de los lotes está en PostgreSQL. Cada resultado guarda su `catalogVersion` | ✅ |
| V. Privacidad y seguridad | Guardar URLs lo pide el cliente al crear el lote, y solo durante 24 horas desde que termina (FR-040, FR-041). El cliente puede borrarlo antes. Ninguna herramienta las muestra al operador (R8). Protección SSRF completa en cada entrada, la misma de los endpoints, y el proceso de trabajo detrás de `egress-guard` (R2). Límite por destino para que un lote no sature a un tercero (R6). `docs/privacidad.md` antes de activarlo para terceros (FR-044) | ✅ |
| VI. Calidad con pruebas | Pruebas primero en `batch/`; integración con PostgreSQL real en CI; equivalencia con los endpoints para las diez herramientas; prueba de reinicio a mitad de lote (R13) | ✅ |
| VII. Simplicidad | Sin dependencias nuevas: la cola es una tabla del PostgreSQL que ya existe (R1). Un proceso más de la misma imagen, justificado por SC-003 (R2). Sin avisos, sin informes, sin SDK | ✅ |
| VIII. Adaptadores delgados | Las rutas de lotes validan, identifican (con clave obligatoria), aplican la cuota, invocan `batch/service.ts` y responden. Organizar un lote no es una regla de URLs: es plataforma, como las cuotas y las claves, y vive en `apps/api/src/batch/`. El análisis de cada entrada lo hace el núcleo a través de `invokeTool()`, igual que en las rutas (R3) | ✅ |
| IX. Fronteras explícitas | Un solo dueño del esquema, `apps/api`; el proceso de trabajo y la CLI son el mismo servicio. Migración `0002-batches` con `down`. Modos de fallo declarados: 503 `batch.unavailable` (R11). Los tipos del SDK se regeneran del contrato (R12) | ✅ |
| X. Datos declarativos versionados | La cuota de lotes es una sección de `plans.json`, validada por su esquema (R7). Tres códigos nuevos de contrato; ninguno existente cambia | ✅ |
| Restricciones (rendimiento, i18n) | SC-003 protege los 200 ms de las transformaciones; las páginas y su presupuesto de JS no cambian. Los textos se añaden al recoger con `?lang` (R9) | ✅ |

**Desviación de `docs/arquitectura.md`** (no de la constitución): la tabla de la versión 3 nombra «arq
(Python) o BullMQ (Node)» como cola de trabajos. El plan usa PostgreSQL por las razones de research
R1. `CLAUDE.md` pide preguntar antes de desviarse de ese documento: la persona eligió esta opción el
2026-11-17. El documento se enmienda en la primera tarea de la fase de base, antes que el código. La
misma tarea añade a §2 el proceso de trabajo y a §5 que la fila de PostgreSQL cubre también la cola.

**Ajuste de la spec**: FR-043 decía que el operador no debe «poder» leer entradas ni resultados.
Quien administra el servidor tiene acceso técnico a la base de datos, y la spec no pedía cifrarlas
(R8). Se precisó como «ninguna herramienta ni interfaz MUST mostrar…», que es lo que el plan puede
garantizar, y `docs/privacidad.md` lo dirá así.

**Resultado de la puerta (antes de la fase 0)**: PASA, con la desviación de la arquitectura decidida
y documentada.

**Revisión tras la fase 1**: PASA.

- El modelo de datos solo guarda URLs en dos columnas de `batch_items`, que se borran en cascada con
  su lote y nunca viven más de 48 horas. `batches` no tiene ninguna columna para URLs.
- El contrato solo añade cosas: seis operaciones, tres códigos y una sección de los planes. Ningún
  endpoint existente cambia de respuesta.
- La CLI gana una orden de lectura sin entradas ni resultados.

## Project Structure

### Documentation (this feature)

```text
specs/005-batch-analysis/
├── plan.md              # Este archivo
├── research.md          # Fase 0: decisiones técnicas (R1–R13)
├── data-model.md        # Fase 1: tablas, estados, cuota y ciclo de vida
├── quickstart.md        # Fase 1: guía de validación
├── contracts/
│   └── api-batches.md   # Operaciones de /v1/batches, errores y la orden batch list
├── checklists/
│   └── requirements.md
└── tasks.md             # Fase 2 (/speckit-tasks; no lo crea este comando)
```

### Source Code (repository root)

Solo los directorios nuevos (`+`) o modificados (`~`); el resto es el árbol de las features
[001](../001-mvp-url-toolkit/plan.md), [002](../002-v2-network-analysis/plan.md) y
[003](../003-api-keys/plan.md).

```text
apps/api/
├── src/
│   ├── batch/                         + lotes (plataforma, no núcleo)
│   │   ├── store.ts                   + interfaz BatchStore y versión en memoria para pruebas
│   │   ├── service.ts                 + crear, consultar, listar, recoger, cancelar y borrar (R4, R9)
│   │   ├── scheduler.ts               + turnos entre lotes, concurrencia y límite por destino (R6)
│   │   ├── worker.ts                  + proceso de trabajo: reclamar, analizar, escribir (R2, R5)
│   │   └── retention.ts               + vencimientos y lotes atascados (R10)
│   ├── db/
│   │   ├── migrations/0002-batches.ts + batches y batch_items (up y down)
│   │   ├── batch-store.ts             + BatchStore sobre PostgreSQL con SKIP LOCKED
│   │   ├── migrate.ts                 ~ registra 0002-batches
│   │   └── schema.ts                  ~ tablas nuevas en la interfaz Database
│   ├── tools/invoke.ts                + invokeTool(): contexto de cada herramienta en un solo sitio (R3)
│   ├── routes/v1/
│   │   ├── batches.ts                 + las seis operaciones (contracts/api-batches.md)
│   │   ├── shared.ts                  ~ identify() con clave obligatoria para los lotes (auth.missing)
│   │   └── {clean,…,security}.ts      ~ el paso 4 llama a invokeTool()
│   ├── quota/
│   │   ├── plans.json                 ~ sección batch en organization (R7)
│   │   ├── plans.schema.json          ~ valida la sección batch
│   │   ├── plans.ts                   ~ batchLimitsFor()
│   │   ├── store.ts                   ~ increment() con cantidad
│   │   ├── limiter.ts                 ~ consume() de N usos, en un solo paso
│   │   └── types.ts                   ~ grupo batch
│   ├── admin/cli.ts                   ~ orden batch list (R8)
│   ├── app.ts                         ~ AppDeps con batchStore; límite de 2 MiB solo en /v1/batches
│   └── server.ts                      ~ borrado de lotes vencidos al arrancar y cada 5 min
├── tests/
│   ├── unit/batch/                    + servicio, turnos, límite por destino, conservación
│   ├── integration/                   + PostgreSQL: cola, arrendamiento, reinicio, borrado, cuota simultánea
│   │                                  ~ privacy.test.ts: ninguna URL de lotes en logs ni trazas
│   ├── contract/                      + operaciones de lotes; ~ las existentes sin cambios
│   └── batch-equivalence.test.ts      + SC-002: diez herramientas, lote frente a endpoint
├── scripts/batch-load.ts              + medición de SC-001 y SC-003, fuera de CI
└── package.json                       ~ script worker; dev arranca API y proceso de trabajo

packages/
├── contracts/src/errors.ts            ~ batch.not-found, batch.finished, batch.unavailable; auth.missing en uso
├── contracts/src/v1/batches.ts        + esquemas de petición y respuesta de los lotes
├── contracts/src/openapi.ts           ~ seis operaciones con la etiqueta batches
├── contracts/openapi.json             ~ regenerado
└── sdk/src/generated/openapi.ts       ~ regenerado (pnpm --filter @urlkit/sdk generate), sin métodos nuevos

docker-compose.yml                     ~ servicio batch-worker (full, selfhosted), redes internal y egress
infrastructure/
├── README.md                          ~ el proceso de trabajo: arranque, registros, qué hacer si cae
└── check-selfhosted.sh                ~ batch-worker en marcha y su salida bloqueada por egress-guard

docs/
├── arquitectura.md                    ~ tabla v3 (cola en PostgreSQL), §2 y §5 (R1)
└── privacidad.md                      ~ qué se guarda de un lote, 24 h, quién lo ve y cómo borrarlo

CLAUDE.md                              ~ estado de la v3; batch-worker y la primera tabla con URLs
```

**Structure Decision**: todo queda en `apps/api`, dueño del esquema, y en `packages/contracts`. No hay
paquete ni servicio nuevos: el proceso de trabajo es otro punto de entrada del mismo paquete, como la
CLI. `packages/core` no cambia y `pnpm boundaries` sigue comprobando que no importa nada de la API.
`batch/` no importa `routes/`: las rutas y el proceso de trabajo dependen de `batch/` y de
`tools/invoke.ts`, nunca al revés.

## Delivery Order

Incrementos utilizables, en el orden de la spec (Principio VII):

1. **Base**:
   - enmendar `docs/arquitectura.md` (R1);
   - migración `0002-batches` y `BatchStore` (memoria y PostgreSQL);
   - `invokeTool()` y las diez rutas pasadas a él, con las pruebas actuales en verde;
   - códigos nuevos y esquemas de `batches` en el contrato; SDK regenerado.
2. **P1, enviar y recoger**:
   - `POST /v1/batches`, `GET /v1/batches/{id}` y `GET /v1/batches/{id}/results`;
   - proceso de trabajo con reclamación, arrendamiento y reintento;
   - cuota de lotes en `plans.json` y en el limitador;
   - prueba de equivalencia de las diez herramientas (SC-002).
3. **P2, seguir, cancelar y borrar**:
   - `GET /v1/batches`, `POST /v1/batches/{id}/cancel` y `DELETE /v1/batches/{id}`;
   - conservación de 24 horas y cancelación de lotes atascados;
   - parada de los lotes de organizaciones desactivadas (FR-026).
4. **P3, equidad y aislamiento**:
   - turnos entre lotes y límite por destino;
   - servicio `batch-worker` en Compose y en `check-selfhosted.sh`;
   - prueba de reinicio a mitad de lote (SC-004) y medición de SC-001 y SC-003.
5. **Cierre**:
   - `docs/privacidad.md`, `infrastructure/README.md` y la orden `batch list`;
   - quickstart y puertas de calidad;
   - `CLAUDE.md`.

## Complexity Tracking

Sin infracciones de la constitución que justificar. La única pieza nueva de despliegue es el
proceso `batch-worker`, de la misma imagen, que exige SC-003 (R2). La desviación de la cola (PostgreSQL
en lugar de BullMQ o arq) está justificada en research R1 y la decidió la persona.
