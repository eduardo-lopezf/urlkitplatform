# Data Model: Lo que dice el recorrido de una cadena

Sin tablas ni migraciones. Cambian tres tipos del núcleo, que el contrato `/v1` refleja
([contracts/chain-contract.md](./contracts/chain-contract.md)), y una variable local de `inspect()` que
no sale del núcleo.

## `RedirectChain` (001, `packages/core/src/tools/inspect/types.ts`)

| Campo | Tipo | Etapa | Regla |
|---|---|---|---|
| `domains` | entero ≥ 1 | A | Número de valores distintos de `siteOf(hop.url)` sobre todos los saltos ([R2](./research.md)). Siempre presente en las respuestas nuevas |
| `stopReason` | `StopReason` | B | Gana `cookie-loop` |
| `final` | `string \| null` | B | `null` cuando `stopReason` es `cookie-loop` ([R4](./research.md)); el resto, como hoy |

Invariantes:

- `1 ≤ domains ≤ hops.length`.
- En una cadena sin vueltas a un dominio anterior, `domains` es 1 más el número de saltos con la marca
  `domain-change`.
- `stopReason === 'cookie-loop'` implica que el último salto lleva `error.code === 'inspect.cookie-loop'`
  y `final === null`.

## `StopReason`

| Valor | Etapa | Cuándo |
|---|---|---|
| `cookie-loop` | B | El destino resuelto de un salto ya se visitó, y alguna respuesta entre esa visita y el salto actual (ambos incluidos) tenía una cabecera `set-cookie` ([R5](./research.md)) |
| `loop` | — | Igual, sin `set-cookie` en esas respuestas. No cambia |

## `Hop` (001)

| Campo | Tipo | Etapa | Regla |
|---|---|---|---|
| `flags` | `HopFlag[]` | C (retirada) | Gana `shortener-like` cuando se cumplen las cinco condiciones de [R6](./research.md). Va siempre junto a `domain-change` |
| `error` | `MessageRef` | B | `{ code: 'inspect.cookie-loop' }` en el último salto de un bucle por cookie |

No gana ningún campo sobre cookies: si una respuesta fijó una cookie no se devuelve (FR-013).

## Estado local de `inspect()` (no se devuelve)

| Nombre | Tipo | Antes | Después |
|---|---|---|---|
| `seen` | colección de `loopKey` | `Set<string>` | `Map<string, number>`: clave → índice del primer salto que la pidió |
| `setCookie` | `boolean[]` | — | Por índice de salto, si su respuesta tenía alguna cabecera `set-cookie`. Solo el nombre: el valor no se lee |

## `CheckResult.destination` (011, `packages/core/src/tools/check/types.ts`)

| Campo | Tipo | Etapa | Regla |
|---|---|---|---|
| `domains` | entero ≥ 1 | A | El `domains` de la cadena. La web lo muestra solo si es 2 o más |

## `ChainCondition` (011)

| Valor | Etapa | Cuándo | Fila de `levels.json` |
|---|---|---|---|
| `cookie-loop` | B | `stopReason === 'cookie-loop'` | `chain-cookie-loop`, `incomplete` |
| `shortener-like` | C (retirada) | Algún salto lleva la marca `shortener-like` | `shortener-like`, `info` |

Las filas están en [contracts/catalog-data.md](./contracts/catalog-data.md).

## Resultados guardados

Las entradas del historial y los resultados de lotes guardados antes de cada etapa no llevan `domains`
ni las marcas nuevas, y no se recalculan (FR-033). La web trata `domains` como opcional al pintarlos.
