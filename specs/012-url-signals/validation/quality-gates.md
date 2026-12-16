# Puertas de calidad de las señales nuevas (012)

Resultado de las puertas de calidad de cada etapa, y las medidas de SC-006 (fase 1 de Smart Check
por debajo de 100 ms) y SC-007 (peso de JavaScript por página). Cada anotación lleva fecha, versión del
catálogo y dónde se midió.

## Etapa A

### SC-006 y SC-007 (T026)

**Fecha**: 2026-12-13, en local, catálogo 1.9.0, sobre la web compilada (`pnpm build`, servida con
`apps/web/scripts/serve-dist.mjs`).

**SC-006** (fase 1 de Smart Check por debajo de 100 ms). Mismo método que 011 SC-001
(`specs/011-smart-check/validation/quality-gates.md`): Chrome instalado con Playwright, emulación de
Moto G4, CPU ×4 por CDP, evento `paste` real, primer fotograma con `section.level` visible, una página
nueva por muestra, 20 muestras. Dos textos: el mensaje de prueba de la 011 y una URL con las tres
señales de la etapa A a la vez (`https://exam` + `U+200B` + `ple.net\@banco.es/visor#https://example.org/`).

| Página | Texto | Mediana | p95 | Máximo |
|---|---|---|---|---|
| `/es/` | Mensaje de prueba | 70 ms | 78 ms | 80 ms |
| `/es/` | Etapa A | 67 ms | 76 ms | 77 ms |
| `/es/check` | Mensaje de prueba | 70 ms | 83 ms | 86 ms |
| `/es/check` | Etapa A | 67 ms | 77 ms | 81 ms |

**Resultado: se cumple**, en la misma franja que la última medida de la 011 (p95 77–85 ms el
2026-12-11). La URL de la etapa A da el nivel amarillo con sus tres motivos.

**SC-007** (`pnpm size`): en verde. Ninguna página pasa de 120 KB comprimidos de los 150 KB: la más
pesada es `/clean` (119,73 KB); `/` 118,62 KB, `/check` 118,35 KB, `/explain` 117,87 KB y `/parse`
113,97 KB, iguales en `/es/`, `/en/` y `/de/`. La etapa A no añade datos al JavaScript: sus caracteres
viven en código y sus filas de `levels.json` son tres.

### Puertas y quickstart A1–A5 (T027)

**Fecha**: 2026-12-13, en local (Node 26.5.0), catálogo 1.9.0, contrato 1.15.0.

| Puerta | Resultado |
|---|---|
| `pnpm lint` | verde |
| `pnpm typecheck` | verde |
| `pnpm boundaries` | verde (261 módulos) |
| `pnpm test` | verde: 2817 pasan, 102 saltadas (las que piden PostgreSQL, Valkey o Mailpit sin sus variables) |
| `pnpm test:e2e` (`PW_CHANNEL=chrome`) | verde: 442 de 442 |
| `pnpm build` | verde |
| `pnpm size` | verde (T026) |
| `pnpm lhci` | verde: 48 pasadas, todas las aserciones |

`pnpm test` se ejecutó sin `DATABASE_URL`, `REDIS_URL` ni `SMTP_URL`: las suites que los necesitan se
saltaron en local, y en CI corren.

**Quickstart**, con el núcleo y el catálogo compilado (la implementación de la página y de la API):

- **A1**: `U+200B` y `U+00AD` dan `invisible-char` (`caution`), con el carácter, su nombre y el host
  `example.net`, y ninguna otra señal; un tabulador en la ruta da solo `parse.warning.control-chars`.
- **A2**: `url.invalid-char` con `U+202E` (RIGHT-TO-LEFT OVERRIDE) y `part: host`, también en `parseUrl`.
- **A3**: `backslash` con `host: example.net`, el aviso `parse.warning.backslash` y la ruta
  `/@banco.es/acceso`.
- **A4**: `nested-url-fragment` (`info`) con `https://example.net/phish`; con la URL en un parámetro
  sale solo `nested-url`.
- **A5**: T026.

En la web compilada (Chrome): Smart Check en `/es/check` da amarillo con los tres motivos nuevos;
Explain URL en `/de/explain` muestra los tres avisos en alemán; URL Parser (`/es/parse`) y Explain URL
(`/en/explain`) muestran `url.invalid-char` con `U+202E` y su nombre.

**Resultado: la etapa A está lista**, en local y sin publicar.

## Etapa B

### SC-007 con las dos listas nuevas (T048)

**Fecha**: 2026-12-13, en local, catálogo 1.10.0.

**SC-007** (`pnpm size`): en verde. Cada página crece menos de 1 KB comprimido respecto a la etapa A
(`/es/` de 118,62 a 119,52 KB; `/check` de 118,35 a 119,24; `/explain` de 117,87 a 118,77). La más
pesada es `/clean`, con 120,62 KB de 150, igual en `/es/`, `/en/` y `/de/`.

**SC-006**, mismo método que en la etapa A, 20 muestras, con un tercer texto: un separador absorbido
(`https://banco.es` + `U+2215` + `acceso/login`).

| Página | Texto | Mediana | p95 | Máximo |
|---|---|---|---|---|
| `/es/` | Mensaje de prueba | 71 ms | 86 ms | 87 ms |
| `/es/` | Etapa A | 67 ms | 81 ms | 83 ms |
| `/es/` | Etapa B | 70 ms | 85 ms | 94 ms |
| `/es/check` | Mensaje de prueba | 73 ms | 86 ms | 86 ms |
| `/es/check` | Etapa A | 69 ms | 79 ms | 85 ms |
| `/es/check` | Etapa B | 68 ms | 82 ms | 84 ms |

**Resultado: se cumple.**

### Puertas y quickstart B1–B6 (T049)

**Fecha**: 2026-12-13, en local (Node 26.5.0), catálogo 1.10.0, contrato 1.16.0.

| Puerta | Resultado |
|---|---|
| `pnpm lint` | verde |
| `pnpm typecheck` | verde |
| `pnpm boundaries` | verde (263 módulos) |
| `pnpm test` | verde: 2870 pasan, 102 saltadas (las que piden PostgreSQL, Valkey o Mailpit) |
| `pnpm test:e2e` (`PW_CHANNEL=chrome`) | verde: 442 de 442 |
| `pnpm build` | verde |
| `pnpm size` | verde (T048) |
| `pnpm lhci` | verde. La primera pasada, justo después de e2e, falló el FCP de `/es/account/sign-in/` (1047 ms frente a 1000); esa página no carga nada de la 012 y su JS no cambió (35,77 KB). Repetida sola, pasó entera |

**Quickstart**, con el núcleo y el catálogo compilado:

- **B1**: `unicode-separator-mapped` (`info`) con `U+3002`, `.` y `google.com`.
- **B2**: `unicode-separator-absorbed` (`caution`) con `U+2215`, `/` y `banco.xn--esacceso-zf7d`.
- **B3**: `parser-contract.test.ts` y `packages/rules/tests/explain.test.ts` en verde: cada separador
  hace con `new URL` lo que declara.
- **B4**: `app-scheme` (`caution`) con `ms-msdt` y `Microsoft Support Diagnostic Tool`; `mailto:` no da
  nada.
- **B5**: `shared-platform` (`info`) con `Google Forms` y `google.com`; `accounts.google.com/signin` y
  `www.google.com/search` no la dan.
- **B6**: catálogo 1.10.0, `catalog.lock.json` al día y cada señal con su fila en `levels.json`.

En la web compilada (Chrome): Explain URL muestra las cuatro señales en `/es/`, `/en/` y `/de/`;
Smart Check da amarillo con un separador absorbido y con un esquema de aplicación pegado solo, y
«falta comprobar» con la señal informativa en Google Forms.

**Límite heredado de la 011**: dentro de un mensaje, Smart Check solo extrae enlaces que empiezan
por `http(s)://` o `www.` (011 research R3). Un esquema de aplicación pegado solo da amarillo, pero
dentro de un texto («Tu factura: search-ms:…») sale «No encontramos ningún enlace», igual que
`javascript:` desde la 011. Lo mismo pasa con la URL de Follina tal como se publicó, con espacios
(`ms-msdt:/id PCWDiagnostic /skip force`), que se lee como un mensaje. Cambiarlo sería enmendar la
011 (FR-001) y queda para decisión de la persona.

**Resultado: la etapa B está lista**, en local y sin publicar.

## Etapa C

### Puertas y quickstart C1–C4 (T064)

**Fecha**: 2026-12-14, en local (Node 26.5.0), catálogo 1.10.0, contrato 1.17.0.

| Puerta | Resultado |
|---|---|
| `pnpm lint` | verde |
| `pnpm typecheck` | verde |
| `pnpm boundaries` | verde (265 módulos) |
| `pnpm test` | verde: 2916 pasan, 102 saltadas (las que piden PostgreSQL, Valkey o Mailpit) |
| `pnpm test:e2e` (`PW_CHANNEL=chrome`) | verde: 442 de 442 |
| `pnpm build` | verde |
| `pnpm size` | verde: `/es/` 121,30 KB, `/check` 121,02, `/explain` 120,55, `/clean` 122,40, de 150 (unos 1,8 KB más que en la etapa B) |
| `pnpm lhci` | rojo en local el 2026-12-14, solo en una aserción: el FCP que Lighthouse agrupa bajo `/es/account/sign-in/`, 1047, 1020 y 1025 ms frente a 1000, en tres pasadas completas. Verde en la pasada completa del 2026-12-15. La causa está abajo y no es la 012 |

**El FCP de `/es/account/sign-in/`**: todas las páginas incrustan el catálogo de textos entero (014
research R1), así que los ocho textos de la etapa C añaden unos 2 KB al HTML de cada página, también
a la de inicio de sesión. Para saber si eso es la causa, se midió esa página sola, con el `dist`
compilado (A) y con una copia sin las ocho claves en su `uk-texts` (B), tres ejecuciones cada una y
dos veces:

| Variante | FCP (ms) |
|---|---|
| A, con los textos | 848, 856, 846 · 798, 801, 795 |
| B, sin los textos | 801, 858, 799 · 807, 795, 804 |

Sola, la página pasa con unos 200 ms de margen, y los textos no mueven la cifra.

**La causa, encontrada el 2026-12-15**: el FCP que fallaba no era el de la página de entrada. Sin
sesión, `/es/account/` y `/es/account/history/` llevan a ella desde su isla, con
`window.location.assign`, después de cargar (006 ya lo anotó: «acaba en la página de entrada»), y
Lighthouse agrupa las ejecuciones por la URL final. Así, las tres URLs de la cuenta aparecen como
`/es/account/sign-in/`. Una pasada completa con los informes guardados lo muestra:

| URL pedida | FCP (ms) | Bytes |
|---|---|---|
| `/es/account/sign-in/` | 791, 791, 793 | 67 607 |
| `/es/account/` | 1001, 980, 980 | 101 342 |
| `/es/account/history/` | 980, 980, 981 | 174 240 |

Esa pasada (2026-12-15) pasó entera: la mediana de cada URL quedó en 980. Las dos que redirigen miden
la página, su JavaScript, el salto y el pintado de la de entrada, y rondan los 1000 ms con o sin la
012. Medidas solas, con el `dist` actual (A) y con una copia sin **ninguna** de las 23 claves de texto
de la 012 en las tres páginas de la cuenta (B, 4,7 KB menos cada una), dos veces cada variante:

| Variante | FCP de `/es/account/` y `/es/account/history/` (ms) |
|---|---|
| A, con la 012 | 1013, 983, 1000, 981, 981, 982 · 1006, 981, 1000, 980, 982, 981 |
| B, sin la 012 | 1007, 999, 980, 981, 985, 999 · 1055, 1000, 1001, 1000, 1001, 1028 |

**La 012 no cambia la cifra.** El margen de esas dos páginas es de unos 20 ms desde la 006 y la 007,
y la aserción pasa o falla según la máquina. Arreglarlo es cosa de la 006 y la 007, no de la 012.

**Probado y descartado el 2026-12-15: redirigir desde `<head>`.** A petición de la persona, las dos
páginas comprobaron la sesión en un script en línea de `<head>`, con su hash en la CSP
(`Astro.csp.insertScriptHash`, que Astro no añade solo a un `is:inline`), y redirigían con
`location.replace` antes de pintar y de cargar la isla. Las e2e pasaban (94 de 94 en la cuenta, el
historial y la privacidad, más dos nuevas con el JS de las islas bloqueado). Lighthouse, en cambio,
dio peor cifra:

| Pasada | `/es/account/` (ms) | `/es/account/history/` (ms) |
|---|---|---|
| 1 | 1111, 1102, 1103 | 926, 1094, 906 |
| 2 | 955, 1099, 1099 | 927, 1095, 1094 |

Lighthouse cuenta el salto completo en su simulación (auditoría `redirects`, unos 910 ms) y, sin
nada pintado antes, el primer pintado es ya el de la página de entrada al final del salto. Se
deshizo entero: el código vuelve a ser el de la 006 y la 007. **Decisión de la persona, 2026-12-15: se acepta la variación.** El comportamiento de la 006 y la 007
no cambia; si `pnpm lhci` falla solo en este FCP, se repite la pasada antes de buscar otra causa.
Las otras salidas (no redirigir y mostrar el enlace a la entrada, o medir esas páginas con sesión)
quedan descartadas por ahora.

**Quickstart**, con el núcleo y el catálogo compilado:

- **C1**: `encoded-destination` con `https://example.net/phish` y `base64`, y con `//example.net/` y
  `relative`; `?id=aGVsbG8gd29ybGQ=` no da nada.
- **C2**: `payload-traversal`, `payload-crlf`, `payload-repeated-param` y `payload-internal-target`
  (`169.254.169.254`), todas `info`; `127.0.0.1.nip.io` solo da `nested-url`, la de la 001.
- **C3**: `secret-jwt` (`t=eyJh…`), `secret-email` (`correo=algu…`) y `secret-token` (`s=f4c1…`); el
  ISBN no da nada.
- **C4**: `explain-legit.test.ts` en verde; las tasas están en `false-positives.md`.

En la web compilada (Chrome): Explain URL muestra las señales en `/es/` y `/de/`. El valor completo
del JWT aparece una sola vez en la página, en la lista de partes, que muestra cada parámetro desde la
001; ninguna señal lo repite.

**Resultado**: la etapa C está implementada en local y sin publicar. T062 se decidió el mismo día
(umbral de 3,5, `false-positives.md`). El FCP que fallaba es el de las páginas de la cuenta que
redirigen sin sesión, no depende de la 012 y pasó en la pasada completa del 2026-12-15.

## Polish (T065, T066)

**Fecha**: 2026-12-14.

- **T065, SC-008**: `git diff --stat HEAD` sobre `packages/core/tests/unit/inspect.test.ts` y
  `apps/api/tests/integration/inspect.test.ts` no muestra nada. Toda la implementación de la 012
  está sin commitear sobre `HEAD`, así que el diff cubre la feature entera: Redirect Inspector no
  cambió de conducta.
- **T066**: `apps/api/src` no cambió en toda la feature, ni `ROW_COLUMNS` ni
  `REPORT_FORMAT_VERSION` (1.1.0, la que va en `URLkit-Report-Format`). Lotes e historial validan el
  resultado con `TOOL_RESULTS.explain`, que es el `ExplanationSchema` del contrato con las señales
  nuevas en su `enum`. Una prueba nueva de `apps/api/tests/unit/history/service.test.ts` guarda un
  resultado de Explain URL con señales de las tres etapas (`nested-url-fragment`, `shared-platform`,
  `payload-repeated-param` y `secret-token`). El informe de Explain URL solo lista los avisos
  `caution`, con los textos de la API, que ya tienen las claves nuevas; las señales de la etapa C son
  `info`, así que ningún token aparente llega a un informe.

## Quickstart completo (T067)

**Fecha**: 2026-12-14, contrato 1.17.0, catálogo 1.10.0. Cada escenario pasó por la API en proceso
(`POST /v1/explain?lang=es`, con `testApp()`), que usa la misma implementación que la página; todas
las señales llevan su texto.

| Escenario | Resultado |
|---|---|
| A1 | `U+200B` y `U+00AD`: `invisible-char` (`caution`), host `example.net`. Tabulador en la ruta: solo `parse.warning.control-chars` |
| A2 | `400 url.invalid-char` con `U+202E` |
| A3 | `backslash` (`caution`) y `parse.warning.backslash`, host `example.net` |
| A4 | `nested-url-fragment` (`info`); en un parámetro, `nested-url` sola |
| A5 | `pnpm size` y e2e en verde (T064) |
| B1 | `unicode-separator-mapped` (`info`), host `google.com` |
| B2 | `unicode-separator-absorbed` (`caution`) |
| B3, B6 | `pnpm vitest run packages/rules` en verde, catálogo 1.10.0 |
| B4 | `ms-msdt:` da `app-scheme` (`caution`); `mailto:` no da nada |
| B5 | Google Forms da `shared-platform` (`info`); `accounts.google.com` y el buscador, nada |
| C1 | base64 y `//example.net/` dan `encoded-destination`; `aGVsbG8gd29ybGQ=` no da nada |
| C2 | las cuatro `payload-*`, `info`; `127.0.0.1.nip.io` solo `nested-url` |
| C3 | `secret-jwt`, `secret-email` y `secret-token`; el ISBN no da nada |
| C4 | `explain-legit.test.ts` en verde |

**Corrección del quickstart**: A1 decía «con un tabulador» sin decir dónde. Dentro del host, el
tabulador parte la entrada en dos URLs (`input.multiple-urls`), como ya anotó T005. El quickstart
dice ahora que va en la ruta.

**Puertas el mismo día, tras T066**: lint, typecheck y boundaries en verde; `pnpm test`, 2917 pasan y
102 se saltan. e2e, build y size, en verde en T064, sin cambios de código desde entonces. `pnpm lhci`, en verde
el 2026-12-15; su FCP de las páginas de la cuenta está explicado en T064.

## Publicación (2026-12-15)

La persona hizo los commits `2037520` (la 014 y los compendios) y `00cd2f4` (la 012) y llevó `main` y
`production` a `00cd2f4`. Comprobado contra el despliegue el mismo día:

- La API responde a Explain URL con `catalogVersion` 1.10.0 y la señal `nested-url-fragment`, y
  `/v1/openapi.json` declara la 1.17.0, con `invisible-char`, `secret-token` y `url.invalid-char`.
  Una primera lectura, durante el despliegue, aún daba la 1.14.0.
- La web sirve en `/es/explain/` los textos de la etapa C (`explain.signal.secret-token`).

El resultado de CI de `00cd2f4` no se pudo consultar desde aquí (`gh` sin sesión).
