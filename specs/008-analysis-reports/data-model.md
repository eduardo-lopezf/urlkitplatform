# Data Model: informes (008)

Esta parte **no añade tablas ni columnas** y no tiene migración. Un informe existe solo mientras se
escribe la respuesta (research R1). Lo que sigue son las estructuras en memoria, lo que se lee de las
tablas existentes y lo que gana el plan.

## Lo que se lee

| Fuente | Tabla | Qué | Cómo |
|---|---|---|---|
| Historial (007) | `history_entries` | `id`, `tool`, `domain`, `primary_url`, `input`, `result`, `saved_at` de las entradas de la cuenta que cumplen los filtros | Una transacción `REPEATABLE READ`: recuento y, si cabe, las entradas por páginas (orden `saved_at DESC, id DESC`, el de la lista) |
| Lote (005) | `batches`, `batch_items` | El lote de la organización y todas sus entradas: `position`, `status`, `input`, `result` | Por páginas en orden de `position`. `input` es `null` en las entradas que no pasaron la validación; esas filas no tienen URL y llevan su error |

**Cambios en los almacenes** (solo lectura, sin cambiar los contratos de la 005 y la 007):

- `HistoryStore.select(accountId, filter, onEntry)`: la selección completa en una instantánea, con el
  recuento primero (`{ total }`) para comprobar el máximo antes de leer las entradas. La versión en
  memoria copia la lista antes de recorrerla.
- `BatchStore.reportItems(organizationId, id, from, limit)`: como `items()`, con `input`. `items()` y la
  respuesta de `GET /v1/batches/{id}/results` no cambian.

Nada de esto escribe: la prueba de SC-004 compara las tablas y Valkey antes y después (R8).

## Estructuras en memoria

### Informe

| Campo | Tipo | Notas |
|---|---|---|
| `format` | `'1.0.0'` | Versión del formato del informe (R11). Va en el documento, en la columna `report_format` y en la cabecera `URLkit-Report-Format` |
| `source` | `{ kind: 'history' }` \| `{ kind: 'batch', id, tool, status }` | FR-010 |
| `selection` | `{ tool?, domain?, from?, to? }` (historial) \| `'all'` (lote) | Los filtros ya normalizados, como los aplica la lista |
| `generatedAt` | fecha ISO 8601, UTC | Del reloj inyectado |
| `lang` | `'es' \| 'en'` | El texto del informe; los códigos son los mismos |
| `count` | entero ≥ 1 | Nunca 0 (FR-005) |
| `versions` | lista de `catalogVersion` distintas, ordenadas | Si hay más de una, el documento dice que mezcla versiones (edge case) |
| `summary` | Resumen | Ver abajo |
| `rows` | Fila[] | En el orden de la fuente (FR-012) |

### Fila

| Campo | Tipo | Notas |
|---|---|---|
| `position` | entero ≥ 1 | Orden en el informe; en un lote, la posición de envío + 1 |
| `tool` | `ToolId` | |
| `at` | fecha ISO 8601 | Historial: `saved_at`. Lote: `finishedAt` del lote |
| `url` | texto \| `null` | `primary_url` del historial, o el campo principal del `input` del lote (`ITEM_FIELDS[tool][0]`); `null` si la entrada del lote no era válida |
| `domain` | texto \| `null` | Historial: `domain`. Lote: el `registrableDomain` que devuelve `analyzeHost` del núcleo sobre `url`, como hace la 007 al guardar |
| `status` | `'done' \| 'error' \| 'skipped'` | Historial: siempre `done`. Lote: el de la entrada |
| `error` | `MessageRef` \| `null` | Solo en `error` |
| `catalogVersion` | texto \| `null` | El que declare el resultado |
| `cells` | registro de columnas propias de la herramienta | Valores, códigos y parámetros, sin texto (research R3) |

### Resumen

| Campo | Notas |
|---|---|
| `byTool` | entradas por herramienta, en el orden fijo de las diez |
| `byDomain` | los diez dominios con más entradas, de más a menos (empate: alfabético), y `others` |
| `byStatus` | solo en lotes: `done`, `error`, `skipped`; y por código de error |
| `highlights` | por herramienta presente, las cifras de la columna «Lo que cuenta el resumen» de R3 |

**Regla** (FR-013): cada cifra del resumen es una suma sobre `rows`; la prueba recalcula todas desde
las filas.

## Plan (`apps/api/src/quota/plans.json`)

| Clave | `trial` | `organization` | Anónimo | Notas |
|---|---|---|---|---|
| `report.maxEntries` | 1 000 | 10 000 | — | Sección opcional; un plan sin ella responde `403 report.unavailable`. Igual al máximo del historial del plan |
| grupo `reports` | 30/hora | 30/hora | 30/hora (solo valor por defecto) | Sujeto: la cuenta (historial) o la organización (lote) |

`plans.schema.json` valida la sección y el grupo; `reportLimitsFor(plan)` la devuelve y `limitsOf`
la excluye de los límites de las herramientas, como `history`.

## Validación de las consultas

| Operación | Parámetro | Regla |
|---|---|---|
| Las dos | `format` | Obligatorio: `html` o `csv` |
| Las dos | `lang` | `es` o `en`. En la cuenta, obligatorio (la web siempre lo envía); en los lotes, `en` si falta |
| Historial | `tool`, `domain`, `from`, `to` | Exactamente las de `GET /v1/account/history` (007), con su normalización; sin `cursor` ni `limit` |
| Lote | `id` | Como en la 005: cualquier `id` que no sea de un lote de la organización es 404 |
