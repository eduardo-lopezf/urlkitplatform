# Data Model: Versión 3, tercera parte — análisis por lotes

Las tablas de la 003 ([data-model](../003-api-keys/data-model.md)) no cambian. Esta parte añade dos
tablas al mismo esquema, propiedad de `apps/api`, y una sección a los planes. Es la primera vez que el
producto guarda URLs: solo en `batch_items`, y como mucho 48 horas. Decisiones en
[research.md](./research.md).

## Tablas (PostgreSQL, migración `0002-batches`)

### `batches`

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` | Clave primaria, generada al crear. Es el identificador público del lote |
| `organization_id` | `uuid` | Obligatorio, clave foránea a `organizations.id` |
| `key_id` | `text` | Obligatorio, clave foránea a `api_keys.id`: la clave con que se creó, para el consumo (R8) |
| `tool` | `text` | Obligatorio, uno de los diez `ToolId` |
| `options` | `jsonb` | Las opciones comunes validadas (`mode`, `keep`, `scope`…), o `{}`. Nunca URLs: el esquema de cada herramienta no tiene opciones que lo sean (R4) |
| `status` | `text` | `queued`, `running`, `completed` o `cancelled` |
| `item_count` | `integer` | 1 … `itemsPerBatch` del plan |
| `done_count` | `integer` | Entradas con resultado, ≥ 0 |
| `error_count` | `integer` | Entradas con error, ≥ 0. `done_count + error_count ≤ item_count` |
| `created_at` | `timestamptz` | Obligatorio |
| `started_at` | `timestamptz` | Primera entrada reclamada |
| `finished_at` | `timestamptz` | Solo en `completed` y `cancelled` |
| `expires_at` | `timestamptz` | `created_at + 48 h` al crear; `finished_at + 24 h` al terminar (R10) |
| `last_claimed_at` | `timestamptz` | Para los turnos entre lotes (R6) |

Índices: `(organization_id, created_at DESC)` para listar; `(expires_at)` para el borrado; parcial
sobre `status IN ('queued', 'running')` para los turnos y el recuento de lotes simultáneos.

### `batch_items`

| Columna | Tipo | Reglas |
|---|---|---|
| `batch_id` | `uuid` | Clave foránea a `batches.id`, `ON DELETE CASCADE` |
| `position` | `integer` | 0 … `item_count - 1`, en el orden de envío |
| `input` | `jsonb` | La entrada efectiva (`{ ...options, ...item }`). **Contiene la URL.** Nulo en las entradas que no cumplían el esquema (R4) |
| `status` | `text` | `pending`, `running`, `done`, `error` |
| `result` | `json` | En `done`, la respuesta 200 del endpoint, sin textos; en `error`, su `ToolError`. **Puede contener URLs**. `json` y no `jsonb`, para conservar el orden de las claves de la respuesta del endpoint (SC-002; corregido al implementar) |
| `attempt` | `integer` | Intentos de análisis, 0 … 3 (R5) |
| `lease_until` | `timestamptz` | Solo en `running`: hasta cuándo es de quien la reclamó |
| `finished_at` | `timestamptz` | Solo en `done` y `error` |

Clave primaria: `(batch_id, position)`. Índice parcial sobre `(batch_id, position)` con
`status IN ('pending', 'running')` para reclamar.

Las URLs solo pueden estar en `input` y `result`. Las dos columnas desaparecen con su lote: al
borrarlo el cliente, al vencer `expires_at` o al desactivarse la organización y vencer su plazo.

### `usage_daily` (de la 003, sin cambios de esquema)

Gana dos usos (R8):

- cada entrada analizada suma uno en el grupo de su herramienta (`local`, `inspect`, `headers`…),
  con el `key_id` del lote;
- cada lote creado suma uno en el grupo `batch`.

## Estados

```text
Lote:     queued ──► running ──► completed
             │          │
             └──────────┴──► cancelled        (el cliente, el plazo de 24 h sin terminar,
                                                o la organización desactivada: FR-026)

Entrada:  pending ──► running ──► done | error
             ▲           │
             └───────────┘   arrendamiento vencido, attempt < 3 (R5)
          running con attempt = 3 y vencido ──► error (internal.error)
```

- Un lote pasa a `running` al reclamarse su primera entrada, y a `completed` cuando no le queda
  ninguna `pending` ni `running`.
- Al cancelarse, sus entradas `pending` se quedan como están y se muestran como `skipped` al
  recogerlas (R9). Una `running` puede terminar y su resultado se guarda.
- `completed` y `cancelled` son finales: cancelar otra vez responde 409 `batch.finished`.
- Borrar no es un estado: la fila desaparece y cualquier consulta responde 404 `batch.not-found`.

## Planes (`apps/api/src/quota/plans.json`)

```text
Plan
├── id
├── limits: { [bucket]: { hour?, day? } }       (de la 003, sin cambios)
└── batch?: {                                   (nuevo; sin él, el plan no admite lotes)
      itemsPerDay: n,                           entradas reservadas por día, todas las herramientas
      itemsPerBatch: n,
      concurrentBatches: n                      lotes queued o running a la vez
    }
```

| Plan | `itemsPerDay` | `itemsPerBatch` | `concurrentBatches` |
|---|---|---|---|
| `anonymous` | — (sin lotes) | — | — |
| `organization` | 10 000 | 1 000 | 3 |

`limits` gana además el grupo `batches` (por hora): las peticiones a `/v1/batches` que no crean un
lote. `organization` tiene 3 600 y `anonymous` 60, que solo pagan los intentos con clave no válida
(research R7, añadido al implementar).

`batch` no hereda de `anonymous` como `limits` (003, FR-025): un plan sin sección `batch` no admite
lotes. Ningún plan concede lotes ilimitados (FR-031).

## Cuota diaria (Valkey)

Clave: `quota:batch:day:<inicio de la ventana>:organization:<id>`, con el limitador de la 003. Al
crear un lote se suma `item_count` de una vez; si el total pasa de `itemsPerDay`, se deshace y la
petición recibe 429 (R7).

## Identidad de una petición a `/v1/batches`

```text
Sin cabecera Authorization  →  401 auth.missing, WWW-Authenticate: Bearer        (R11)
Bearer no válida            →  401 auth.invalid, consumiendo cuota anónima        (003, R8)
Bearer válida               →  organización: ve y gestiona solo sus lotes          (FR-025)
Base de datos no disponible →  503 auth.unavailable o batch.unavailable           (003 R8, R11)
```

## Lo que no se guarda

- Ninguna URL fuera de `batch_items`, ni en `batches`, ni en `usage_daily`, ni en Valkey.
- Textos localizados: los resultados son códigos y se localizan al recogerlos (R9).
- Nada de un lote después de `expires_at`.
