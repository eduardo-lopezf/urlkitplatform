# Procedencia de los conjuntos de la 018

Los dos conjuntos de SC-001 y SC-002 (research R9). Cada URL es **real** (vista en una fuente pública)
o **documentada** (con la forma que describe la documentación de la herramienta, con dominios de
ejemplo o reales y valores inventados). No se anota ningún dato personal; los tokens son inventados.

## SC-001: seguimiento en el fragmento (`apps/api/tests/fixtures/clean/fragment-tracking.json`)

Las 32 URLs son **documentadas**, ninguna real: dominios de ejemplo (`example.com` y `*.example`) y
valores inventados. Cada caso dice su `source` en el fichero.

| Forma | Tipo | Fuente pública | Fecha |
|---|---|---|---|
| `#pk_campaign=…`, `#mtm_campaign=…` y `utm_*` tras `#` (`matomo-hash`) | documentada | Matomo, FAQ de seguimiento de campañas: admite los parámetros tras `#`, separados por `&` (<https://matomo.org/faq/reports/advanced-how-to-manually-build-campaign-tracking-urls/>, <https://matomo.org/faq/faq_120/>, petición de origen <https://issues.matomo.org/2475>) | 2026-12-20 |
| `utm_*` tras `#` (`ga-allow-anchor`) | documentada, **de legado** | Google Analytics, `_setAllowAnchor` (ga.js) y `allowAnchor` (analytics.js): campaña tras `#`. analytics.js se retiró en 2023 y no se encontró documentación oficial vigente; para GA4 no se comprobó (<https://bounteous.com/insights/2009/02/04/campaign-tracking-using-setallowanchor>) | 2026-12-20 |
| `#xtor=…` (`at-internet-xtor`) | documentada por el compendio, **sin fuente del proveedor** | `docs/compendio-seguimiento-enlaces.md`, técnica 7. No se comprobó con documentación de AT Internet / Piano en esta fecha | 2026-12-20 |
| Otros nombres del catálogo tras `#` (`fbclid`, `gclid`, `mc_cid`, `_hsenc`, `msclkid`, `adobe_mc`, `si` en YouTube; `compendium-t7`) | construida | Ninguna herramienta documenta esa posición: comprueban que el catálogo se aplica igual que en la consulta (FR-010) | 2026-12-20 |

## SC-002: fragmentos legítimos (`apps/api/tests/fixtures/clean/fragment-legit.json`)

103 URLs. Las anclas de documentación y de normas son reales (páginas públicas); los identificadores
de documentos, tokens y correos son inventados. Las 18 URLs con fragmento de
`apps/api/tests/fixtures/explain/legit.json` (012), varias repetidas aquí, se comprueban además en
SC-003.

| Forma | Casos | Tipo | Fuente pública | Fecha |
|---|---|---|---|---|
| Ancla (`anchor`) | 36 | real | MDN, Wikipedia, RFC Editor, WHATWG, Node.js, Python, GitHub, GitLab, Stack Overflow, W3C, Unicode, Stripe, PostgreSQL, BOE, EUR-Lex | 2026-12-20 |
| Ruta de aplicación (`spa-route`, `#/`, `#!/`) | 15 | real o con su forma | Gmail, Outlook, iCloud, TypeScript Playground; el resto con la forma de los enrutadores por hash (Angular, Vue Router) | 2026-12-20 |
| Estado de aplicación con forma de consulta (`app-state`) | 20 | real o con su forma | OpenStreetMap (`#map=`), Google Sheets (`#gid=`), Excalidraw, parámetros de apertura de PDF (RFC 8118, `#page=`), fragmentos de medios del W3C (`#t=`, `#xywh=`) | 2026-12-20 |
| Fragmento de texto (`text-fragment`, `:~:`) | 10 | con su forma | WICG Scroll To Text Fragment; web.dev y MDN | 2026-12-20 |
| Enlace compartible del producto (`own-share`) | 5 | con su forma | `apps/web/src/lib/share.ts` | 2026-12-20 |
| Respuesta de inicio de sesión (`auth-token`) | 12 | con su forma | RFC 6749 §4.2.2 (flujo implícito), OpenID Connect Core §3.2.2.5 y §3.3.2.5, Supabase Auth; tokens inventados | 2026-12-20 |
| Nombres del catálogo acotados a otros sitios (`other-site-scoped`) | 5 | construida | `si`, `t`, `s`, `ref_src`, `feature`, `source` y `timestamp` fuera de sus dominios | 2026-12-20 |
