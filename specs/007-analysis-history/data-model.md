# Data Model: Versión 3, quinta parte — historial personal

Las tablas de la 003, la 005 y la 006 no cambian. Esta parte añade una tabla al mismo esquema,
propiedad de `apps/api`, una sección a los planes y un grupo al limitador. Es la segunda tabla con
URLs, después de `batch_items`, y la única que las guarda sin plazo, porque la persona lo pidió
(Principio V). Decisiones en [research.md](./research.md).

## Tabla (PostgreSQL, migración `0004-history`)

### `history_entries`

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` | Clave primaria. Lo genera la página al confirmar (R6) |
| `account_id` | `uuid` | Obligatorio, clave foránea a `accounts.id`, `ON DELETE CASCADE` (FR-022) |
| `tool` | `text` | Obligatorio; uno de los diez identificadores de `ToolId` |
| `domain` | `text` | Dominio registrable de la URL principal, calculado con `analyzeHost` del núcleo (R4). Si no tiene (una IP, un nombre sin sufijo público), el host en ASCII. Nulo solo si la URL no se puede analizar (un resultado de URL Parser con una entrada no especial, por ejemplo) |
| `primary_url` | `text` | La URL principal de la entrada (`url`; `a` en diff; `target` en tls y dns), para la lista. **Dato que la persona pidió guardar** |
| `input` | `json` | Cuerpo de petición de la herramienta, validado con `TOOL_REQUESTS[tool]` |
| `result` | `json` | Respuesta 200 de la herramienta, validada con `TOOL_RESULTS[tool]`. Incluye sus versiones (`catalogVersion` y demás). `json` y no `jsonb`, como `batch_items.result` (005): conserva el orden de las claves que dio la herramienta, que algunos resultados muestran tal cual |
| `size_bytes` | `integer` | Bytes de `{ input, result }` serializado; ≤ `maxEntryBytes` del plan |
| `saved_at` | `timestamptz` | Obligatorio; lo pone la API |

**Índices**:

- `(account_id, saved_at desc, id)` para la lista y su cursor;
- `(account_id, domain)` y `(account_id, tool)` para los filtros.

**Inmutable**: una entrada no se modifica nunca; solo se crea o se borra.

**Lo que no hay**: IP, agente de usuario, idioma ni nada de la petición de guardar (FR-034). La
dirección de correo sigue solo en `accounts`.

### `accounts` (de la 006)

Sin columnas nuevas. Guardar una entrada no cuenta como actividad para la inactividad (006, FR-042):
para guardar hay que haber entrado, y entrar ya la cuenta.

## Planes (`apps/api/src/quota/plans.json`)

Sección nueva `history`, opcional como `batch`. Un plan sin ella no tiene historial, sin recurrir al
de `anonymous`.

| Plan | `maxEntries` | `maxEntryBytes` | `history-save` por hora |
|---|---|---|---|
| `anonymous` | — | — | — |
| `trial` | 1 000 | 262 144 | 60 |
| `organization` | 10 000 | 262 144 | 300 |

El plan que cuenta es el de la organización de la cuenta. `plans.schema.json` valida la sección y
`plans.ts` gana `historyLimitsFor(plan)`.

## Estados de una entrada

```text
(no existe) ──guardar──► guardada ──borrar / borrar todas / borrar la cuenta──► (no existe)
```

No hay más estados: no caduca, no se edita y no se archiva.

## Reglas de validación al guardar

En este orden, y la primera que falla decide la respuesta ([contracts/api-history.md](./contracts/api-history.md)):

1. Sesión válida (006).
2. Límite `history-save` de la cuenta.
3. Organización activa (FR-008).
4. Cuerpo: `tool` conocida, `input` según `TOOL_REQUESTS[tool]` y `result` según
   `TOOL_RESULTS[tool]`.
5. Tamaño ≤ `maxEntryBytes` del plan.
6. `id` ya usado: en la misma cuenta, se devuelve la entrada guardada; en otra, conflicto.
7. Con la cuenta bloqueada: entradas < `maxEntries`.

## Borrado

- **Una entrada o todas**: `DELETE` de las filas; desaparecen de todo almacenamiento activo al
  momento (FR-021).
- **La cuenta**: la cascada de `accounts` las borra (FR-022), también en el borrado por inactividad.
- **Copias**: incluyen la tabla y se conservan 30 días como mucho (R8, FR-023).
