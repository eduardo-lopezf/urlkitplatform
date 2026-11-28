# Contract: `/v1/account/history`

Operaciones nuevas de la API pública, con la etiqueta `account` en `/v1/openapi.json` y el esquema de
seguridad `accountSession` de la 006. Los esquemas se declaran en
`packages/contracts/src/v1/history.ts` con Zod, como el resto de `/v1` (Principio IX). Ningún
endpoint existente cambia. Decisiones en [research.md](../research.md).

## Comunes

- **Credencial, CORS, sin sesión, almacén no disponible y cuerpos de error**: como en
  [la 006](../../006-user-accounts/contracts/api-account.md#comunes). Una clave `uk_` es
  `401 auth.invalid` (FR-015).
- **Límites**: guardar cuenta en `history-save` (data-model.md); el resto, en `account`. Mismas
  cabeceras `RateLimit-*` y `429 quota.exceeded`.
- **Plan sin historial** (una organización cuyo plan no tiene sección `history`):
  `403 history.unavailable`.

## Esquemas

- **`TOOL_RESULTS`** (nuevo, en `packages/contracts/src/v1/batches.ts` junto a `TOOL_REQUESTS`): el
  esquema de respuesta 200 de cada herramienta (`CleanResultSchema`, `ParsedUrlSchema`, …). Lo usan
  el historial y, sin cambiar su contrato, los lotes.
- **`HistoryEntry`**: `{ id, tool, domain, primaryUrl, input, result, savedAt }`, donde `input` y
  `result` son la unión discriminada por `tool` de `TOOL_REQUESTS` y `TOOL_RESULTS`.
- **`HistoryEntrySummary`**: `{ id, tool, domain, primaryUrl, savedAt }`.

## Guardar

### `POST /v1/account/history`

Cuerpo: `{ id: uuid, tool, input, result }`.

| Estado | Cuándo | Cuerpo |
|---|---|---|
| 201 | Guardada | `HistoryEntrySummary` |
| 200 | El `id` ya existía en esta cuenta (R6): no se crea otra | `HistoryEntrySummary` de la existente |
| 400 | `tool` desconocida, o `input` o `result` no cumplen su esquema | `request.invalid` |
| 400 | El cuerpo supera el mayor `maxEntryBytes` de todos los planes más 16 KB (lo corta el límite de cuerpo antes de leerlo) | `request.too-large` |
| 403 | Organización desactivada (FR-008) | `account.organization-inactive` |
| 403 | El plan no tiene historial | `history.unavailable` |
| 409 | Historial lleno (FR-006) | `history.full`, con `message.params.max` |
| 409 | El `id` existe en otra cuenta | `history.id-conflict` |
| 413 | `{ input, result }` supera `maxEntryBytes` | `history.entry-too-large`, con `message.params.max` |
| 429 | Límite `history-save` | `quota.exceeded` |

## Consultar

### `GET /v1/account/history`

Consulta: `tool`, `domain` (un dominio o una URL; se normaliza al dominio registrable), `from` y `to`
(fechas ISO 8601, inclusivas), `cursor`, `limit` (1–100, 50 por defecto).

| Estado | Cuerpo |
|---|---|
| 200 | `{ items: HistoryEntrySummary[], nextCursor?: string, total: number, max: number }`, de la más reciente a la más antigua. `total` y `max` son las entradas que tiene y las que admite su plan |
| 400 | `request.invalid` (filtro mal formado o cursor no válido) |

### `GET /v1/account/history/{id}`

| Estado | Cuerpo |
|---|---|
| 200 | `HistoryEntry` |
| 404 | `history.not-found` (no existe o es de otra cuenta: no se distingue) |

### `GET /v1/account/history/export`

| Estado | Cuerpo |
|---|---|
| 200 | `application/json`, con `Content-Disposition: attachment; filename="urlkit-history-<fecha>.json"`: `{ exportedAt, entries: HistoryEntry[] }`, de la más antigua a la más reciente. Se escribe por partes (R7) |

Con una organización desactivada, consultar y descargar siguen funcionando (FR-008).

## Borrar

### `DELETE /v1/account/history/{id}`

| Estado | Cuerpo |
|---|---|
| 204 | Borrada |
| 404 | `history.not-found` |

### `DELETE /v1/account/history`

Cuerpo: `{ "confirm": "delete-all" }`.

| Estado | Cuerpo |
|---|---|
| 200 | `{ deleted: number }` |
| 400 | `account.confirm-mismatch` si falta la confirmación o no es esa |

## Códigos nuevos (`packages/contracts/src/errors.ts`)

| Código | Estado | Significado |
|---|---|---|
| `history.full` | 409 | El historial tiene el máximo de entradas del plan; hay que borrar alguna |
| `history.entry-too-large` | 413 | La entrada supera el tamaño máximo del plan |
| `history.id-conflict` | 409 | El identificador de la entrada ya está en uso |
| `history.not-found` | 404 | No hay ninguna entrada con ese identificador en la cuenta |
| `history.unavailable` | 403 | El plan de la organización no tiene historial |

Cada código tiene su texto en `packages/i18n` (es y en), con la prueba de paridad.

## Web (`apps/web`)

- **Botón** `SaveToHistory.vue` bajo el resultado de las diez herramientas (R2). Solo la petición
  `POST /v1/account/history` confirmada lleva `Authorization`.
- **Página** `/[lang]/account/history`, con su isla `HistoryIsland.vue`: lista con filtros, entrada
  abierta en `#e=<id>` (el identificador va en el fragmento, como el token del enlace de la 006),
  «Volver a analizar» con `toolHref(lang, tool, input)` de `lib/share.ts`, descarga y borrado.
- **Página de la cuenta**: un enlace «Historial» con el número de entradas y el máximo.

## CLI del operador (`apps/api/src/admin/cli.ts`)

- `account list` gana la columna `history` con el número de entradas de cada cuenta. Ninguna orden
  muestra su contenido (FR-030).
