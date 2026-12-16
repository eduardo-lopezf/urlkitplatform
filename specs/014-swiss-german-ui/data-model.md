# Data Model: Alemán estándar suizo en la interfaz web

Sin tablas, migraciones ni datos guardados nuevos. Lo que cambia son **tipos y catálogos** de
`packages/i18n` y un **bloque de datos** en cada página.

## Idioma de la interfaz — `Lang`

| Campo | Valor |
|---|---|
| Valores | `'es'`, `'en'`, `'de'` |
| Orden (`LANGS`) | `['es', 'en', 'de']`. Es el de `getStaticPaths` y no el de las banderas |
| Origen | El primer segmento de la URL (`/de/clean`). Nunca una cookie ni `localStorage` |
| Validación | `isLang(value)` acepta exactamente los tres |

**`LOCALE: Record<Lang, string>`**: `es → 'es'`, `en → 'en'`, `de → 'de-CH'`. Lo usan `Intl`,
`<html lang>` y `hreflang` ([research R3](./research.md)).

**`LANG_NAMES: Record<Lang, string>`**: `de → 'Schwiizerdütsch'`, `en → 'English'`,
`es → 'Español'`. Son constantes en todos los idiomas, y dan el `title` y el `alt` de cada bandera
(FR-011, FR-012).

## Idioma de la API — `ApiLang`

| Campo | Valor |
|---|---|
| Valores | `'es'`, `'en'`, los mismos que `z.enum(['es', 'en'])` en `packages/contracts` |
| Conversión | `toApiLang(lang: Lang): ApiLang`. `de` se convierte en `en`; los otros dos no cambian |
| Quién lo usa | `apps/api/src/presentation/*`, `packages/i18n/src/report.ts` y las tres llamadas de la web a la API ([research R2](./research.md)) |

Regla: un valor de `Lang` **nunca** llega a la API sin pasar por `toApiLang`. El tipo lo impide en
`report.ts` y en la API. En la web lo impiden el tipo de cuerpo de `accountFetch` y una prueba
unitaria de `toApiLang`.

## Catálogo de textos

| Fichero | Claves | Notas |
|---|---|---|
| `packages/i18n/src/es.json` | 776 (777 hoy) | Sin cambios, salvo `ui.lang.other`, que sale; `ui.lang.label` ya existe y pasa a usarse |
| `packages/i18n/src/en.json` | 776 (777 hoy) | Igual |
| `packages/i18n/src/de.json` | 776 | **Nuevo**. Mismas claves y marcadores; sin «ß» |
| `packages/i18n/src/report.{es,en}.json` | 112 | Sin cambios; sin versión alemana (FR-023) |

Invariantes (pruebas de [research R6](./research.md)):

- Los tres catálogos tienen exactamente el mismo conjunto de claves.
- Cada texto tiene los mismos `{param}` en los tres.
- Ningún texto está vacío.
- Cada código que emite el núcleo tiene texto en los tres.
- `de.json` no contiene `ß`.
- Los textos `check.*` y `ui.check.*` de `de.json` no contienen las palabras prohibidas, salvo el aviso
  fijo.

## Bloque de textos de la página

| Campo | Valor |
|---|---|
| Elemento | `<script type="application/json" id="uk-texts">` dentro de `<body>`, una vez por página |
| Contenido | `{ ...en, ...catálogo[lang] }`: el catálogo del idioma de la página, con el inglés como respaldo |
| Lo escribe | `Base.astro`, al compilar |
| Lo lee | `apps/web/src/lib/i18n.ts` en el navegador, una vez y de forma perezosa en la primera llamada |
| No lo lee | El servidor (SSR): usa el catálogo del paquete |

Para la 404 y la raíz, que no usan `Base.astro` ni tienen islas, no hay bloque.

## Bandera

| Campo | Suiza | Reino Unido | México |
|---|---|---|---|
| Idioma | `de` | `en` | `es` |
| Fichero | `/flags/ch.svg` | `/flags/gb.svg` | `/flags/mx.svg` |
| Proporción | 2:3 (1:1 hasta el 2026-12-15) | 1:2 | 4:7 |
| Tamaño mostrado | 27 × 18 | 36 × 18 | 32 × 18 |
| `title` y `alt` | Schwiizerdütsch | English | Español |
| `hreflang` y `lang` | `de-CH` | `en` | `es` |

Orden en la página: Suiza, Reino Unido y México, siempre.
