# Implementation Plan: Alemán estándar suizo en la interfaz web y selector de idioma con banderas

**Branch**: `014-swiss-german-ui` | **Date**: 2026-12-13 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/014-swiss-german-ui/spec.md`

## Summary

La web gana un tercer idioma, el **alemán estándar suizo en `/de/`**, y cambia el botón «otro idioma»
por **tres banderas** (Suiza, Reino Unido y México). La raíz manda a `/de/` cualquier navegador en
alemán.

Antes de añadir un solo texto hay que resolver un problema de peso
([research R1](./research.md)). Hoy los dos catálogos viajan en un fragmento JS de 30,6 KB que carga
cada página, y las páginas ya están entre 140 y 149 KB de un límite de 150. Un tercer catálogo
rompería el presupuesto en todas.

**El primer paso de la feature es que cada página entregue solo su catálogo, como bloque de datos en
el HTML.** Eso baja unos 30 KB el JavaScript de todas las páginas y deja el coste por idioma en cero.

El resto es acotado:

- Dos tipos de idioma: el de la web (`es`, `en`, `de`) y el de la API (`es`, `en`), con una
  conversión `de → en` en las tres llamadas que envían idioma ([R2](./research.md)). El contrato
  `/v1` no cambia.
- `de-CH` en `Intl`, `<html lang>` y `hreflang` ([R3](./research.md)).
- Tres banderas propias en `public/flags/`, sin JavaScript y con el rótulo y el nombre accesible
  iguales ([R4](./research.md), [R5](./research.md)).
- `de.json`, la prosa de dos páginas, la raíz y la 404 ([R7](./research.md), [R8](./research.md)).
- Pruebas de paridad, palabras prohibidas y «ß» ([R6](./research.md)).
- La revisión de la traducción por una persona, sin la cual `/de/` no se publica
  ([R9](./research.md)).

## Technical Context

**Language/Version**: TypeScript estricto; Node.js ≥ 24. Astro con islas Vue, como hoy.

**Primary Dependencies**: ninguna nueva.

**Storage**: ninguno. Sin tablas ni migraciones. El historial guarda códigos y resultados, no textos,
así que las entradas ya guardadas se ven en alemán sin cambios.

**Testing**:

- Vitest en `packages/i18n`: paridad de los tres catálogos, palabras prohibidas de Smart Check en
  alemán y ausencia de «ß» ([R6](./research.md)).
- Vitest en `apps/web/tests/unit`: la lectura del bloque de textos y `toApiLang`.
- Build: ningún `.js` de `dist/_astro/` contiene textos de los catálogos, y `pnpm size` en verde en
  todas las páginas (SC-005).
- e2e (Playwright + axe): la raíz con ocho idiomas de navegador; el selector conserva el fragmento;
  axe y 320 px en todas las páginas `/de/`; ningún texto en otro idioma en `/de/` (SC-001 a SC-004).
- e2e que ya existen: siguen pasando, porque `/es/` y `/en/` no cambian de texto.
- Medida de 011 SC-001 (primer fotograma de Smart Check, p95 72 ms con CPU ×4) repetida con el bloque
  de textos, porque cambia de dónde salen los textos de la primera pintura.
- Manual: la revisión de la traducción (FR-032) en `validation/translation-review.md`.

**Target Platform**: navegadores actuales. Las páginas son estáticas en Cloudflare Pages y la API no
cambia.

**Project Type**: aplicación web (monorepo existente).

**Performance Goals**: JavaScript inicial < 150 KB comprimido por página (constitución); se espera
bajar unos 30 KB en todas. Carga inicial < 1 s en 4G con unos 15 KB más de HTML comprimido por página
(Lighthouse CI).

**Constraints**:

- **El contrato `/v1` no cambia** (FR-020): ni `openapi.json`, ni el SDK, ni la versión.
- Solo `apps/api/src/presentation/` importa `packages/i18n` en la API (regla 4 del proyecto). Esta
  feature solo cambia allí `Lang` por `ApiLang`.
- Sin cookies, `localStorage` ni scripts de terceros (regla 5). Las banderas son del mismo origen.
- La CSP no cambia. El bloque de textos es `type="application/json"`, que el navegador no ejecuta. La
  primera tarea lo comprueba contra la CSP generada por Astro.
- `ui.lang.other` sale de los catálogos. Es un texto de interfaz y no un código de mensaje, así que
  no hay deprecación (Principio X).

**Scale/Scope**:

- 1 catálogo nuevo de 777 textos (unas 4.500 palabras) y la prosa de 2 páginas.
- 3 imágenes y 1 componente de selector en `Base.astro`.
- 3 llamadas a la API que convierten el idioma y unos 9 usos de `Intl` que pasan a `LOCALE`.
- 16 páginas × 1 idioma más (`getStaticPaths` ya recorre `LANGS`).
- 0 endpoints, 0 tablas y 0 dependencias.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. Herramientas modulares | Ninguna herramienta cambia de responsabilidad; solo su presentación gana un idioma | ✅ |
| II. Corrección según estándares | BCP 47 (`de-CH`, `gsw`) en `lang` y `hreflang`; WCAG 2.2 AA en el selector (1.4.11, 2.5.3, 2.5.8) | ✅ |
| III. Minimalismo funcional | El selector sustituye al botón actual y no se añade a él. Sin preferencia guardada ni menú | ✅ |
| IV. API-first y SaaS | El contrato `/v1` no cambia. La web convierte `de` en `en` en la frontera ([R2](./research.md)) | ✅ |
| V. Privacidad y seguridad | Sin cookies ni almacenamiento: el idioma lo dice la URL. Sin recursos de terceros. La CSP no cambia | ✅ |
| VI. Calidad con pruebas | Paridad, palabras prohibidas, «ß», e2e de la raíz, del selector, axe y texto ajeno en `/de/`, y la medida de 011 SC-001 | ✅ |
| VII. Simplicidad | Sin dependencias. Las banderas son tres ficheros. La prosa se elige con `pick` y no pasa a los catálogos ([R7](./research.md)) | ✅ |
| VIII. Adaptadores delgados | La API no gana lógica: solo cambia el nombre de un tipo en `presentation/` | ✅ |
| IX. Fronteras explícitas | La frontera web → API tiene un tipo propio (`ApiLang`) y una conversión explícita | ✅ |
| X. Datos declarativos versionados | Tercer catálogo con la prueba de mismas claves en todos los idiomas. Ningún código cambia | ✅ |
| Restricciones (rendimiento, i18n) | La constitución nombra español e inglés como idiomas **iniciales**, así que añadir el alemán no la contradice. El presupuesto de JS se cumple con margen gracias a [R1](./research.md) | ✅ |

**Resultado de la puerta (antes de la fase 0)**: PASA, con una condición. La restricción de
rendimiento no se cumpliría con el diseño actual de los catálogos, y por eso R1 pasa a ser el primer
paso, con su comprobación en el build antes de traducir.

**Revisión tras la fase 1**: PASA. La fase 0 hizo dos precisiones a la spec, ninguna en contra:

- **FR-016** («sin JavaScript»): el selector funciona sin JavaScript, pero conservar el fragmento sigue
  necesitando el script que ya existe en `Base.astro`, como hoy ([R5](./research.md)). Sin
  JavaScript, el cambio de idioma pierde el fragmento, igual que hoy.
- **La 404** tenía una errata («once herramientas») que se corrige al hacerla trilingüe
  ([R8](./research.md)).

## Project Structure

### Documentation (this feature)

```text
specs/014-swiss-german-ui/
├── spec.md
├── plan.md              # este fichero
├── research.md          # R1–R9
├── data-model.md        # Lang, ApiLang, catálogos, bloque de textos, banderas
├── quickstart.md        # cómo comprobarlo
├── contracts/
│   └── ui-language.md   # rutas, raíz, cabecera, selector e idioma enviado a la API
├── checklists/
│   └── requirements.md
├── validation/          # se crea al implementar
│   ├── glossary.md
│   ├── flags.md
│   └── translation-review.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
packages/i18n/
├── src/
│   ├── index.ts             # Lang con 'de', LANGS, ApiLang, toApiLang, LOCALE, LANG_NAMES; t() con tres catálogos
│   ├── de.json              # NUEVO
│   ├── es.json, en.json     # − ui.lang.other (ui.lang.label ya existe)
│   └── report.ts            # Lang → ApiLang
└── tests/
    ├── parity.test.ts       # tres catálogos
    └── check-wording.test.ts # + de, + sin «ß»

apps/web/
├── public/flags/            # NUEVO: ch.svg, gb.svg, mx.svg
├── src/
│   ├── layouts/Base.astro   # selector de banderas, hreflang de los otros dos, LOCALE, bloque uk-texts
│   ├── lib/i18n.ts          # textos del bloque en el cliente; del paquete en SSR
│   ├── lib/share.ts         # igual que i18n.ts (hoy importa t)
│   ├── pages/index.astro    # de/gsw → /de/; enlace a Deutsch
│   ├── pages/404.astro      # trilingüe; «doce herramientas»
│   ├── pages/[lang]/about.astro, api.astro   # pick(lang, { es, en, de })
│   ├── islands/SignInIsland.vue, AccountIsland.vue, HistoryIsland.vue   # toApiLang; LOCALE
│   └── results/ReputationResult.vue, SecurityResult.vue, CheckResult.vue # LOCALE
└── tests/
    ├── unit/i18n.test.ts    # NUEVO: bloque de textos y toApiLang
    └── e2e/
        ├── navigation.spec.ts  # + de-DE, de-CH, de-AT, gsw; selector y fragmento
        ├── pages.spec.ts       # + /de/…
        └── language.spec.ts    # NUEVO: ningún texto ajeno en /de/

apps/api/src/presentation/
└── localize.ts, report-html.ts, report-csv.ts   # Lang → ApiLang (sin cambio de comportamiento)
```

**Structure Decision**: no hay paquetes ni directorios nuevos, salvo `public/flags/`. Todo lo que
decide el idioma sigue en `packages/i18n`, y la web solo lo presenta.

## Delivery Order

Incrementos utilizables (Principio VII). Cada uno pasa todas las puertas de calidad por sí solo.

1. **Catálogo por página** ([R1](./research.md)), sin idioma nuevo: bloque `uk-texts`, `lib/i18n.ts`
   y `lib/share.ts` sin los JSON en el cliente. Se comprueba que `pnpm size` baja unos 30 KB y que la
   CSP no lo bloquea, y se mide 011 SC-001. **Merece entregarse aunque el alemán no siguiera**: hoy la
   portada está a 0,9 KB del límite.
2. **Tipos y frontera** ([R2](./research.md), [R3](./research.md)): `ApiLang`, `toApiLang` y `LOCALE`,
   todavía con `Lang = 'es' | 'en'`. Sin cambios visibles.
3. **Selector de banderas** (US2) con los dos idiomas de hoy: banderas, `title`, `alt`,
   `aria-current`, 320 px y axe. Sustituye al botón y ya se puede publicar sin alemán.
4. **Alemán** (US1 y US3): `de` en `Lang`, `de.json` con su glosario, la prosa, la raíz y la 404, y la
   bandera suiza activa. Pruebas de paridad, de palabras y de texto ajeno. Queda en local.
5. **Revisión y publicación**: la revisión de FR-032 y sus correcciones, el recordatorio legal de la
   cruz ([R4](./research.md)) y el estado al día en `CLAUDE.md`. Publicar es decisión de la persona.

Los pasos 1 a 3 pueden ir a `production` antes de que exista la revisión. El 4 no, hasta el 5.

## Complexity Tracking

Sin infracciones de la constitución que justificar.
