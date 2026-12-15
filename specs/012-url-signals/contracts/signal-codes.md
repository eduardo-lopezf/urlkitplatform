# Contrato: códigos de las señales nuevas

**Feature**: `012-url-signals` | **Date**: 2026-12-11

Los códigos de mensaje son contrato público (Principio X): un cliente de la API reacciona a ellos.
Este documento fija los que entran, su gravedad, sus parámetros y su efecto en el nivel de Smart
Check, antes de escribir una línea de código.

**Nueve señales**, en **quince identificadores** de `SIGNAL_IDS`, más **un motivo de error**. Una
señal es una familia (los separadores Unicode son una, con dos efectos opuestos y por tanto dos
códigos); un identificador es una entrada del enum del contrato y una clave de `packages/i18n`.

## Tabla

| # | Identificador | Etapa | Gravedad | Parámetros | Apartado y efecto en Smart Check |
|---|---|---|---|---|---|
| 1 | `invisible-char` | A | `caution` | `codePoint`, `name`, `host` | `deception` / `yellow` |
| 2 | `backslash` | A | `caution` | `host` | `deception` / `yellow` |
| 3 | `nested-url-fragment` | A | `info` | `nested` | `hidden-destination` / `info` |
| 4 | `unicode-separator-absorbed` | B | `caution` | `codePoint`, `looksLike`, `host` | `deception` / `yellow` |
| 5 | `unicode-separator-mapped` | B | `info` | `codePoint`, `looksLike`, `host` | `deception` / `info` |
| 6 | `app-scheme` | B | `caution` | `scheme`, `opens` | `deception` / `yellow` |
| 7 | `shared-platform` | B | `info` | `platform` (el nombre del producto, de `publishedAt`), `domain` (el dominio registrable) | `real-domain` / `info` |
| 8 | `encoded-destination` | C | `info` | `nested`, `encoding` | **no entra** |
| 9 | `payload-traversal` | C | `info` | `where`, `evidence` | **no entra** |
| 10 | `payload-crlf` | C | `info` | `where`, `evidence` | **no entra** |
| 11 | `payload-repeated-param` | C | `info` | `name` | **no entra** |
| 12 | `payload-internal-target` | C | `info` | `name`, `target` | **no entra** |
| 13 | `secret-jwt` | C | `info` | `name` | **no entra** |
| 14 | `secret-token` | C | `info` | `name` | **no entra** |
| 15 | `secret-email` | C | `info` | `where` | **no entra** |

Cada identificador `X` da el código `explain.signal.X` y la clave de texto del mismo nombre en
`packages/i18n/src/{es,en}.json`.

**Motivo de error** (etapa A, FR-011): `url.invalid-char`, con parámetros `codePoint`, `name` y
`part`. Se devuelve **en lugar de** `url.invalid` cuando el carácter que impide analizar la URL es uno
de los conocidos (anuladores de dirección, formas fullwidth del separador y los de unión `U+200C` y
`U+200D`, spec Clarifications del 2026-12-13). `url.invalid` **no cambia
de significado** y sigue siendo la respuesta para todo lo demás.

## Gravedad: el criterio

La gravedad no se reparte por etapa sin más: se reparte por si la forma **admite una explicación
honesta**.

- **`caution`** cuando no la admite. Un carácter invisible dentro de un nombre de dominio, una barra
  invertida en la autoridad, un separador que no separa o un esquema que abre un programa con
  argumentos no aparecen por accidente ni por conveniencia técnica.
- **`info`** cuando sí la admite. Un punto ideográfico es la forma natural de escribir un dominio en
  japonés; una ruta en el fragmento es como funcionan la mitad de las aplicaciones de una sola
  página; un documento en `docs.google.com` es, casi siempre, un documento. Y toda la etapa C es
  `info` por definición (FR-008 y FR-030), porque son interpretaciones con falsos positivos medidos.

Consecuencia: `nested-url-fragment` hereda la gravedad de `nested-url`, que es `info`. Una misma
forma no puede pesar distinto según en qué parte de la URL esté.

## Efecto en el nivel: por qué la etapa C no entra

Las etapas A y B entran en `packages/rules/data/check/levels.json` con un apartado de los **siete que
ya existen**, sin estrenar ninguno. La etapa C no entra, y el motivo queda escrito en el `source` del
fichero: los apartados de Smart Check son lo que una persona necesita para decidir si abre un enlace
recibido por un mensaje, y un recorrido de directorios en la consulta no cambia esa respuesta.
Razonado en [research R12](../research.md).

`CheckItemSchema.id` es un `z.enum` de `packages/contracts/src/v1/check.ts`: no se toca. `effect:
"info"` es el valor que ya usan `unusual-port` y `nested-url`, así que «sin efecto» no necesita
ningún valor nuevo.

## Reglas de versionado

| Cambio | Clasificación |
|---|---|
| Añadir un identificador a `SIGNAL_IDS` | **MINOR** del contrato: aditivo. El SDK se regenera |
| Añadir una fila a `levels.json` | **MINOR** del catálogo de reglas |
| Cambiar el `effect` de una fila existente | **MAJOR** del catálogo |
| Cambiar la gravedad de un identificador publicado | **MAJOR**: un cliente puede estar filtrando por ella |
| Reescribir el texto de un identificador | Libre, sin cambio de versión (Principio X) |
| Repartir un identificador en varios, o unir varios en uno | **MAJOR** |
| Añadir un parámetro opcional a un identificador | MINOR, si el texto no cambia de sentido |

Por eso los cuatro `payload-*` y los tres `secret-*` nacen separados: unirlos o repartirlos después
sería MAJOR, y la decisión es gratis ahora (Clarifications del 2026-12-11).

## Dónde se comprueba

- `packages/contracts/src/v1/explain.ts`: `SIGNAL_IDS` como `z.enum`, de donde sale el enum de
  `openapi.json` y los tipos del SDK.
- Una prueba impide que `SIGNAL_IDS` del núcleo
  (`packages/core/src/tools/explain/index.ts`) y la del contrato divergan.
- `packages/rules` valida `levels.json` contra su esquema, exige identificadores únicos y comprueba
  que **toda** señal del núcleo tiene su decisión tomada: fila en la tabla, o entrada en la lista de
  exentas con su motivo (FR-003, SC-004).
