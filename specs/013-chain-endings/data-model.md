# Data Model: El final de una cadena de redirecciones

Sin persistencia nueva. Cambian dos tipos del núcleo y se añade un dato del catálogo. Los nombres
exactos y los valores públicos están en [contracts/chain-contract.md](./contracts/chain-contract.md).

## HopResponse (frontera adaptador → núcleo)

Lo que el adaptador de red observó en una petición. Hoy, para una respuesta: `status`, `location`
(cruda), `html` (solo `2xx` HTML, ≤ 256 KB) y `durationMs`.

| Campo | Cambio | Regla |
|---|---|---|
| `headers` | **nuevo** | Pares `[nombre, valor]` tal como llegaron, en orden, con repeticiones. Las mismas `rawHeaders` que el adaptador ya entrega a la sonda de la v2. Solo en memoria: no se registran ni se devuelven en `/v1/inspect` |

Los casos `blocked` y `error` no cambian.

## Hop

| Campo | Cambio | Regla |
|---|---|---|
| `type` | valor nuevo `refresh-header` | Salto decidido por la cabecera `Refresh` (FR-010, FR-011) |
| `location` | — | En `refresh-header`, la dirección de la cabecera resuelta contra la URL del salto. En el `javascript` calculado sigue siendo `null` |
| `error` | valores nuevos | En el último salto de los dos fines nuevos: `inspect.challenge` con `{ provider }`, o `inspect.computed-redirect` |
| `rule` | uso nuevo | En el salto de verificación, el identificador de la marca del catálogo (`challenge.cloudflare`), como ya hace el enlace encubierto |

## RedirectChain

| Campo | Cambio | Regla |
|---|---|---|
| `stopReason` | valores nuevos `challenge` y `computed-redirect` | FR-020 y FR-030 |
| `final` | — | `null` en los dos fines nuevos: lo alcanzado no es el destino |
| `catalogVersion` | — | Presente cuando se inyecta el catálogo, como hoy; la marca de verificación depende de él |

### Transiciones de una respuesta

En el orden de [research R5](./research.md). Las marcadas con ★ son nuevas.

```text
respuesta
 ├─ 3xx con Location ─────────────────────► salto permanent|temporary
 ├─ ★ marca de verificación del catálogo ─► fin challenge
 ├─ regla de enlace encubierto con salida ► salto interstitial (rule)
 ├─ ★ Refresh con dirección (no 204/205) ─► salto refresh-header
 ├─ meta refresh (2xx HTML) ──────────────► salto meta-refresh
 ├─ script con destino literal ───────────► salto javascript
 ├─ ★ script con destino calculado ───────► fin computed-redirect   (antes: fin final)
 ├─ página intermedia con enlace ─────────► salto interstitial
 └─ nada ─────────────────────────────────► fin final
```

Todo salto nuevo cuenta para el máximo de 20 y entra en la detección de bucles.

## Marca de verificación (catálogo)

Fichero `packages/rules/data/inspect/challenges.json`. Detalle en
[contracts/catalog-data.md](./contracts/catalog-data.md).

| Campo | Regla |
|---|---|
| `id` | Único, `challenge.<proveedor>`. Estable: cambiarlo es MAJOR |
| `provider` | Nombre visible del proveedor; va como parámetro de `inspect.challenge` |
| `header` | Nombre de la cabecera, en minúsculas |
| `values` | Valores que marcan verificación; comparación sin distinguir mayúsculas, sobre el valor sin espacios |
| `source` | URL de la documentación del proveedor |
| `verified` | Fecha en que se comprobó contra una respuesta real (FR-022) |

En `RuleCatalog`, como `challenges?: ChallengeMarker[]`. Sin el campo, ninguna respuesta es una
verificación (igual que `cloaked` sin reglas).

## Condición de cadena de Smart Check

`ChainCondition` gana `challenge` y `computed-redirect`. Cada una tiene su fila en
`packages/rules/data/check/levels.json`, con efecto `incomplete`, apartado `destination` y
herramienta `inspect`. Por encima de ellas siguen mandando los rojos y amarillos que ya hubiera,
como hoy.
