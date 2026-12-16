# Data Model: Desenvolver los enlaces de Proofpoint URL Defense

Sin tablas ni migraciones: todo se decide en memoria y nada se guarda que no se guardara ya. Los lotes
y el historial guardan los resultados de las herramientas como hasta ahora (FR-009).

## Regla de envoltorio con destino codificado (catálogo)

La regla de envoltorio que ya existe (`kind: "wrapper"`) con un campo más. Detalle y ejemplos en
[contracts/catalog-data.md](./contracts/catalog-data.md).

| Campo | Tipo | Regla |
|---|---|---|
| `match.hosts` | lista de hosts | Igual que hoy: exactos, o `*.` para subdominios |
| `match.path` | texto | Igual que hoy: exacta, o prefijo si acaba en `*` |
| `match.params` | lista de nombres | Igual que hoy. **Vacía solo si `encoding` es `proofpoint-v3`** |
| `match.encoding` | `proofpoint-v1` \| `proofpoint-v2` \| `proofpoint-v3`, opcional | **Nuevo.** Sin él, el destino va en claro en el parámetro, como hasta ahora |

Compilada, `WrapperRule` (`packages/core/src/tools/clean/catalog.ts`) gana `encoding?: WrapperEncoding`.
El núcleo exporta la lista de codificaciones que sabe leer, y la compilación del catálogo rechaza una
que no esté en ella.

## Lectura de un envoltorio (núcleo)

Lo que devuelve `readWrapper(url, catalog)` (research R5). No sale del núcleo tal cual: cada
herramienta lo traduce a su resultado.

| Caso | Contenido | Cuándo |
|---|---|---|
| Legible | `rule`, `destination` (texto de la URL), `parsed` (`ParsedUrl` del destino) | El parámetro trae una URL en claro, o el decodificador de `rule.encoding` pasa los cuatro controles de research R2 |
| Ilegible | `rule` | La regla tiene `encoding` y la decodificación no es coherente |
| Nada | — | Ninguna regla reconoce el host y la ruta, o la regla no tiene `encoding` y ningún parámetro trae una URL en claro, como hoy |

Una regla sin `encoding` nunca da «ilegible»: un Safe Links sin destino en `url` sigue siendo «nada»,
como hoy.

## Decodificador por versión (núcleo)

`decodeProofpoint(encoding, link): string | null`, puro, sin red ni reloj. Recibe el enlace entero tal
como llegó y saca de él lo que lee cada versión (research R3). `null` significa «no coherente».
Qué texto lee cada versión: research R3. Qué hace: research R1. Cuándo da `null`:
research R2.

| Versión | Entrada | Pasos |
|---|---|---|
| 1 | Valor sin decodificar de `u` | porcentaje → entidades HTML |
| 2 | Valor sin decodificar de `u` | `-`→`%`, `_`→`/` → porcentaje → entidades HTML |
| 3 | Texto desde `/v3/__` hasta el final | forma `__…__;…!` (el `$` final no se exige) → segunda barra → porcentaje → sustitución de `*` y `**X` con los bytes del base64 de URL, y UTF-8 estricto del conjunto al final |

## Resultados de las herramientas

Ningún campo nuevo ni cambiado de forma (research R7). Lo que cambia es el contenido:

- **Smart Cleaner** (`CleanResult`): con un enlace legible, `output` es el destino limpio y `removed`
  lleva un elemento `kind: "wrapper"` con `ruleId` `wrapper.proofpoint-v*`, `name` el host y
  `platform` «Proofpoint URL Defense». Con uno ilegible, `output` es la entrada y `removed` está vacío.
- **Explain URL** (`ExplainResult`):
  - Legible: una parte con `message.code` `explain.part.wrapper-encoded` y `params`
    `{ platform, destination, domain }`.
  - Ilegible: el aviso `wrapper-unreadable` (`severity: "info"`, `evidence` el host, `params`
    `{ platform }`).
  - En los dos casos no salen partes para los datos del servicio, ni para la consulta del enlace
    exterior en la v3.
- **Smart Check** (`SmartCheck`):
  - Legible: `wrapped` como con cualquier envoltorio.
  - Ilegible: `wrapped` es `null`, y hay una condición `wrapper-unreadable` (`effect: "info"`,
    `item: "hidden-destination"`, `where: "link"`). El punto `real-domain` lleva el código
    `check.item.real-domain.unreadable` con `{ platform }`.

## Filas de la tabla de niveles (catálogo)

Una fila nueva en `packages/rules/data/check/levels.json`, tras `wrapper`:

```json
{ "id": "wrapper-unreadable", "when": { "finding": "explain.signal.wrapper-unreadable" }, "effect": "info", "item": "hidden-destination", "tool": "inspect", "phase": 1 }
```

## Lo que no se guarda ni se registra

Los datos del servicio (organización, mensaje, destinatario, firma) no se devuelven en ningún
resultado, no se guardan aparte y no llegan a ninguna traza (FR-010, Principio V). El destino
decodificado sigue la misma regla que cualquier URL: no se registra.
