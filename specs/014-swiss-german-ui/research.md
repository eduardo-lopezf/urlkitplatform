# Research: Alemán estándar suizo en la interfaz web

Fase 0 del plan de la 014. Cada decisión con su razón y sus alternativas. Lo comprobado contra el
código y el build está a fecha de 2026-12-13 (`main` en `8b174f2` más la raíz de la 001/T035 ya
cambiada en local para dar el inglés por defecto).

## R1 — El catálogo no puede seguir entrando entero en el JavaScript de cada página

**Hallazgo**: `pnpm size` da hoy entre **140,3 y 149,1 KB** comprimidos por página, frente a un
límite de 150 KB. La portada (`/es/`) está a 0,9 KB del límite. Los dos catálogos (`es.json` y
`en.json`) viajan juntos en un solo fragmento, `dist/_astro/i18n.*.js`, de **30,6 KB comprimidos**,
que cargan todas las páginas con islas: `apps/web/src/lib/i18n.ts` importa `t` de `@urlkit/i18n`, y
`t` importa los dos JSON de forma estática. Un tercer catálogo, de unos 15–16 KB comprimidos, deja
**todas** las páginas por encima del límite. Ni recortando código se recuperan esos 16 KB.

**Decision**: **cada página entrega solo el catálogo de su idioma, como datos y no como código.**

- `Base.astro` escribe el catálogo del idioma de la página en un bloque
  `<script type="application/json" id="uk-texts">`. Es un bloque de datos: el navegador no lo
  ejecuta y la CSP (`script-src` con *hashes*) no se aplica a él. Eso se comprueba en la primera tarea.
- En el navegador, `apps/web/src/lib/i18n.ts` (y `lib/share.ts`, el otro módulo de cliente que hoy
  llama a `t`) **leen los textos de ese bloque** una vez, y ya no importan los JSON.
- En el servidor (al compilar, cuando Astro pinta las islas), siguen usando el catálogo del paquete.
  La rama se elige con `import.meta.env.SSR`, que Vite sustituye por una constante. Así Rollup puede
  quitar la importación de los JSON del paquete del cliente. **La primera tarea lo demuestra en el build
  antes de traducir nada**: ningún `.js` de `dist/_astro/` contiene un texto del catálogo, y `pnpm size` baja
  unos 30 KB en todas las páginas.
- El bloque lleva el catálogo del idioma **ya combinado con el inglés** (`{ ...en, ...de }`): el
  respaldo de `t()` en el navegador sigue siendo el inglés, como hoy, y nunca el código (spec, Edge
  Cases). Con la prueba de paridad (R6) no debería hacer falta nunca.

**Efecto medido a priori**: el JavaScript de cada página baja unos 30 KB y el HTML sube unos 15 KB
comprimidos (un solo catálogo). El total que descarga una visita baja. Lo que se pierde es la caché:
hoy el fragmento `i18n` se descarga una vez y vale para todas las páginas, y con esta decisión cada
página trae su catálogo. 15 KB por página en 4G son unos 20 ms, dentro de la carga inicial < 1 s de
la constitución. Lighthouse CI (`pnpm lhci`) lo vigila.

**Rationale**: es la única opción que no crece con cada idioma: el coste por página es el de un
catálogo, haya dos idiomas o diez. Además deja de enviar a cada persona un idioma que no lee.

**Alternatives considered**:

- **Un fragmento JS por idioma con `import()` dinámico**: Vite crearía tres fragmentos y cada página
  cargaría el suyo, pero `.size-limit.mjs` sigue todas las importaciones dinámicas de un fragmento y
  contaría las tres. Habría que cambiar la medida para que dejara de contar lo que sí se puede
  descargar. Además, la isla tendría que esperar a la carga para pintar el primer fotograma, y Smart
  Check depende de pintar la caja del nivel en el primero (011 SC-001, `CheckResult.vue`).
- **Pasar los textos como *props* de cada isla**: Astro serializa los *props* en el HTML de cada isla.
  Una página con varias islas repetiría el catálogo, o habría que calcular qué claves usa cada una.
- **Tres builds, uno por idioma, con un alias distinto**: triplica el tiempo de build y complica
  Pages (un directorio de salida).
- **Subir el límite de 150 KB**: lo fija la constitución, y no lo cambia una feature.
- **Fichero JSON aparte con `fetch` al hidratar**: retrasa la primera pintura de las islas (otra
  petición) por el mismo ahorro que el bloque en línea.

## R2 — `Lang` de la web y `Lang` de la API se separan

**Decision**: `@urlkit/i18n` exporta dos tipos:

- `Lang = 'es' | 'en' | 'de'`, los idiomas de la interfaz, con `LANGS` en el orden de la URL.
- `ApiLang = 'es' | 'en'`, los idiomas del contrato `/v1`, con `toApiLang(lang)`, que convierte `de`
  en `en` (spec FR-021).

La API (`presentation/localize.ts`, `report-html.ts`, `report-csv.ts`) y el catálogo de informes
(`report.ts`) pasan a usar `ApiLang`. `MailLang` ya es `'es' | 'en'` y no cambia. Los esquemas de
`packages/contracts` (`z.enum(['es', 'en'])` en `account.ts` y `reports.ts`) **no se tocan**:
`openapi.json`, el SDK y la versión del contrato no cambian (FR-020).

En la web, las cuatro llamadas que envían un idioma a la API lo convierten con `toApiLang`:

| Dónde | Qué envía | Hoy |
|---|---|---|
| `islands/SignInIsland.vue:62` | `body: { email, lang }` (correo de acceso) | `props.lang` |
| `islands/AccountIsland.vue:215` | `body: { lang }` (Checkout y Customer Portal) | `props.lang` |
| `islands/AccountIsland.vue:239` | `body: { email, lang }` (correo de cambio de dirección; añadida en T009) | `props.lang` |
| `islands/HistoryIsland.vue:218` | `?lang=` del informe | `props.lang` |

`HistoryIsland.vue:268` también pasa `lang` a los componentes de resultados, pero eso es la web, no
la API, y sigue con `props.lang`.

**Rationale**: si `Lang` se ampliara sin más, la API compilaría, porque `de` nunca llegaría (el
contrato lo rechaza antes). Pero `Record<Lang, …>` obligaría a dar textos alemanes a los informes, y
cualquier llamada nueva de la web podría enviar `de` y recibir un 400. Con un tipo propio, el
compilador obliga a convertir en la frontera.

**Alternatives considered**: ampliar también el contrato con `de` y responder en inglés. Eso es un
cambio MINOR del contrato que promete algo que no se cumple, y la spec lo descarta (FR-020).

## R3 — El formato de fechas y números sigue a de-CH, y la etiqueta de la página también

**Decision**: un mapa `LOCALE: Record<Lang, string>` en `@urlkit/i18n`, con `es → 'es'`,
`en → 'en'` y `de → 'de-CH'`, es lo que se pasa a `Intl` y a `toLocale*String` y lo que se escribe en
`<html lang>` y en `hreflang`. Hoy esos sitios reciben `lang` directamente:

- `AccountIsland.vue` (líneas 56, 58 y 91), `HistoryIsland.vue:107`, `ReputationResult.vue:23`,
  `SecurityResult.vue:34` y `CheckResult.vue:129`.
- `api.astro:46` (`x.toLocaleString(es ? 'es' : 'en')`).
- `Base.astro`: `<html lang>` y los `<link rel="alternate" hreflang>`.

Para `es` y `en` el valor no cambia, así que las pruebas actuales no varían.

**Rationale**: con `Intl` y `de-CH` se obtienen sin escribir nada a mano los separadores suizos (el
apóstrofo de los miles, `1’234`), el orden de las fechas y los nombres de los meses (FR-003). La URL
se queda en `/de/` (decisión de la persona) y la etiqueta lingüística dice la variante.

## R4 — Las banderas: formato, proporciones, origen y aviso legal

**Decision**:

- **Suiza y Reino Unido, SVG escritos a mano** a partir de su construcción oficial, de pocos cientos
  de bytes cada uno:
  - **Suiza**: cuadrada. Rojo `#FF0000`, que es el valor para pantallas que publica la
    Confederación. Cruz blanca de brazos 1/6 más largos que anchos: en un campo de 32, los brazos
    miden 6 de ancho y la cruz 20 de punta a punta. *(Cambiado el 2026-12-15 por decisión de la
    persona)*: rectangular, 2:3, como la bandera suiza de navegación, para que las tres banderas
    tengan forma de rectángulo. La cruz no cambia de tamaño y queda centrada en un campo de 48 × 32.
  - **Reino Unido**: Union Flag en proporción 1:2, con las cruces de San Jorge, San Andrés y San
    Patricio en su contracambio. Azul `#012169` y rojo `#C8102E`.
- **México, también SVG escrito a mano** (*corregido el 2026-12-13 por decisión de la persona*):
  proporción 4:7, verde `#006847`, blanco y rojo `#CE1126`, con el escudo **simplificado**, es decir,
  el águila, el nopal y la corona de ramas en unas pocas formas.
  - El plan proponía rasterizar el original de Wikimedia Commons (117 KB, del que habría salido un PNG
    de 1–2 KB). La persona prefirió que las tres banderas se generen aquí y sean pequeñas.
  - A 18 px de alto el escudo mide unos 6 px, y no se distingue del oficial.
  - **Riesgo**: la **Ley sobre el Escudo, la Bandera y el Himno Nacionales** pide reproducir el escudo
    conforme al modelo oficial. Se suma a la revisión legal antes de publicar (ver «Aviso legal»).
    Si la revisión lo pide, se sustituye por el PNG del modelo oficial sin tocar nada más.
  - El registro está en `validation/flags.md`.
- Se muestran **a la misma altura** (18 px) y con su proporción real, sin recortar: recortar la
  Union Flag la deforma y recortar la mexicana corta el escudo.
- Se sirven desde `apps/web/public/flags/` (`ch.svg`, `gb.svg`, `mx.svg`): son del mismo origen, sin
  cambio en la CSP (`img-src 'self' data:`) y sin JavaScript (FR-016).

**Aviso legal**: la cruz suiza está protegida por la ley suiza de protección de escudos
(*Wappenschutzgesetz*). Usar la bandera para señalar un idioma no indica procedencia ni relación con
la Confederación, y es un uso extendido. Aun así, se suma a la **revisión legal de la cruz que ya está
pendiente** por el logotipo (memoria del proyecto). Es un recordatorio antes de publicar, no algo
que bloquee la implementación. El escudo simplificado de la bandera mexicana entra en la misma
revisión.

**Alternatives considered**: banderas como emoji (🇨🇭, 🇬🇧, 🇲🇽). Windows no las pinta: muestra
las letras «CH», «GB» y «MX». Las de una biblioteca de iconos, como `flag-icons`, serían una
dependencia nueva por tres ficheros (Principio VII).

## R5 — El selector: enlaces, `title` y la barra a 320 px

**Decision**:

- El selector es un `<nav>` con su `aria-label` (`ui.lang.label`, que ya existe en los catálogos sin
  usarse: «Idioma», «Language» y, nuevo, «Sprache»). Dentro hay **tres enlaces normales** en el orden fijo Suiza, Reino Unido y México
  (spec, Assumptions). Cada uno lleva:
  - `href` a la misma página en ese idioma, con `hreflang` y `lang` de ese idioma;
  - `title` con el nombre del idioma, para el rótulo al pasar el ratón (FR-011);
  - la imagen con `alt` igual a ese mismo nombre, que es su nombre accesible (FR-012).
- Los tres nombres («Schwiizerdütsch», «English» y «Español») **son constantes**, no textos del
  catálogo: no cambian con el idioma de la página (FR-011). Viven en `@urlkit/i18n` como
  `LANG_NAMES`.
- El enlace del idioma actual lleva `aria-current="page"` y un subrayado grueso bajo la bandera, que
  no depende del color (FR-013): se distingue por la forma y tiene contraste ≥ 3:1 con el fondo en
  los dos temas (WCAG 1.4.11).
- Cada enlace mide al menos 24 × 24 px por relleno, aunque la bandera mida 18 px de alto (WCAG 2.5.8,
  FR-015).
- Se conserva el fragmento con el script que ya existe en `Base.astro`, `data-keep-fragment`, que
  ahora se aplica a los tres enlaces. **Sin JavaScript** el selector sigue funcionando y solo pierde el
  fragmento, como hoy (FR-016).
- **A 320 px**, la barra pasa a dos filas: arriba la marca, debajo la cuenta y las banderas
  (`flex-wrap`). Hoy caben la marca, «Cuenta» y un botón. Con tres banderas (unos 130 px) no caben en
  los 288 px útiles, y la marca no se recorta.
- `ui.lang.other` («English» o «Español» en el botón actual) deja de usarse y se quita de los
  catálogos. Es un texto de interfaz, no un código publicado (Principio X), así que quitarlo no es una
  deprecación.

**Rationale**: con `title`, el navegador pinta el rótulo sin JavaScript y sin cumplir WCAG 1.4.13,
que no se aplica al rótulo nativo. Que el nombre accesible sea el mismo texto que se ve evita que
quien maneja la web por voz no encuentre la bandera (WCAG 2.5.3).

**Alternatives considered**:

- **Un rótulo propio con CSS** (`:hover` y `:focus-visible`): aparece al instante, pero WCAG 1.4.13
  exige poder cerrarlo con Escape, y eso necesita JavaScript.
- **Un menú desplegable**: cambiar costaría dos clics, contra SC-003.

## R6 — Pruebas de los textos alemanes

**Decision**:

- `packages/i18n/tests/parity.test.ts` pasa de comparar `es` con `en` a recorrer los tres catálogos.
  Comprueba las mismas claves, los mismos marcadores `{param}`, ningún texto vacío y un texto para
  cada código del núcleo. Los catálogos de informes siguen en `es` y `en` (FR-023).
- `check-wording.test.ts` añade `de` con su propia expresión prohibida:
  `sicher|vertrauenswürdig|vertrauenswuerdig|unbedenklich|harmlos|ungefährlich`. El aviso
  `check.disclaimer.no-signals` sigue siendo la excepción, y en alemán debe decir que no garantiza
  nada (`keine Garantie|garantiert nicht`). Atención: «sicher» también es parte de «Sicherheit»
  (seguridad, en «Security Analysis»). La expresión usa `\bsicher\b` y sus flexiones
  (`sichere[nrms]?`) para no prohibir la palabra «Sicherheit», que nombra una herramienta.
- Una prueba nueva impide la «ß» en todo `de.json` (FR-031, SC-006).
- **e2e**: `pages.spec.ts` añade las páginas `/de/` a la auditoría axe y a la de 320 px.
  `navigation.spec.ts` añade `de-DE`, `de-CH`, `de-AT` y `gsw` a los idiomas de la raíz (SC-002). Una
  prueba nueva recorre todas las páginas `/de/` y falla si encuentra en el texto visible un valor de
  `en.json` o `es.json` que no sea también el de `de.json` (SC-001; quedan fuera los nombres de las
  herramientas, que son iguales en los tres).

**Rationale**: la paridad la exige la constitución (Principio X). La prueba de palabras es la
garantía de SC-005 de la 011, que tiene que valer en cualquier idioma.

## R7 — La prosa de «Acerca de» y de la página de la API

**Decision**: `about.astro` tiene dos bloques enteros (`es ? (…) : (…)`) y `api.astro`, 21 ternarios
`es ? … : …`. Se cambian por una función local `pick(lang, { es, en, de })`, y en `about.astro` por
tres bloques elegidos con ella. Es el cambio mínimo: la estructura de cada página no se toca y no se
mueve prosa a los catálogos. Esos textos solo se usan en el servidor, al compilar, y no pesan en el
JavaScript.

**Alternatives considered**: llevar la prosa a `de.json`. Engordaría el catálogo que cada página
entrega (R1) con textos que solo usan dos páginas.

## R8 — La raíz y la 404

**Decision**:

- **Raíz** (`pages/index.astro`): sobre lo que ya hace desde la 001/T035, el primer idioma preferido
  que empieza por `de` o `gsw`, sin distinguir mayúsculas y aceptando `_` como `-`, lleva a `/de/`.
  Sin JavaScript sigue yendo a `/en/`, y la raíz enlaza los tres idiomas (FR-005 a FR-007).
- **404** (`pages/404.astro`): una frase y un enlace más en alemán, con `lang="de-CH"`. De paso se
  corrige «once herramientas», que hoy dice la 404 cuando ya son doce. Es una errata que esta feature
  toca igualmente.

## R9 — Revisión de la traducción

**Decision**: la traducción inicial la hace Claude, en un solo fichero, `de.json`, más la prosa de
R7, con un glosario en `validation/glossary.md`. El glosario fija cómo se dicen en alemán los
conceptos que se repiten: enlace (*Link*), redirección (*Weiterleitung*), señal (*Hinweis*), nivel
(*Stufe*), «sin señales de alarma» (*keine Warnzeichen*), cuenta (*Konto*), historial (*Verlauf*) y
clave de API (*API-Schlüssel*). La revisión de FR-032 la hace una persona y se registra en
`validation/translation-review.md`, con las correcciones. **Hasta que esté hecha, `/de/` no se
publica**: el plan entrega el idioma en local y lo deja listo.

Mientras tanto, la rama `production` puede avanzar con otros cambios. Para que el alemán no salga
antes de tiempo, la persona elige al publicar. O bien no avanza `production` hasta tener la revisión,
o bien se publica sin la bandera suiza ni la detección de `de`. Lo primero es más simple.

**Rationale**: sin revisión, los avisos de Smart Check y Security Analysis podrían sonar más
tranquilizadores de lo que deben. Las palabras prohibidas lo atrapan en parte, pero no el tono.
