# Contrato: los dos ficheros nuevos del catálogo

**Feature**: `012-url-signals` | **Date**: 2026-12-11 | **Etapa**: B

El catálogo de reglas es un artefacto de contrato, no configuración (Principio X). Los dos ficheros
de esta funcionalidad siguen la convención de todos los demás: `source` que dice de dónde salen,
`reviewed` con la fecha de la última revisión, validación por esquema en integración continua,
identificadores únicos y entrada en `packages/rules/build/compile.ts`.

**Versión**: la siguiente MINOR después de la de la etapa A (1.9.0), así que **1.10.0** si nada entra
antes (MINOR: dos ficheros nuevos, ninguna regla existente modificada; [research R10](../research.md),
corregido el 2026-12-13). Con su `catalog.lock.json` regenerado.

**Esquemas**: como `$defs` de `packages/rules/schema/criteria.schema.json`, igual que los demás datos
que no son reglas desde la 002 (las marcas de verificación de la 013, por ejemplo), y no como ficheros
de esquema propios (decidido el 2026-12-13).

## `packages/rules/data/explain/unicode-separators.json`

Puntos de código que se dibujan como un separador de URL. El campo que importa es `effect`, y no es
una opinión: es lo que hace el analizador, comprobado por una prueba
([research R3](../research.md)).

```json
{
  "source": "…, con su efecto comprobado contra new URL de Node 24 (012 research R3).",
  "reviewed": "2026-12-11",
  "separators": [
    { "codePoint": "U+3002", "looksLike": ".", "effect": "mapped" },
    { "codePoint": "U+FF0E", "looksLike": ".", "effect": "mapped" },
    { "codePoint": "U+FF61", "looksLike": ".", "effect": "mapped" },
    { "codePoint": "U+2215", "looksLike": "/", "effect": "absorbed" },
    { "codePoint": "U+2044", "looksLike": "/", "effect": "absorbed" }
  ]
}
```

| Campo | Tipo | Significado |
|---|---|---|
| `codePoint` | `U+XXXX` | El carácter. Único en el fichero |
| `looksLike` | un carácter ASCII | Lo que una persona cree estar leyendo (`.`, `/`, `@`) |
| `effect` | `mapped` \| `absorbed` | `mapped`: IDNA lo convierte en `looksLike` y la URL va al sitio que parece. `absorbed`: no es separador, queda dentro de la etiqueta y el dominio real es otro |

**Qué no entra**: los puntos de código que hacen que `new URL` falle (`U+FF0F`, `U+FF20`, los
anuladores de dirección). No son señales: son `url.invalid-char`
([signal-codes.md](./signal-codes.md)).

**Prueba obligatoria**: para cada entrada, construir una URL con el carácter en la autoridad y
comprobar que el analizador hace lo que `effect` declara. Si una versión de Node cambia UTS46, falla
la prueba en lugar de la explicación que lee la persona.

## `packages/rules/data/explain/app-schemes.json`

Esquemas que abren un programa instalado y le pasan argumentos.

```json
{
  "source": "Esquemas con caso público de abuso documentado (012 research R4). Revisión de cada candidata en specs/012-url-signals/validation/app-schemes.md.",
  "reviewed": "2026-12-11",
  "schemes": [
    {
      "scheme": "ms-msdt",
      "opens": "Herramienta de diagnóstico de Windows",
      "reason": "Ejecución de comandos desde un documento (CVE-2022-30190)"
    },
    {
      "scheme": "search-ms",
      "opens": "Búsqueda de Windows",
      "reason": "Monta una carpeta remota SMB como si fuera local"
    }
  ]
}
```

| Campo | Tipo | Significado |
|---|---|---|
| `scheme` | texto, sin `:` | El esquema. Único en el fichero |
| `opens` | texto corto | Qué clase de programa abre; es el parámetro `opens` del texto de la señal |
| `reason` | texto | Por qué está en la lista: el caso de abuso, con su referencia |

**Qué no entra, y es parte del contrato**: `mailto`, `tel`, `sms`, `geo` y cualquier otro esquema de
uso corriente que no pase argumentos a un programa (FR-022). Alarmar en `mailto:` haría la señal
inútil por volumen.

**Añadir una entrada** exige la misma diligencia que una fuente de reputación (FR-023): qué es, quién
documenta el abuso y por qué importa, registrado en `validation/app-schemes.md`.

## `packages/rules/data/check/levels.json` (modificado)

Gana una fila por cada señal de las etapas A y B, con el apartado y el efecto de
[signal-codes.md](./signal-codes.md). Su `source` gana además la lista de señales **exentas** de la
tabla, con su motivo, para que FR-003 se pueda comprobar por prueba y no por confianza.

## `packages/rules/data/check/shared-platforms.json` (revisado y ampliado)

Mismos campos (`domain`, `reason`), más uno opcional por plataforma desde el 2026-12-13 (spec,
Clarifications; research R9):

| Campo | Tipo | Regla |
|---|---|---|
| `publishedAt` | lista, opcional | Los sitios donde publican terceros. Cada uno es `{ "at", "name" }`. |
| `publishedAt[].at` | texto | Un host en ASCII y minúsculas, que puede empezar por `*.` (uno o más subdominios, nunca el dominio solo), seguido o no de un prefijo de ruta que empieza por `/`. El host pertenece al `domain` de su plataforma. Único en la lista. |
| `publishedAt[].name` | texto | El nombre del producto, tal como lo escribe su proveedor («Google Forms»). Es lo que nombra la señal. |

Gana el sitio de prefijo más largo. Una plataforma sin `publishedAt` atenúa la reputación como
siempre y no da la señal. Añadir el campo o un sitio es **MINOR**.

 Lo que cambia es el **listón** con el que se elige una candidata:
hoy la lista solo atenúa un hallazgo de reputación y pasará a mostrarse sola, en URLs sin ningún otro
hallazgo ([research R9](../research.md)). La etapa B revisa las entradas con ese criterio y lo
registra en `validation/`. Si alguna entrada no lo supera, sale de la lista, y eso es **MAJOR** del
catálogo porque cambia el significado de una regla publicada.
