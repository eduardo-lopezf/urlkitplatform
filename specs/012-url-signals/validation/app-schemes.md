# Esquemas de aplicación (012, T030, FR-023)

Una ficha por cada esquema candidato a `packages/rules/data/explain/app-schemes.json`. Añadir una
entrada exige la misma diligencia que una fuente de reputación: **qué es, quién documenta el abuso y
por qué importa**. Solo entra en la lista el esquema con su ficha completa.

**Nunca entran** `mailto`, `tel`, `sms`, `geo` ni ningún otro esquema de uso corriente que no pase
argumentos a un programa (FR-022).

Candidatas de research R4: `ms-msdt`, `search-ms`, `ms-officecmd` e `intent`.

## Fichas

`opens` es el **nombre del programa**, un nombre propio, para que valga igual en los textos en
español, inglés y alemán: el núcleo no lleva texto para personas (regla 1 del proyecto).

### `ms-msdt`

- **Esquema**: `ms-msdt`.
- **Qué abre**: `Microsoft Support Diagnostic Tool`.
- **Caso de abuso documentado**: «Follina», CVE-2022-30190. Un documento de Word con una plantilla
  remota llamaba a `ms-msdt:/id PCWDiagnostic …` y ejecutaba código sin macros. Lo explotaron campañas
  reales antes del parche del 14 de junio de 2022, y Microsoft recomendó desactivar el protocolo. MSRC,
  «Guidance for CVE-2022-30190 Microsoft Support Diagnostic Tool Vulnerability»
  (<https://msrc.microsoft.com/blog/2022/05/guidance-for-cve-2022-30190-microsoft-support-diagnostic-tool-vulnerability>);
  NVD (<https://nvd.nist.gov/vuln/detail/cve-2022-30190>); CISA
  (<https://cisa.gov/news-events/alerts/2022/05/31/microsoft-releases-workaround-guidance-msdt-follina-vulnerability>).
- **Por qué importa**: es el caso canónico de un enlace que ejecuta un programa del sistema con los
  argumentos que pone quien escribe el enlace. Ninguna persona necesita abrirlo desde un mensaje.
- **Decisión**: **entra**, 2026-12-13.

### `search-ms`

- **Esquema**: `search-ms`.
- **Qué abre**: `Windows Search`.
- **Caso de abuso documentado**: abre una ventana del Explorador de Windows con el resultado de una
  búsqueda en una carpeta remota (WebDAV o SMB) que controla el atacante, con ejecutables disfrazados
  de documentos. Se usó junto a Follina en 2022 y en campañas de *phishing* con enlaces y adjuntos
  HTML en 2023 (Remcos RAT, entre otros), según Trellix. Sophos, «Yet another zero-day, sort of, in
  Windows search URL handling»
  (<https://www.sophos.com/en-us/blog/yet-another-zero-day-sort-of-in-windows-search-url-handling>);
  SC Media, «Attackers exploit Windows-based search-ms protocol»
  (<https://scmagazine.com/news/attackers-exploit-windows-based-search-ms-protocol>); SOCRadar
  (<https://socradar.io/new-advanced-attack-technique-exploiting-search-ms-uri-protocol-handler/>).
- **Por qué importa**: lo que la persona ve es una ventana del propio Windows, no una página web, y la
  confianza se transfiere a los ficheros que muestra.
- **Decisión**: **entra**, 2026-12-13. Sophos señala que la persona todavía tiene que elegir y abrir
  un fichero: por eso el aviso dice qué abre y no que ejecute nada por sí solo.

### `ms-officecmd`

- **Esquema**: `ms-officecmd`.
- **Qué abre**: `Microsoft Office`.
- **Caso de abuso documentado**: inyección de argumentos en el manejador por defecto de Windows 10 y
  11. Un enlace `ms-officecmd:` abría Microsoft Teams con un argumento `--gpu-launcher` que Electron
  ejecuta: ejecución de código con un clic. Positive Security, «Windows 10 RCE: The exploit is in the
  link», diciembre de 2021 (<https://positive.security/blog/ms-officecmd-rce>), que informa de que el
  parche de Microsoft no corrigió la inyección de argumentos; PortSwigger
  (<https://portswigger.net/daily-swig/drive-by-rce-in-windows-10-can-be-executed-with-a-single-click>).
- **Por qué importa**: los argumentos de la URL llegan a un programa instalado sin que la persona los
  vea, y el manejador sigue registrado en Windows.
- **Decisión**: **entra**, 2026-12-13.

### `intent`

- **Esquema**: `intent`.
- **Qué abre**: `Android`, porque el navegador convierte la URL en un *intent* que el sistema entrega a
  la aplicación que nombre.
- **Caso de abuso documentado**: Takeshi Terada (MBSD), «Attacking Android browsers via intent scheme
  URLs», 2014 (<https://www.mbsd.jp/Whitepaper/IntentScheme.pdf>): páginas que abren actividades
  privadas de una aplicación y roban sus ficheros. Mozilla CVE-2015-7191 (XSS universal con
  `browser_fallback_url`, <https://bugzilla.mozilla.org/show_bug.cgi?id=1168998>). Google Project Zero,
  CVE-2021-38000, explotada en ataques reales: un fallo lógico de Chrome con `intent://` y una
  redirección 302
  (<https://googleprojectzero.github.io/0days-in-the-wild/0day-RCAs/2021/CVE-2021-38000.html>).
  Google documenta cómo mitigarlo en las aplicaciones
  (<https://support.google.com/faqs/answer/9101196>).
- **Por qué importa**: lo que sigue a `intent:` son los datos que recibe una aplicación del móvil, y
  `browser_fallback_url` puede llevar a otra página si la aplicación no está.
- **Decisión**: **entra**, 2026-12-13.

## Fuera de la lista

- `mailto`, `tel`, `sms` y `geo`: FR-022.
- Los esquemas de aplicaciones de terceros que no tienen un caso de abuso documentado. Research R4
  los admitía si el catálogo los reconoce, pero ninguno tiene ficha. Entrarán uno a uno, con su ficha.

**Fecha de la revisión**: 2026-12-13.
