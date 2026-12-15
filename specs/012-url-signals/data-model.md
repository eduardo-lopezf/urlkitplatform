# Data Model: señales nuevas de URL

**Feature**: `012-url-signals` | **Date**: 2026-12-11

**Nada persiste.** Esta funcionalidad no añade tabla, migración ni caché, y no guarda ninguna URL.
Las entidades de abajo son tipos en memoria del núcleo y datos versionados del catálogo. La única
entidad con estado es la lista del catálogo, cuyo ciclo de vida es el del fichero en el repositorio.

## Entidades que ya existen y no cambian de forma

### `Signal` (`packages/core/src/tools/explain/index.ts`)

```ts
interface Signal {
  id: SignalId;                      // ← gana quince valores
  severity: 'info' | 'caution';      // sin cambios
  message: MessageRef;               // { code, params }
  evidence: string;                  // el trozo de URL que la provocó
}
```

Las señales nuevas son **entradas**, no una forma nueva. `SignalId` crece en el núcleo y en
`packages/contracts/src/v1/explain.ts`, que deben coincidir.

**Regla de `evidence`**: es el fragmento de la URL que justifica la señal, y se muestra tal cual. Para
`secret-token`, `secret-jwt` y `secret-email`, `evidence` MUST estar recortada: el nombre del
parámetro y el principio del valor, nunca el valor completo (FR-033).

### `ParseWarning` (`packages/core/src/url/parse.ts`)

Los cinco avisos actuales no cambian. `parse.warning.backslash` **se mantiene** aunque la barra
invertida pase a ser también señal: dicen cosas distintas ([research R1](./research.md)).

### `ToolError` (`url.invalid`)

Gana un código hermano, `url.invalid-char`, con el punto de código que impide analizar la URL
([contracts/signal-codes.md](./contracts/signal-codes.md)). `url.invalid` conserva su significado.

## Entidades nuevas del catálogo

### `UnicodeSeparator`

| Campo | Tipo | Reglas |
|---|---|---|
| `codePoint` | `U+XXXX` | Único en el fichero; validado por esquema |
| `looksLike` | un carácter ASCII | `.`, `/` o `@` |
| `effect` | `mapped` \| `absorbed` | Comprobado contra el analizador por una prueba, no declarado a mano |

### `AppScheme`

| Campo | Tipo | Reglas |
|---|---|---|
| `scheme` | texto sin `:` | Único; nunca uno de los corrientes (`mailto`, `tel`, `sms`, `geo`) |
| `opens` | texto corto | Parámetro del texto de la señal |
| `reason` | texto | El caso de abuso documentado, con su referencia |

### `CheckLevelRule` (fila de `levels.json`, ya existente)

Gana una fila por señal de las etapas A y B. Su forma no cambia: `id`, `when`, `effect`, `item`,
`tool`, `phase`. Todas las filas nuevas llevan `phase: 1`, porque las nueve señales son locales.

### `LevelExemption` (nuevo, dentro del `source` de `levels.json`)

No es una estructura de datos con esquema: es la lista escrita de las señales que **no** entran en la
tabla, con su motivo, para que la prueba de SC-004 pueda exigir que cada señal del núcleo tenga su
decisión tomada en un sitio o en el otro.

## Estructuras en memoria, por señal

Ninguna sale del núcleo: son el cálculo intermedio de cada función pura.

| Señal | Qué necesita que hoy no se calcula |
|---|---|
| `invisible-char` | La autoridad **cruda** (`splitRaw(input).host`) junto a la analizada, para ver el carácter antes de que IDNA lo quite ([R2](./research.md)) |
| `backslash` | Nada nuevo: el analizador ya detecta la barra invertida para su aviso |
| `nested-url-fragment` | El fragmento, que `signals()` hoy no mira |
| `unicode-separator-*` | La autoridad cruda y la lista del catálogo |
| `app-scheme` | El esquema y la lista del catálogo |
| `shared-platform` | El host y la ruta, que ya se calculan, y los sitios `publishedAt` de la lista de la 011 (research R9, corregido el 2026-12-13) |
| `encoded-destination` | Decodificación base64 de cada valor de parámetro, con la comprobación de que el resultado es una URL absoluta válida ([R5](./research.md)) |
| `payload-*` | La ruta decodificada y los parámetros, que ya se calculan; para `payload-internal-target`, la normalización de IP que ya existe ([R6](./research.md)) |
| `secret-*` | Entropía de Shannon por carácter y estructura de JWT ([R7](./research.md)) |

## Flujo

```text
entrada (texto)
   │
   ├─ parseUrl ─── inválida ──► url.invalid-char | url.invalid        [etapa A]
   │                                   (con el carácter nombrado)
   └─ ParsedUrl + autoridad cruda + catálogo
         │
         └─ signals() ──► Signal[]  (las once de siempre + hasta quince nuevas)
                 │
                 ├─► Explain URL: lista de señales con su gravedad
                 └─► Smart Check: solo las que tienen fila en levels.json
```

El orden de `signals()` lo sigue fijando `SIGNAL_IDS`, así que el sitio de cada identificador nuevo
en ese array **es** su sitio en la lista que ve la persona. Las nuevas se insertan junto a la señal
con la que se leen mejor, no al final.
