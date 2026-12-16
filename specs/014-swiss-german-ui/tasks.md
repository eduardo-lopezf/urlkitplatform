---

description: "Task list for Swiss Standard German in the web UI (014)"
---

# Tasks: Alemán estándar suizo en la interfaz web y selector de idioma con banderas

**Input**: Design documents from `/specs/014-swiss-german-ui/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/ui-language.md](./contracts/ui-language.md),
[quickstart.md](./quickstart.md)

**Tests**: INCLUIDOS. La spec los exige (FR-030, FR-031) y el Principio VI pide pruebas primero:
escribe cada prueba, comprueba que falla y solo entonces implementa. Las pruebas que ya existen de
`/es/` y `/en/` pasan sin modificarse, salvo las que nombran el botón «otro idioma», que se sustituye
(T019).

**Organization**: por historia de usuario. La fase 2 es la base de todo, y es entregable por sí sola
([plan.md](./plan.md), «Delivery Order»: catálogo por página y tipos). Después van **US2** (selector,
P1), que se entrega con los dos idiomas de hoy y no necesita el alemán; **US1** (alemán, P1), que
añade el idioma y la bandera suiza; y **US3** (404 y `hreflang`, P3). US2 va antes que US1 aunque las
dos son P1, porque US1 necesita el selector para que la bandera suiza exista.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (ficheros distintos, sin dependencias pendientes)
- **[Story]**: historia de usuario a la que pertenece (US1–US3)
- Cada descripción incluye la ruta exacta del fichero

## Path Conventions

Es el monorepo de las features 001–013 (ver [plan.md](./plan.md), «Source Code»). Las rutas son
relativas a la raíz del repositorio. Los identificadores de tarea son de esta feature: `T001` aquí no
es el de otra; cuando se cita otra se escribe «001/T*nnn*».

Los identificadores son definitivos. Si más adelante hace falta una tarea nueva, lleva sufijo de letra
(`T012a`) y no se renumera nada (`CLAUDE.md`).

Para los e2e con el Chrome instalado: `PW_CHANNEL=chrome pnpm test:e2e`. Playwright compila la web y
la sirve en el 4322.

---

## Phase 1: Setup

**Purpose**: dejar registrada la línea base que la fase 2 tiene que mejorar.

- [X] T001 Medir y registrar la línea base en `specs/014-swiss-german-ui/validation/quality-gates.md`
  (fichero nuevo):
  - `pnpm build && pnpm size`, con el valor de cada página;
  - el tamaño comprimido del fragmento `apps/web/dist/_astro/i18n.*.js`, que hoy es de 30,6 KB;
  - la medida de 011 SC-001 (primer fotograma del nivel de Smart Check, CPU ×4, 20 muestras, con el
    mismo método de `specs/011-smart-check/validation/quality-gates.md`), en `/es/` y `/es/check`.

---

## Phase 2: Foundational (catálogo por página, tipos y frontera)

**Purpose**: [research R1](./research.md) (cada página entrega solo su catálogo, como datos) y
[R2](./research.md)/[R3](./research.md) (`ApiLang`, `toApiLang` y `LOCALE`), todavía con
`Lang = 'es' | 'en'`. Sin cambios visibles: `/es/` y `/en/` dicen y hacen lo mismo que hoy.

**⚠️ CRITICAL**: sin T002–T006 el alemán rompe el presupuesto de JavaScript de todas las páginas, así
que ninguna historia empieza antes.

### Tests (en rojo antes de implementar)

- [X] T002 [P] Prueba unitaria nueva `apps/web/tests/unit/i18n.test.ts`. Con un `document` falso
  mínimo (`globalThis.document = { getElementById }`) que devuelve un bloque `uk-texts` con un
  catálogo sintético, comprueba lo siguiente:
  - `useText('es').text(clave)` devuelve el texto del bloque, con interpolación `{param}`;
  - una clave que no está en el bloque devuelve la clave misma, y no lanza;
  - el bloque se lee una sola vez, aunque haya varias llamadas.

  La prueba importa el módulo en modo cliente (`import.meta.env.SSR` en `false`; con
  `vi.stubEnv('SSR', false)` o el equivalente de Vitest). Debe fallar, porque hoy `useText` usa el
  catálogo del paquete.
- [X] T003 [P] Prueba unitaria nueva `packages/i18n/tests/lang.test.ts`, que comprueba:
  - `toApiLang('es') === 'es'` y `toApiLang('en') === 'en'`;
  - `LOCALE.es === 'es'` y `LOCALE.en === 'en'`;
  - `LANG_NAMES.es === 'Español'` y `LANG_NAMES.en === 'English'`;
  - `catalogFor('es')` tiene todas las claves de `en.json`, con el texto español donde existe.

  Debe fallar, porque nada de eso existe todavía.

### Implementación

- [X] T004 En `packages/i18n/src/index.ts`, añadir lo que describe [data-model.md](./data-model.md):
  - `export type ApiLang = 'es' | 'en'`;
  - `export function toApiLang(lang: Lang): ApiLang`, que por ahora devuelve `lang`, porque
    `Lang = 'es' | 'en'`; en T027 se añade `de → en`;
  - `export const LOCALE: Record<Lang, string>`, con `es → 'es'` y `en → 'en'`;
  - `export const LANG_NAMES: Record<Lang, string>`, con `es → 'Español'` y `en → 'English'`;
  - `export function catalogFor(lang: Lang): Record<string, string>`, que devuelve
    `{ ...en, ...catalogs[lang] }`;
  - sacar la interpolación de `t()` a una función pura exportada, `format(template, params)`, sin
    cambiar el comportamiento de `t()`.

  Además, exponer una entrada nueva del paquete sin JSON, `"./runtime"` en
  `packages/i18n/package.json` → `src/runtime.ts`, con los tipos (`Lang`, `TextKey`, `ApiLang`),
  `format`, `toApiLang`, `LOCALE` y `LANG_NAMES`. `index.ts` los reexporta desde ahí. Con esto T003
  queda en verde.
- [X] T005 Reescribir `apps/web/src/lib/i18n.ts` según [research R1](./research.md):
  - **En el cliente** importa solo `@urlkit/i18n/runtime`. Lee una vez y de forma perezosa
    `JSON.parse(document.getElementById('uk-texts').textContent)` y busca ahí, con `format`. Si una
    clave falta, devuelve la clave.
  - **En SSR** (`import.meta.env.SSR`) usa `catalogFor(lang)` de `@urlkit/i18n`.
  - Exportar también `text(lang, key, params?)` para el código que no es Vue.
  - En `apps/web/src/lib/share.ts`, cambiar `import { t } from '@urlkit/i18n'` por esa función de
    `lib/i18n.ts`, para que ningún módulo de cliente importe los JSON.

  Las tres islas que importan `type TextKey` de `@urlkit/i18n` (`HistoryIsland.vue`,
  `SignInIsland.vue` y `AccountIsland.vue`) y `components/SaveToHistory.vue` pasan a importarlo de
  `@urlkit/i18n/runtime`. Con esto T002 queda en verde.
- [X] T006 En `apps/web/src/layouts/Base.astro`, escribir el bloque al final de `<body>`, antes del
  `<script>` que ya existe:
  `<script is:inline type="application/json" id="uk-texts" set:html={…} />`. El contenido es
  `JSON.stringify(catalogFor(lang))`, con `<` escapado como `<`, para que ningún texto pueda
  cerrar el elemento.
- [X] T007 Puerta de R1. Ejecutar `pnpm build && pnpm size` y comprobar todo esto:
  1. `grep -l "Es un nombre de uso espec" apps/web/dist/_astro/*.js` no devuelve nada;
  2. todas las páginas bajan unos 30 KB respecto a T001;
  3. en el navegador (`pnpm dev`, o el e2e), `/es/clean` y `/es/check` no muestran errores de CSP en
     la consola y sus islas pintan los textos;
  4. la medida de 011 SC-001 con el método de T001 sigue con un p95 ≤ 100 ms.

  Registrar las cifras en `validation/quality-gates.md`. **Si el punto 1 falla** porque Rollup no
  elimina los JSON del cliente, anotar la causa y usar en su lugar un alias solo para el cliente en
  `apps/web/astro.config.mjs` (`vite.resolve.alias` condicionado al build de cliente), que convierta
  la importación de catálogos en un módulo vacío. Después, repetir la puerta.
- [X] T008 [P] En `packages/i18n/src/report.ts` y en `apps/api/src/presentation/localize.ts`,
  `report-html.ts` y `report-csv.ts`, cambiar `Lang` por `ApiLang` (tipos y `Record<…>`), sin cambiar
  el comportamiento. Comprobar con `pnpm typecheck` y con las pruebas de la API (`pnpm test`).
- [X] T009 [P] En la web, convertir el idioma en la frontera con la API ([R2](./research.md)):
  - `apps/web/src/islands/SignInIsland.vue:62`: `lang: toApiLang(props.lang)`;
  - `apps/web/src/islands/AccountIsland.vue:215`: `body: { lang: toApiLang(props.lang) }`;
  - `apps/web/src/islands/AccountIsland.vue:239`: el cambio de correo, `lang: toApiLang(props.lang)`
    (no estaba en el research; se encontró al hacer esta tarea);
  - `apps/web/src/islands/HistoryIsland.vue:218`: `lang: toApiLang(props.lang)` en el
    `URLSearchParams`.

  `HistoryIsland.vue:268` **no cambia**: pasa el idioma a la web, no a la API.
- [X] T010 [P] Usar `LOCALE[lang]` en lugar de `lang` en `Intl` y `toLocale*String`
  ([R3](./research.md)):
  - `apps/web/src/islands/AccountIsland.vue`, líneas 56, 58 y 91;
  - `apps/web/src/islands/HistoryIsland.vue:107`;
  - `apps/web/src/results/ReputationResult.vue:23`;
  - `apps/web/src/results/SecurityResult.vue:34`;
  - `apps/web/src/results/CheckResult.vue:129`;
  - `apps/web/src/pages/[lang]/api.astro:46`, cambiando `es ? 'es' : 'en'` por `LOCALE[lang]`.

  En `apps/web/src/layouts/Base.astro`, `<html lang={LOCALE[lang]}>` y `hreflang={LOCALE[other]}`.
- [X] T011 Puertas completas: `pnpm lint && pnpm typecheck && pnpm boundaries && pnpm test` y
  `PW_CHANNEL=chrome pnpm test:e2e`. Todo en verde, sin cambiar pruebas que ya existen.

**Checkpoint**: la base se puede publicar sola y deja unos 30 KB de margen en todas las páginas.

---

## Phase 3: User Story 2 - Cambiar de idioma con las banderas (Priority: P1)

**Goal**: el botón «otro idioma» pasa a ser una bandera por idioma, en el orden Suiza, Reino Unido y
México. En esta fase solo existen las de Reino Unido y México; la de Suiza aparece sola en US1, en
cuanto `de` entra en `LANGS`.

**Independent Test**: en `/es/clean#u=…`, pulsar la bandera del Reino Unido lleva a `/en/clean#u=…`
con la misma entrada. Pasar el ratón muestra «English». axe AA pasa y la página cabe en 320 px.

### Tests (en rojo antes de implementar)

- [X] T012 [P] [US2] e2e nuevo `apps/web/tests/e2e/language.spec.ts`, describe «selector». Para cada
  idioma de origen y cada uno de destino distinto, comprueba lo siguiente:
  - el enlace del destino está dentro de `getByRole('navigation', { name: <ui.lang.label del origen> })`;
  - su nombre accesible es `LANG_NAMES[destino]` y su `title` es ese mismo texto;
  - pulsarlo en `/<origen>/clean#u=<entrada codificada>` lleva a `/<destino>/clean#u=…` y el campo
    tiene la misma entrada;
  - el enlace del idioma actual tiene `aria-current="page"`;
  - los enlaces aparecen en el orden fijo de [contracts/ui-language.md](./contracts/ui-language.md),
    filtrado por los idiomas que existen.

  Recorre `LANGS` importado de `@urlkit/i18n`, así que en US1 cubre el alemán sin cambiarla.
- [X] T013 [P] [US2] Prueba unitaria en `packages/i18n/tests/lang.test.ts` (ampliar T003): una
  constante nueva, `FLAG_ORDER`, vale `['de', 'en', 'es']`, y `LANG_NAMES.de` vale
  `'Schwiizerdütsch'`. Debe fallar.

### Implementación

- [X] T014 [P] [US2] Crear `apps/web/public/flags/gb.svg`: Union Flag 1:2 (`viewBox="0 0 60 30"`),
  azul `#012169`, rojo `#C8102E` y blanco, con las cruces de San Andrés y San Patricio en
  contracambio y la de San Jorge orlada, según la construcción oficial ([research R4](./research.md)).
  Sin `<script>`, sin `<style>` ni referencias externas, y con `role="img"` y sin `<title>`: el nombre
  accesible lo pone el `alt`.
- [X] T015 [P] [US2] Crear `apps/web/public/flags/ch.svg`: cuadrada (`viewBox="0 0 32 32"`), rojo
  `#FF0000` y cruz blanca de brazos 6 de ancho y 20 de punta a punta, centrada
  ([research R4](./research.md)). Mismas reglas que T014. No se muestra hasta US1. *(Desde el
  2026-12-15, rectangular 2:3, `viewBox="0 0 48 32"`, por decisión de la persona.)*
- [X] T016 [US2] Crear `apps/web/public/flags/mx.svg` a mano (*cambiado el 2026-12-13 por decisión
  de la persona: las tres banderas se generan aquí y son pequeñas; no se descarga nada*):
  - proporción 4:7 (`viewBox="0 0 21 12"`);
  - verde `#006847`, blanco y rojo `#CE1126`;
  - escudo simplificado ([research R4](./research.md)).

  Registrar en `specs/014-swiss-german-ui/validation/flags.md` (fichero nuevo) la construcción y el
  tamaño de las tres banderas, y el riesgo legal del escudo simplificado.
- [X] T017 [US2] En `packages/i18n/src/runtime.ts`, añadir
  `export const FLAG_ORDER = ['de', 'en', 'es'] as const` y `LANG_NAMES.de = 'Schwiizerdütsch'`. El
  tipo de `LANG_NAMES` pasa a `Record<Lang | 'de', string>` hasta T027. Quitar `ui.lang.other` de
  `packages/i18n/src/es.json` y `en.json`. `ui.lang.label` («Idioma» / «Language») ya existe. Con esto
  T013 queda en verde.
- [X] T018 [US2] En `apps/web/src/layouts/Base.astro`, sustituir el enlace `.lang` por el selector de
  [contracts/ui-language.md](./contracts/ui-language.md):
  - `<nav class="langs" aria-label={t('ui.lang.label', lang)}>` con un `<a>` por cada idioma de
    `FLAG_ORDER` que esté en `LANGS`;
  - cada `<a>` con `href` a `/${l}/${page}`, `hreflang` y `lang` con el valor de `LOCALE[l]`,
    `title={LANG_NAMES[l]}`, `data-keep-fragment`, y `aria-current="page"` si `l === lang`;
  - dentro, `<img src="/flags/{ch.svg|gb.svg|mx.svg}" alt={LANG_NAMES[l]}>`, con `width` y `height`
    de [data-model.md](./data-model.md) (18 × 18, 36 × 18 y 32 × 18).

  CSS:
  - cada enlace con `min-width: 24px; min-height: 24px` por relleno, `display: inline-flex` y
    centrado;
  - la bandera con un borde fino de `var(--color-border)`, para que el blanco de la suiza y la
    británica se vea en el tema claro;
  - el actual con un subrayado de 3 px en `var(--color-text)` bajo la bandera. Así no depende del
    color y tiene ≥ 3:1 en los dos temas (WCAG 1.4.11);
  - foco visible con el `:focus-visible` global.

  Quitar `other`, `otherHref` y el `<link rel="alternate">` único. En su lugar, emitir un
  `<link rel="alternate">` por cada idioma de `LANGS` distinto del actual; T036 (US3) lo comprueba.
- [X] T019 [US2] Barra a 320 px ([research R5](./research.md)): en `Base.astro`, `.bar` con
  `flex-wrap: wrap`, y `.bar-end` en su propia fila bajo la marca cuando no cabe. Ajustar las pruebas
  que buscaban el botón por su texto «English» / «Español» (`grep -rn "ui.lang.other\|'English'\|'Español'"
  apps/web/tests/e2e`) para que usen la navegación del selector.
- [X] T020 [US2] Ejecutar `PW_CHANNEL=chrome pnpm test:e2e`. Deben pasar T012 y `pages.spec.ts` (axe y
  320 px en todas las páginas). Hacer una captura de la barra en escritorio y a 320 px, en los temas
  claro y oscuro, y anotarla en `validation/quality-gates.md`.

**Checkpoint**: US2 se puede publicar sin alemán, con dos banderas.

---

## Phase 4: User Story 1 - Ver la web en alemán (Priority: P1) 🎯

**Goal**: `/de/` existe con todas las páginas en alemán estándar suizo, la raíz lleva allí a los
navegadores en alemán y la bandera suiza aparece en el selector.

**Independent Test**: un navegador `de-DE` en la raíz llega a `/de/`; ninguna página `/de/` muestra
texto de interfaz en otro idioma; las fechas e importes siguen el formato de-CH.

### Tests (en rojo antes de implementar)

- [X] T021 [P] [US1] Ampliar `packages/i18n/tests/parity.test.ts` a los tres catálogos, importando
  `de.json`. Para cada par de idiomas comprueba:
  - las mismas claves;
  - los mismos marcadores `{param}`;
  - ningún texto vacío;
  - un texto para cada código de `CODES` del núcleo.

  Los catálogos de informes siguen comparando solo `es` y `en` (FR-023). Debe fallar, porque
  `de.json` no existe.
- [X] T022 [P] [US1] Ampliar `packages/i18n/tests/check-wording.test.ts` con `de` (FR-031):
  - la expresión prohibida es
    `/\bsicher(e[nrms]?)?\b|vertrauensw(ü|ue)rdig|unbedenklich|harmlos|ungef(ä|ae)hrlich/i`, que no
    atrapa «Sicherheit» ([research R6](./research.md));
  - la excepción sigue siendo `check.disclaimer.no-signals`, y en alemán ese texto tiene que
    contener `/keine Garantie|garantiert nicht/i`, `/Passw(ö|oe)rter/i` y `/Zahlungsdaten/i`;
  - un `it` nuevo: ningún valor de `de.json` contiene `ß` (SC-006).
- [X] T023 [P] [US1] Ampliar `apps/web/tests/e2e/navigation.spec.ts`, en el bucle de idiomas de la
  raíz, con `['de-DE', 'de']`, `['de-CH', 'de']`, `['de-AT', 'de']`, `['de', 'de']` y
  `['gsw', 'de']` (SC-002). Debe fallar.
- [X] T024 [P] [US1] En `apps/web/tests/e2e/pages.spec.ts`, añadir a `PAGES` `/de/`, `/de/about`,
  `/de/api` y `/de/account/sign-in`.
- [X] T025 [P] [US1] En `apps/web/tests/e2e/language.spec.ts`, un describe nuevo, «sin texto ajeno en
  /de/» (SC-001). Para cada página de `apps/web/src/pages/[lang]/` (las doce herramientas, `''`,
  `about`, `api`, `account`, `account/sign-in` y `account/history`):
  - abre `/de/<página>`;
  - comprueba `html[lang="de-CH"]`;
  - toma `document.body.innerText` y falla si contiene algún valor de `en.json` o `es.json` de 12
    caracteres o más que no sea también el valor de esa clave en `de.json` (así quedan fuera los
    nombres de las herramientas y las marcas, que son iguales en los tres).

  Debe fallar, porque `/de/` no existe.

### Implementación

- [X] T026 [US1] Escribir el glosario `specs/014-swiss-german-ui/validation/glossary.md`
  ([research R9](./research.md)), con:
  - los términos que fija R9;
  - el trato: *Sie*, formal, como corresponde a un servicio;
  - la norma suiza: «ss» en lugar de «ß» y comillas «…» como en Suiza;
  - los nombres que no se traducen: los de las herramientas, URL Pocket Knife, API, Smart Check y
    Stripe;
  - cómo se dicen los niveles de Smart Check: rojo *Rot*, amarillo *Gelb*, «incompleto»
    *Unvollständig* y «sin señales de alarma» *Keine Warnzeichen*.
- [X] T027 [US1] Añadir el idioma en `packages/i18n/src/runtime.ts` e `index.ts`:
  - `Lang = 'es' | 'en' | 'de'` y `LANGS = ['es', 'en', 'de']`;
  - `isLang`, que acepte `de`;
  - `toApiLang('de') === 'en'`;
  - `LOCALE.de = 'de-CH'`;
  - el tipo de `LANG_NAMES`, de vuelta a `Record<Lang, string>`;
  - `catalogs` con `de`.

  Ampliar `packages/i18n/tests/lang.test.ts` con `toApiLang('de') === 'en'` y
  `LOCALE.de === 'de-CH'`.
- [X] T028 [US1] Crear `packages/i18n/src/de.json` con las claves de los grupos de mensajes del
  núcleo, que son las que hablan de seguridad: `check.*`, `explain.*`, `headers.*`, `tls.*`,
  `inspect.*`, `reputation.*`, `dns.*`, `clean.*`, `metadata.*`, `security.*`, `parse.*`, `url.*`,
  `input.*` y `host.*`, unas 214. Traducir del español y el inglés según el glosario, con los mismos
  `{param}`.
- [X] T029 [US1] Añadir a `packages/i18n/src/de.json` los textos de interfaz de las herramientas:
  `ui.check.*`, `ui.security.*`, `ui.reputation.*`, `ui.inspect.*`, `ui.explain.*`, `ui.clean.*`,
  `ui.parse.*`, `ui.diff.*`, `ui.tls.*`, `ui.headers.*`, `ui.metadata.*`, `ui.dns.*`, `ui.tool.*` y
  `ui.home.*`, unas 370.
- [X] T030 [US1] Completar `packages/i18n/src/de.json` con `ui.account.*`, `ui.history.*` y el resto
  de `ui.*` (`ui.nav`, `ui.part`, `ui.input`, `ui.copyLink`, `ui.site`, `ui.lang.label` = «Sprache»,
  `ui.skip`, `ui.footer`, `ui.local`, `ui.copy`, `ui.copied`, `ui.sendTo` y `ui.error`). Con esto
  pasan T021 y T022. Ejecutar `pnpm vitest run packages/i18n`.
- [X] T031 [US1] Prosa de `apps/web/src/pages/[lang]/about.astro` ([research R7](./research.md)):
  - una función local `pick(lang, { es, en, de })`;
  - el `es ? (…) : (…)` del cuerpo, `title` y `description` pasan a `pick`;
  - el bloque en alemán, traducido del español según el glosario, con la misma estructura de
    encabezados y listas.
- [X] T032 [US1] Prosa de `apps/web/src/pages/[lang]/api.astro`: cambiar los 21 `es ? … : …` (eran 36,
  más la función `perWindow`) por
  `pick(lang, { es, en, de })` con su texto alemán. Los ejemplos de código y de `curl` no se traducen.
  Donde la página explica `?lang`, el texto alemán dice que la API responde en español o inglés
  (FR-020).
- [X] T033 [US1] Raíz, en `apps/web/src/pages/index.astro`
  ([contracts/ui-language.md](./contracts/ui-language.md)):
  - normalizar `preferred` con `.replace('_', '-')`;
  - `preferred.startsWith('de') || preferred.startsWith('gsw')` lleva a `de`; si no, `es` lleva a
    `es` y lo demás a `en`;
  - añadir `· <a href="/de/" hreflang="de-CH" lang="de-CH">Deutsch</a>` a los enlaces;
  - la meta refresh sigue en `/en/`;
  - actualizar el comentario de cabecera.

  Con esto pasa T023.
- [X] T034 [US1] Ejecutar `pnpm build && pnpm size`: las páginas `/de/` también están por debajo de
  150 KB (SC-005). Ejecutar `PW_CHANNEL=chrome pnpm test:e2e`: pasan T012 (ya con tres banderas), T023,
  T024 y T025. Corregir en `de.json`, `about.astro` o `api.astro` cada texto ajeno que encuentre T025.
- [X] T035 [US1] Comprobación manual con [quickstart.md](./quickstart.md), sección 4:
  - el `title` de las tres banderas y su lectura con VoiceOver;
  - las fechas e importes en `/de/account` (`1’234.50`, `13.12.2026`);
  - el correo de acceso en inglés desde `/de/account/sign-in`, en Mailpit, con su enlace a `/en/`;
  - Smart Check en `/de/check`.

  Registrar el resultado en `validation/quality-gates.md`.

**Checkpoint**: el alemán funciona en local. **No se publica** hasta T040.

---

## Phase 5: User Story 3 - La 404 y los buscadores conocen el alemán (Priority: P3)

**Goal**: la 404 es trilingüe y cada página declara sus otras dos versiones.

**Independent Test**: una ruta inexistente responde 404 con tres enlaces; cada página tiene dos
`<link rel="alternate">`, cada uno con su `hreflang`.

- [X] T036 [P] [US3] En `apps/web/tests/e2e/pages.spec.ts`, ampliar la prueba de la 404 (001/T112a) con el
  enlace «Zur Startseite» → `/de/`, que debe fallar. En `language.spec.ts`, añadir una prueba: en
  `/es/clean`, `/en/clean` y `/de/clean` hay exactamente dos `link[rel=alternate]`, con los `hreflang`
  y `href` de los otros dos idiomas (`de-CH` → `/de/clean`, `en` → `/en/clean`, `es` → `/es/clean`).
- [X] T037 [US3] En `apps/web/src/pages/404.astro`:
  - un `<p lang="de-CH">` con la frase en alemán;
  - un enlace `<a href="/de/" hreflang="de-CH" lang="de-CH">Zur Startseite</a>`;
  - «once herramientas» / «eleven tools» pasan a «doce» / «twelve» ([research R8](./research.md));
  - el comentario de cabecera pasa a decir «three languages».
- [X] T038 [US3] Confirmar que los `<link rel="alternate">` de T018 cumplen T036, y ejecutar los e2e.

---

## Phase 6: Polish, revisión y publicación

**Purpose**: la revisión de la traducción (FR-032), los registros y el estado del proyecto.

- [X] T039 Ejecutar todas las puertas de CI: `pnpm lint`, `pnpm typecheck`, `pnpm boundaries`,
  `pnpm test`, `PW_CHANNEL=chrome pnpm test:e2e`, `pnpm build`, `pnpm size` y `pnpm lhci`. Registrar
  en `validation/quality-gates.md` las cifras finales de `pnpm size` por página, Lighthouse de `/de/` y
  `/de/check`, y una nueva medida de 011 SC-001 en `/de/check`.
- [ ] T040 **Revisión por una persona** nativa o con dominio de de-CH (FR-032, SC-007). Prepararla en
  `specs/014-swiss-german-ui/validation/translation-review.md` (fichero nuevo), con:
  - qué revisar como mínimo: Smart Check (`check.*`, `ui.check.*`), Security Analysis, URL Reputation
    y los errores;
  - el glosario;
  - cómo verlo: `/de/` en local o una vista previa;
  - una tabla para las correcciones (clave, texto, corrección y motivo).

  Aplicar las correcciones en `de.json`, `about.astro` y `api.astro`, y volver a ejecutar T021, T022 y
  T025. Esta tarea **la cierra la persona**: Claude prepara y aplica, pero no revisa su propia
  traducción.
- [X] T041 Recordar a la persona, antes de publicar, la revisión legal de la cruz suiza, que ya estaba
  pendiente por el logotipo y ahora incluye la bandera del selector ([research R4](./research.md)).
  Anotar en `validation/flags.md` la fecha y lo que decida.
  - Hecho: recordado el 2026-12-13. La 014 se publicó ese día y la persona decidió el 2026-12-15
    mantenerla publicada; la revisión legal sigue pendiente y se hace con la web en línea.
- [X] T042 Actualizar `CLAUDE.md`, sección «Estado actual»:
  - la 014, con su estado y lo que falta (T040, T041);
  - el catálogo por página como regla fácil de romper: **ningún módulo de cliente importa los JSON de
    `@urlkit/i18n`**, y los textos llegan en el bloque `uk-texts`;
  - `.specify/feature.json` apunta a la 014;
  - FR-007 de la 001 enmendada.

  Añadir a `specs/001-mvp-url-toolkit/spec.md`, en FR-007, una nota que remita a la 014.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (fase 1)**: sin dependencias.
- **Foundational (fase 2)**: depende de T001, porque necesita la línea base. **Bloquea todas las
  historias.**
- **US2 (fase 3)**: depende de la fase 2.
- **US1 (fase 4)**: depende de la fase 2 y de T017–T018 (US2), porque la bandera suiza y `LANG_NAMES`
  salen de ahí.
- **US3 (fase 5)**: depende de US1, porque necesita `/de/`.
- **Polish (fase 6)**: depende de todas.

### Within Each Phase

- Pruebas en rojo antes que la implementación: T002–T003 antes que T004–T006; T012–T013 antes que
  T017–T018; T021–T025 antes que T027–T033; T036 antes que T037.
- T007 es una puerta: ninguna tarea de las fases 3–6 empieza si falla.
- T028 → T029 → T030 son secuenciales, porque escriben el mismo fichero.

### Parallel Opportunities

- Fase 2: T002 ∥ T003; después, T008 ∥ T009 ∥ T010 (ficheros distintos), una vez hechos T004 y T005.
- Fase 3: T012 ∥ T013 ∥ T014 ∥ T015.
- Fase 4: T021 ∥ T022 ∥ T023 ∥ T024 ∥ T025; T031 ∥ T032 ∥ T033 (páginas distintas), en paralelo con
  T028–T030.

### Parallel Example: User Story 1

```text
# Pruebas en rojo, a la vez:
T021 parity.test.ts (tres catálogos)
T022 check-wording.test.ts (alemán, sin ß)
T023 navigation.spec.ts (de-*, gsw)
T024 pages.spec.ts (/de/…)
T025 language.spec.ts (sin texto ajeno)

# Traducción del catálogo (secuencial) y, a la vez, la prosa:
T028 → T029 → T030 de.json
T031 about.astro ∥ T032 api.astro ∥ T033 index.astro
```

---

## Implementation Strategy

### MVP

1. Fases 1 y 2: el catálogo por página. **Se puede publicar sola** y da margen a todas las páginas;
   hoy la portada está a 0,9 KB del límite.
2. Fase 3 (US2): el selector de banderas con español e inglés. También se puede publicar.
3. Fase 4 (US1): el alemán en local. **Es lo que la persona pidió**, pero no sale hasta T040.

### Incremental Delivery

- `production` puede avanzar tras las fases 2 y 3 sin el alemán.
- Mientras T040 esté abierta, `production` no debe avanzar a un commit que incluya la fase 4. Si hiciera
  falta publicar otra cosa en ese tiempo, la persona decide cómo separarlo
  ([research R9](./research.md)).
- Precisión del 2026-12-15: `production` avanzó a `5c3f378`, con la fase 4, el 2026-12-13, y la persona
  decidió mantenerlo. T040 se cierra con la web en línea.

### Notes

- Ninguna tarea cambia `packages/contracts`, `openapi.json` ni el SDK (FR-020). Si una lo necesitara,
  está mal planteada.
- Ningún módulo de cliente puede importar `@urlkit/i18n` (los JSON), solo `@urlkit/i18n/runtime`.
  T007 lo comprueba en el build. Si conviene que no vuelva a pasar, añadir esa regla a
  `.dependency-cruiser.cjs` es una mejora posible, no una tarea de esta spec.
