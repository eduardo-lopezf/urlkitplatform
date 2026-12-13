# Puertas de calidad de la 014

## Línea base (T001, 2026-12-13)

Antes de cambiar nada: `main` en `8b174f2`, más la raíz de la 001/T035 ya cambiada en local para dar el
inglés por defecto. Web compilada con `pnpm build` y servida con `apps/web/scripts/serve-dist.mjs`.

### JavaScript por página (`pnpm size`)

`/es/` y `/en/` dan lo mismo en todas las páginas.

| Página | KB comprimidos |
|---|---|
| `/` (portada de cada idioma) | 149,10 |
| `clean` | 148,91 |
| `check` | 147,51 |
| `diff` | 147,09 |
| `explain` | 147,06 |
| `parse` | 143,19 |
| `dns` | 142,97 |
| `headers` | 141,44 |
| `metadata` | 141,30 |
| `tls` | 140,80 |
| `reputation` | 140,64 |
| `security` | 140,57 |
| `inspect` | 140,33 |
| `account/history` | 137,56 |
| `account` | 69,59 |
| `account/sign-in` | 65,65 |

Fragmento `dist/_astro/i18n.*.js` (los catálogos `es` y `en`): **30.660 bytes** comprimidos con
`gzip -9`.

### 011 SC-001: tiempo hasta ver el nivel de Smart Check

Método de `specs/011-smart-check/validation/quality-gates.md`:

- Chrome con Playwright, emulación de Moto G4 y la CPU frenada ×4 por CDP;
- un evento `paste` real con el mensaje de prueba de la 011;
- se cronometra hasta el primer fotograma con `section.level` visible;
- 20 páginas nuevas por ruta.

El script está fuera del repositorio (scratchpad de la sesión). Lo que hace es exactamente lo
anterior.

| Página | Mediana | p95 | Máximo |
|---|---|---|---|
| `/es/` | 71 ms | 85 ms | 98 ms |
| `/es/check` | 73 ms | 92 ms | 94 ms |

La 011 midió 72 ms de p95 el 2026-12-10 en esta misma máquina. Las cifras de hoy son algo más altas
con el mismo código, así que la comparación de T007 se hace contra **esta** línea base, medida el
mismo día.

## Puerta de R1: catálogo por página (T007, 2026-12-13)

Tras T004–T006: `lib/i18n.ts` lee en el navegador el bloque `uk-texts` y solo el render en el
servidor usa los catálogos del paquete.

1. **Ningún `.js` lleva los catálogos**: `grep -l "Es un nombre de uso espec" apps/web/dist/_astro/*.js`
   no devuelve nada. Ha bastado con `import.meta.env.SSR`, sin el alias de respaldo.
2. **`pnpm size`**: todas las páginas bajan **29,93 KB** respecto a la línea base.

   | Página | Antes | Después |
   |---|---|---|
   | `/` | 149,10 | 119,17 |
   | `clean` | 148,91 | 118,97 |
   | `check` | 147,51 | 117,58 |
   | `diff` | 147,09 | 117,15 |
   | `explain` | 147,06 | 117,12 |
   | `parse` | 143,19 | 113,26 |
   | `dns` | 142,97 | 113,03 |
   | `headers` | 141,44 | 111,50 |
   | `metadata` | 141,30 | 111,36 |
   | `tls` | 140,80 | 110,87 |
   | `reputation` | 140,64 | 110,70 |
   | `security` | 140,57 | 110,63 |
   | `inspect` | 140,33 | 110,39 |
   | `account/history` | 137,56 | 107,63 |
   | `account` | 69,59 | 39,66 |
   | `account/sign-in` | 65,65 | 35,72 |

3. **CSP y textos del cliente**: en Chrome, `/es/clean`, `/es/check`, `/en/`, `/es/account/sign-in` y
   `/es/account/history` no dan errores ni avisos en la consola. En `/es/check` y `/en/check`, tras
   escribir un enlace, la isla pinta la caja del nivel en su idioma («No lo abras» y «Don’t open it»):
   el texto sale del bloque y no del render en el servidor.
4. **011 SC-001**, mismo método que la línea base:

   | Página | Mediana | p95 | Máximo |
   |---|---|---|---|
   | `/es/` | 70 ms | 79 ms | 82 ms |
   | `/es/check` | 71 ms | 81 ms | 84 ms |

   Mejora frente a la línea base (85 y 92 ms de p95): hay unos 30 KB menos de JavaScript que analizar.

**Resultado: la puerta pasa.**

## Puertas completas de la fase 2 (T011, 2026-12-13)

| Puerta | Resultado |
|---|---|
| `pnpm lint` | Verde, tras pasar Prettier a `ReputationResult.vue` (una línea demasiado larga con `LOCALE[…]`) |
| `pnpm typecheck` | Verde en los ocho paquetes |
| `pnpm boundaries` | Sin infracciones (259 módulos) |
| `pnpm test` | 2.708 pasan; se saltan las 15 suites que necesitan Valkey, PostgreSQL o SMTP, como antes |
| `PW_CHANNEL=chrome pnpm test:e2e` | 364 pasan en escritorio y a 320 px, sin cambiar ninguna prueba que ya existía |

Hallazgo en T009: el cambio de correo (`AccountIsland.vue:239`) también envía `lang` a la API y no
estaba en research R2. Se convierte con `toApiLang` como las otras tres, y R2, T009 y el contrato de
la interfaz ya lo recogen.

## Selector de banderas (T020, 2026-12-13)

Con español e inglés; la bandera suiza aparece sola cuando `de` entra en `LANGS` (US1).

- `PW_CHANNEL=chrome pnpm test:e2e`: **372 pasan**. Son las 364 de antes más las 8 nuevas de
  `language.spec.ts` (orden fijo, nombre accesible igual al `title`, `aria-current` y conservación del
  fragmento al cambiar de idioma, en escritorio y a 320 px). Las pruebas que ya existían pasan sin
  cambios: `explain.spec.ts` sigue encontrando el enlace «English», ahora por el `alt` de la bandera.
- axe AA sin infracciones en las páginas de `pages.spec.ts`, con el selector.
- `pnpm lint`, `pnpm typecheck` y las pruebas de `packages/i18n` y `apps/web` en verde.
- **Capturas** de `/es/clean` en Chrome, a 1000 y a 320 px, en tema claro y oscuro:
  - en escritorio, las banderas van a la derecha de «Cuenta»;
  - a 320 px, «Cuenta» y las banderas bajan a una segunda fila bajo la marca, sin desplazamiento
    horizontal (`scrollWidth ≤ innerWidth` en las cuatro);
  - la bandera actual lleva el subrayado de 3 px en el color del texto, visible en los dos temas.

## El alemán (US1, T021–T034, 2026-12-13)

- `packages/i18n/src/de.json`: **776 claves**, las mismas de `es.json` y en su orden, con los mismos
  `{param}` y sin «ß» (comprobado al unir los lotes de traducción). Pasan T021 (paridad de los tres
  catálogos) y T022 (vocabulario de `check.*` y `ui.check.*` en alemán).
- `pnpm vitest run packages/i18n`: 23 pasan. `pnpm test`: **2.716 pasan**, con las 15 suites de
  Valkey, PostgreSQL y SMTP saltadas como antes.
- `pnpm lint`, `pnpm typecheck` y `pnpm boundaries` (260 módulos) en verde.
- `pnpm size`: las 48 páginas por debajo de 150 KB; la mayor, **119,22 KB**. Las `/de/` pesan lo
  mismo que las otras, porque cada página lleva solo su catálogo (R1).
- `PW_CHANNEL=chrome pnpm test:e2e`: **436 pasan** en escritorio y a 320 px, tras el ajuste de T025
  de abajo; axe AA sin infracciones en las páginas `/de/` de `pages.spec.ts`.

Hallazgos:

- **T025 y la página de la API.** `/de/api` mostraba siete textos en español, que también salen en
  `/en/api`. Son los `summary` de las operaciones de `openapi.json`, que la referencia de la página
  cita tal cual. El contrato no cambia (FR-020), así que no se traducen. La prueba lee la página sin
  las fichas `.op` de esa referencia.
- **T032**: los ternarios de `api.astro` eran 36, no 21, más la función `perWindow`. El texto alemán
  dice que la API y los informes solo responden en español o inglés (FR-020).
- **`apps/web/astro.config.mjs`**: `i18n.locales` no tenía `de`, y ninguna tarea lo recogía. La
  compilación estática no lo nota, pero el servidor de desarrollo respondía 404 en todas las páginas
  `/de/` aunque las pintaba. Con `de` añadido responden 200; la compilación, `size` y los e2e de
  idioma, navegación y páginas (128) siguen en verde.

Comprobado a mano en `pnpm dev` (parte de T035): Smart Check en `/de/check` con un enlace con «@»
engañoso da «Nicht öffnen», «Tatsächliche Website» y «Sieht aus wie»; las tres banderas tienen
`title` y `alt` «Schwiizerdütsch», «English» y «Español», y la suiza lleva `aria-current="page"`;
`<html lang="de-CH">`; `Intl` con `de-CH` da `1'234.5` y `13.12.2026`.

## La 404 y los `alternate` (US3, T036–T038, 2026-12-13)

- T036 en rojo: la prueba de la 404 falló en escritorio y a 320 px (faltaba «Zur Startseite»). La de
  los `link[rel=alternate]` pasó ya en la primera ejecución: T018 los había dejado bien, que es lo que
  T038 pide confirmar (dos por página, `de-CH` → `/de/clean`, `en` → `/en/clean`, `es` → `/es/clean`).
- T037: la 404 añade la frase y el enlace en alemán, con `lang="de-CH"`, y dice «doce» / «twelve» /
  «zwölf». En alemán, «Tools», como el catálogo (`ui.*`), no «Werkzeuge».
- `pnpm lint` y `pnpm typecheck` en verde; `PW_CHANNEL=chrome pnpm test:e2e`: **442 pasan**.

## Puertas finales (T039, 2026-12-13)

Todas en verde, sobre el árbol de trabajo con las fases 1–5:

- `pnpm lint`, `pnpm typecheck` y `pnpm boundaries` (260 módulos, sin infracciones).
- `pnpm test`: 2.716 pasan y 102 se saltan (15 suites que piden Valkey, PostgreSQL o SMTP).
- `PW_CHANNEL=chrome pnpm test:e2e`: 442 pasan (tras T037; nada del código cambió después).
- `pnpm build`, `pnpm size` y `pnpm lhci` (las 16 páginas de `/es/`, 3 pasadas): salen bien.

**`pnpm size`**, JS inicial comprimido por página, en KB (límite 150). Es igual en los tres idiomas,
porque el catálogo va en el HTML de cada página y no en el JS (research R1):

| Página | es | en | de |
|---|---|---|---|
| inicio | 119,22 | 119,22 | 119,22 |
| `account` | 39,71 | 39,71 | 39,71 |
| `account/history` | 107,67 | 107,67 | 107,67 |
| `account/sign-in` | 35,77 | 35,77 | 35,77 |
| `check` | 117,63 | 117,63 | 117,63 |
| `clean` | 119,02 | 119,02 | 119,02 |
| `diff` | 117,19 | 117,19 | 117,19 |
| `dns` | 113,08 | 113,08 | 113,08 |
| `explain` | 117,16 | 117,16 | 117,16 |
| `headers` | 111,55 | 111,55 | 111,55 |
| `inspect` | 110,44 | 110,44 | 110,44 |
| `metadata` | 111,41 | 111,41 | 111,41 |
| `parse` | 113,3 | 113,3 | 113,3 |
| `reputation` | 110,75 | 110,75 | 110,75 |
| `security` | 110,69 | 110,69 | 110,69 |
| `tls` | 110,91 | 110,91 | 110,91 |

**Lighthouse de `/de/` y `/de/check`**, con la configuración de `apps/web/lighthouserc.json` (móvil,
360 × 640, 3 pasadas, mediana):

| Página | Rendimiento | Accesibilidad | Buenas prácticas | FCP | LCP | Peso total |
|---|---|---|---|---|---|---|
| `/de/` | 100 | 100 | 100 | 818 ms | 818 ms | 151 KB |
| `/de/check` | 100 | 100 | 100 | 816 ms | 816 ms | 148 KB |

Cumplen las aserciones de CI: accesibilidad ≥ 0,95, FCP ≤ 1.000 ms y peso ≤ 300 KB.

**011 SC-001 en alemán**: mismo método que `specs/011-smart-check/validation/quality-gates.md` (Chrome
instalado, Moto G4, CPU ×4 por CDP, evento `paste` real, primer fotograma con `section.level`, 20
muestras por página nueva), sobre la web compilada. Texto: el mensaje de prueba de la 011 en alemán,
con el mismo enlace (`https://paypal.com@pagos.example/v?utm_source=sms`).

| Página | Mediana | p95 | Máximo |
|---|---|---|---|
| `/de/` | 66 ms | 83 ms | 85 ms |
| `/de/check` | 69 ms | 82 ms | 84 ms |
| Referencia: `/es/check`, mismo método | 68 ms | 79 ms | 80 ms |

**Se cumple** (< 100 ms): el alemán no cambia el tiempo hasta ver el nivel.

## Comprobación a mano (T035, 2026-12-13)

En local con `pnpm dev` (web), la API con PostgreSQL y Mailpit (`docker compose up -d`; configuración
`api-accounts` de `.claude/launch.json`) y una cuenta de prueba `t035@example.test`.

- **Correo de acceso desde `/de/account/sign-in`**: la página confirma el envío en alemán. El correo
  de Mailpit está en inglés («Your URL Pocket Knife code: …») y su enlace lleva a
  `http://localhost:4321/en/account/sign-in#t=…`. Es lo esperado (FR-021, FR-022). El código entra
  desde `/de/account/sign-in` y lleva a `/de/account`.
- **`/de/account`**: textos en alemán; la clave nueva dice «Aktiv, erstellt am 13.12.2026». Los importes
  no se pudieron ver en la cuenta porque los pagos están apagados en local (sin variables de Stripe);
  usan el mismo `Intl.NumberFormat(LOCALE[lang])` que el precio de `/de/api`, ya comprobado en la fase 4.
- **Banderas** (árbol de accesibilidad y teclado en Chrome): navegación «Sprache»; cada enlace con
  `alt` y `title` «Schwiizerdütsch», «English» y «Español», su `lang` y `hreflang`; la actual con
  `aria-current="page"`; objetivos de 26 × 32, 44 × 32 y 40 × 32 px. Con Tab, el foco se ve como un
  anillo de 3 px.
- **VoiceOver** (la persona, 2026-12-13, Safari): lee bien las tres banderas, con el nombre de cada
  idioma y la suiza como página actual.

**Hallazgos ajenos a la 014** (iguales en `/es/` y `/en/`, no se tocaron):

- los recuentos de la cuenta no llevan separador de miles («0 von 1000», «1200 pro Stunde»; en inglés,
  «0 of 1000»), porque se interpolan sin `Intl.NumberFormat`;
- la columna «Tag» de la tabla de consumo muestra el día en ISO (`2026-12-13`), sin el formato del
  idioma;
- «1 Verwendungen» / «1 uses» / «1 usos»: `ui.account.usage.total` no distingue singular y plural.
