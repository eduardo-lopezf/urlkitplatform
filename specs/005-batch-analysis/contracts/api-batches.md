# Contract: `/v1/batches`

Seis operaciones nuevas de la API pública, con la etiqueta `batches` en `/v1/openapi.json`. Los
esquemas se declaran en `packages/contracts/src/v1/batches.ts` con Zod y se publican desde ahí,
como el resto de `/v1` (Principio IX). Ningún endpoint existente cambia. Decisiones en
[research.md](../research.md).

## Comunes a todas

- **Autenticación obligatoria**: `Authorization: Bearer <clave>`.
  - Sin cabecera: 401 `auth.missing`, con `WWW-Authenticate: Bearer`.
  - Cabecera no válida: 401 `auth.invalid`, como en las herramientas (003).
  - Clave no verificable: 503 `auth.unavailable`, `Retry-After: 30` (003).
- **Visibilidad**: una organización solo ve sus lotes, con cualquiera de sus claves activas. Un lote
  inexistente, borrado o de otra organización responde 404 `batch.not-found`, con el mismo cuerpo
  en los tres casos.
- **Almacén no disponible**: 503 `batch.unavailable`, `Retry-After: 30`.
- **Límite de uso**: todas las operaciones menos la creación cuentan en el grupo `batches` del plan
  (3 600 por hora en `organization`), con las cabeceras `RateLimit-*` de siempre; al agotarlo, 429
  `quota.exceeded` con `Retry-After`. Un 401 `auth.invalid` consume un uso del grupo `batches` anónimo
  (60 por hora), como en las herramientas (003, FR-027). Crear un lote cuenta contra la cuota diaria
  de entradas, no contra este grupo. Añadido al implementar (Principio V: todo endpoint público
  limita la tasa), research R7.
- **Cuerpos de error**: `ToolError` (`code`, `message`, `retryAfterSeconds` opcional), como el resto
  de `/v1`.
- **CORS**: sin cambios. Los lotes son de servidor a servidor; la web no los usa.

## `Batch`

```text
Batch
├── id: string (uuid)
├── tool: ToolId                  'clean' | 'parse' | 'diff' | 'explain' | 'inspect' |
│                                 'headers' | 'metadata' | 'tls' | 'dns' | 'security'
├── status: 'queued' | 'running' | 'completed' | 'cancelled'
├── counts: { total, done, error, pending }
├── createdAt: date-time
├── finishedAt?: date-time         solo en completed y cancelled
└── expiresAt: date-time           cuándo se borrará solo; solo puede adelantarse (R10)
```

`Batch` nunca incluye las entradas ni las opciones.

## `POST /v1/batches` — crear

**Cuerpo** (hasta 2 MiB; por encima, 400 `request.too-large`):

```json
{
  "tool": "security",
  "options": {},
  "items": [{ "url": "https://example.com/" }, { "url": "https://example.org/a" }]
}
```

- `tool`: uno de los diez `ToolId`.
- `options`: opcional; los campos de la herramienta que no son de cada entrada (`mode` y `keep` en
  `clean`, `options` en `diff`, `scope` en `dns`).
- `items`: de 1 a `itemsPerBatch` elementos; cada uno, los campos propios de la entrada (`url`; `a` y
  `b` en `diff`; `target` en `tls` y `dns`).
- Cada entrada efectiva es `{ ...options, ...item }` y se valida con el esquema de petición del
  endpoint de esa herramienta. Si no lo cumple, esa entrada se guarda ya terminada con el error
  `request.invalid` y el lote sigue (R4).

**Respuestas**:

| Estado | Cuándo | Cuerpo y cabeceras |
|---|---|---|
| 202 | Lote creado | `Batch`; `Location: /v1/batches/{id}`; `RateLimit-*` de la cuota diaria de lotes |
| 400 | `tool` desconocida, `items` vacía o con más de `itemsPerBatch`, `options` no válidas, JSON mal formado | `request.invalid` |
| 400 | Cuerpo de más de 2 MiB | `request.too-large` |
| 401 | Sin clave o clave no válida | `auth.missing` o `auth.invalid` |
| 429 | Las entradas no caben en lo que queda de `itemsPerDay`, o hay ya `concurrentBatches` lotes en cola o en curso | `quota.exceeded`, `Retry-After` (fin de la ventana diaria, o 60 s en el caso de lotes simultáneos), `RateLimit-*` |
| 503 | Clave no verificable o almacén no disponible | `auth.unavailable` o `batch.unavailable` |

El plan anónimo no admite lotes, pero eso no se ve nunca: sin clave la respuesta ya es 401.

## `GET /v1/batches` — listar

Consulta: `cursor` (opaco, de la respuesta anterior) y `limit` (1–100, 20 por defecto).

200: `{ batches: Batch[], nextCursor?: string }`, del más reciente al más antiguo, solo los que
siguen existiendo.

## `GET /v1/batches/{id}` — estado

200: `Batch`. 404 `batch.not-found`.

## `GET /v1/batches/{id}/results` — resultados

Consulta: `cursor` (posición inicial, entero ≥ 0, 0 por defecto), `limit` (1–500, 100 por defecto) y
`lang` (`es` | `en`, opcional, como en las herramientas).

200:

```text
{
  batch: Batch,
  items: [
    { position: 0, status: 'done',    result: <respuesta 200 del endpoint de la herramienta> },
    { position: 1, status: 'error',   error: ToolError },
    { position: 2, status: 'pending' },          lote en cola o en curso
    { position: 3, status: 'skipped' }           lote cancelado: no se llegó a analizar
  ],
  nextCursor?: number                            posición siguiente, si quedan
}
```

- Las entradas van en orden de posición, todas las del intervalo, terminadas o no (R9).
- `result` y `error` son exactamente lo que devolvería el endpoint para esa entrada, con
  `catalogVersion` cuando la herramienta lo declara (SC-002). Con `lang`, llevan también los textos.
- Una entrada en análisis en ese momento se muestra como `pending`.

404 `batch.not-found`.

## `POST /v1/batches/{id}/cancel` — cancelar

| Estado | Cuándo | Cuerpo |
|---|---|---|
| 200 | Estaba en cola o en curso; ya no se analiza ninguna entrada más | `Batch` con `status: cancelled` |
| 409 | Ya estaba terminado o cancelado | `batch.finished`; el lote no cambia |
| 404 | No existe para esta organización | `batch.not-found` |

Cancelar no devuelve cuota (R7).

## `DELETE /v1/batches/{id}` — borrar

204 sin cuerpo: el lote, sus entradas y sus resultados se han borrado y no se pueden recuperar. Se
puede borrar en cualquier estado. 404 `batch.not-found` si ya no existe.

## Códigos nuevos (`packages/contracts/src/errors.ts`)

| Código | Estado | Significado |
|---|---|---|
| `auth.missing` | 401 | Ya estaba reservado (003, R8). La operación exige clave y la petición no trae `Authorization` |
| `batch.not-found` | 404 | El lote no existe para esta organización: nunca existió, se borró, venció o es de otra |
| `batch.finished` | 409 | El lote ya terminó o se canceló; la operación no cambia nada |
| `batch.unavailable` | 503 | El almacén de lotes no responde; reintenta pasados los segundos de `Retry-After`. Las herramientas individuales no se ven afectadas |

Como el resto de códigos de contrato, no tienen textos en `packages/i18n`: `?lang` solo localiza los
mensajes de las herramientas (003, T012).

## CLI del operador (`apps/api/src/admin/cli.ts`)

Una orden nueva, con la forma de las de la 003 ([admin-cli](../../003-api-keys/contracts/admin-cli.md)):

```text
batch list [--org <id|nombre>] [--json]
```

Muestra los lotes existentes: `id`, organización, herramienta, estado, `total`, `done`, `error`,
`createdAt` y `expiresAt`. Nunca las entradas, las opciones ni los resultados (FR-043). Código de
salida 0; 1 si la organización no existe; 2 si la base de datos no responde, como el resto de
órdenes.
