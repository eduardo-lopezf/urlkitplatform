# Data Model: El seguimiento dentro del fragmento

**Feature**: [spec.md](./spec.md) | **Research**: [research.md](./research.md)

Sin tablas, migraciones ni datos guardados nuevos. Cambian dos estructuras de respuesta.

## Fragmento con forma de consulta (núcleo, sin contrato)

| Campo | Tipo | Notas |
|---|---|---|
| — | `QueryParam[] \| null` | Lo que devuelve `fragmentParams(fragment)` ([R1](./research.md)): la misma forma que `ParsedUrl.query` (`name`, `value`, `rawName`, `rawValue`). `null` si el fragmento no cumple FR-001 |

Reglas (FR-001): no vacío; no empieza por `/` ni `!`; sin `:~:`; cada parte separada por `&` con `=`
y nombre no vacío.

## `RemovedItem` (Smart Cleaner, contrato `/v1`)

| Campo | Tipo | Cambio |
|---|---|---|
| `kind` | `'param' \| 'wrapper' \| 'path'` | Sin cambios |
| `name`, `value`, `ruleId`, `platform`, `reason` | — | Sin cambios |
| `location` | `'query' \| 'fragment'`, opcional | **Nuevo**. Solo en `kind: 'param'`: dónde estaba ([R5](./research.md)) |

Un resultado guardado antes de la entrega (historial, lotes) no lleva `location`: el esquema lo admite
porque el campo es opcional, y la web lo muestra como hasta ahora.

## Partes de Explain URL

`parts[]` no cambia de esquema. Con un fragmento con forma de consulta aparece, tras la parte
`fragment`, una parte por parámetro:

| `component` | `message.code` | `platform` |
|---|---|---|
| `fragment-param` | `explain.part.param.tracking` (del catálogo) | la de la regla |
| `fragment-param` | `explain.part.fragment.param` (nuevo, sin catalogar) | — |

## Textos nuevos

| Clave | Dónde | Idiomas |
|---|---|---|
| `explain.part.fragment.param` | Código de mensaje del núcleo (contrato) | es, en, de |
| `ui.clean.location.fragment` («en el fragmento») | Etiqueta junto a un parámetro quitado del fragmento | es, en, de |

El alemán va a la lista de revisión de 014/T040.
