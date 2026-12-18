# Acortadores por su comportamiento: medida de SC-004 (016/T054)

Objetivo: la marca `shortener-like` en al menos el 80 % de los acortadores no listados, y como mucho en
el 5 % de los enlaces legítimos con redirección a otro dominio. Ningún enlace con datos personales.

## Acortadores que no están en la lista (≥ 30)

| Fecha | Enlace | Marca | Motivo si falla |
|---|---|---|---|
| 2026-12-17 | `https://aka.ms/vscode` | sí |  |
| 2026-12-17 | `https://aka.ms/azsdk` | sí |  |
| 2026-12-17 | `https://aka.ms/wsl2kernel` | sí |  |
| 2026-12-17 | `https://aka.ms/powershell` | sí |  |
| 2026-12-17 | `https://aka.ms/terminal` | sí |  |
| 2026-12-17 | `https://aka.ms/authapp` | sí |  |
| 2026-12-17 | `https://aka.ms/devicelogin` | sí |  |
| 2026-12-17 | `https://aka.ms/dotnet` | sí |  |
| 2026-12-17 | `https://aka.ms/mfasetup` | sí |  |
| 2026-12-17 | `https://aka.ms/myapps` | sí |  |
| 2026-12-17 | `https://aka.ms/sspr` | sí |  |
| 2026-12-17 | `https://aka.ms/winget` | sí |  |
| 2026-12-17 | `https://aka.ms/wsl` | no | `wsl` tiene 3 letras: la regla de idioma lo toma por un código |
| 2026-12-17 | `https://npm.im/react` | sí |  |
| 2026-12-17 | `https://npm.im/express` | sí |  |
| 2026-12-17 | `https://npm.im/lodash` | sí |  |
| 2026-12-17 | `https://npm.im/next` | sí |  |
| 2026-12-17 | `https://npm.im/typescript` | sí |  |
| 2026-12-17 | `https://npm.im/vue` | no | `vue`, 3 letras (regla de idioma) |
| 2026-12-17 | `https://discord.gg/python` | sí |  |
| 2026-12-17 | `https://discord.gg/rust-lang` | sí |  |
| 2026-12-17 | `https://discord.gg/godot` | sí |  |
| 2026-12-17 | `https://discord.gg/reactiflux` | sí |  |
| 2026-12-17 | `https://discord.gg/vue` | no | `vue`, 3 letras (regla de idioma) |
| 2026-12-17 | `https://g.co/recover` | sí |  |
| 2026-12-17 | `https://g.co/pixel` | sí |  |
| 2026-12-17 | `https://g.co/play` | sí |  |
| 2026-12-17 | `https://g.co/fi` | no | `fi`, 2 letras (regla de idioma) |
| 2026-12-17 | `https://goo.gle/devfest` | sí |  |
| 2026-12-17 | `https://git.io/vQRFc` | sí |  |
| 2026-12-17 | `https://mzl.la/firefox` | sí |  |
| 2026-12-17 | `https://apple.co/music` | sí |  |
| 2026-12-17 | `https://apple.co/arcade` | sí |  |
| 2026-12-17 | `https://apple.co/tv` | no | `tv`, 2 letras (regla de idioma) |
| 2026-12-17 | `https://wp.me/p1` | sí |  |

## Enlaces legítimos con redirección a otro dominio (≥ 100)

| Fecha | Enlace | Marca | Motivo si sale |
|---|---|---|---|
| 2026-12-17 | `https://twitter.com/nasa` | sí | cambio de dominio que conserva la ruta (→ `x.com/nasa`) |
| 2026-12-17 | `https://twitter.com/github` | sí | ídem |
| 2026-12-17 | `https://twitter.com/nytimes` | sí | ídem |
| 2026-12-17 | `https://twitter.com/elonmusk` | sí | ídem |
| 2026-12-17 | `https://twitter.com/jack` | sí | ídem |
| 2026-12-17 | `https://fb.com/help` | sí | alias de dominio con ruta (→ `facebook.com/help`) |
| 2026-12-17 | `https://fb.com/groups` | sí | ídem |
| 2026-12-17 | `https://fb.com/marketplace` | sí | ídem |
| 2026-12-17 | `https://instagr.am/instagram` | sí | alias de dominio con ruta |
| 2026-12-17 | `https://m.me/facebook` | sí | alias de Messenger |
| 2026-12-17 | `https://wikipedia.com/wiki/Mexico` | sí | alias de dominio con ruta (→ `en.wikipedia.org`) |
| 2026-12-17 | `https://wikipedia.com/wiki/Python` | sí | ídem |
| 2026-12-17 | `https://npmjs.org/package/react` | sí | cambio de dominio (→ `npmjs.com`) |
| 2026-12-17 | `https://npmjs.org/package/express` | sí | ídem |
| 2026-12-17 | `https://pypi.python.org/pypi/requests` | sí | cambio de dominio (→ `pypi.org/project/…`) |
| 2026-12-17 | `https://pypi.python.org/pypi/django` | sí | ídem |
| 2026-12-17 | `https://paypal.me/paypal` | sí | enlace de pago de PayPal; la marca sale en un salto posterior |
| 2026-12-17 | `https://go.microsoft.com/fwlink/?linkid=2109047` | sí | redirector de Microsoft (`/fwlink`) |
| 2026-12-17 | `https://w3id.org/security/v1` | sí | identificador persistente |
| 2026-12-17 | `https://golang.org/doc` | no |  |
| 2026-12-17 | `https://golang.org/dl` | no |  |
| 2026-12-17 | `https://golang.org/pkg/net/http` | no |  |
| 2026-12-17 | `https://doi.org/10.1038/nature14539` | no |  |
| 2026-12-17 | `https://dx.doi.org/10.1126/science.1127647` | no |  |
| 2026-12-17 | `https://hdl.handle.net/1721.1/5626` | no |  |
| 2026-12-17 | `https://purl.org/dc/terms/` | no |  |
| 2026-12-17 | `https://reactjs.org/docs/getting-started.html` | no |  |
| 2026-12-17 | `https://products.office.com/es-mx/home` | no |  |
| 2026-12-17 | `https://www.skype.com/en/` | no |  |

## Resultado

**No se cumple SC-004** (2026-12-17). Medido en local con `inspect()`, el cliente HTTP real y el
catálogo 1.14.0; para cada enlace se miró si algún salto llevaba la marca.

- **Acortadores no listados**: 30 de 35 con la marca (85 %), por encima del 80 %. Son nueve
  servicios (`aka.ms`, `npm.im`, `discord.gg`, `g.co`, `goo.gle`, `git.io`, `mzl.la`, `apple.co`,
  `wp.me`), todos enlaces que llevan a un destino concreto. Los cinco que fallan tienen una ruta de 2 o
  3 letras, que la regla de idioma descarta.
- **Enlaces legítimos con redirección HTTP a otro dominio**: 19 de 29 con la marca (65 %), muy por encima
  del 5 %. La muestra no llega a 100, pero no hace falta: aunque los 71 que faltan no la llevaran,
  serían 19 de 100. Se contaron solo los enlaces cuyo salto a otro dominio es HTTP; los que no
  redirigían a otro dominio, o lo hacían por `meta refresh`, no entran.

**Por qué**: los falsos positivos son casi todos **cambios de dominio o alias que conservan la ruta**
(`twitter.com/nasa` → `x.com/nasa`, `fb.com/help` → `facebook.com/help`,
`npmjs.org/package/react` → `npmjs.com/package/react`). Por su forma son iguales que un acortador: una
redirección HTTP inmediata a otro sitio desde una ruta corta.

**Ningún ajuste de las constantes lo arregla**. Acortar la longitud o los segmentos quita tantos
acortadores como falsos positivos, porque `twitter.com/nasa` y `aka.ms/powershell` tienen la misma
forma. Se probó sobre el papel una regla nueva, «no marcar si el destino repite un segmento de la ruta
de origen»: quitaría los cambios de dominio, pero también `npm.im`, `discord.gg`, `goo.gle/devfest`,
`mzl.la/firefox` y `aka.ms/powershell`, y los acortadores bajarían a 18 de 35 (51 %).

Según T054, esto obligaba a volver a la spec. **La persona decidió retirar la etapa C de la 016**
(2026-12-17): su código se quitó y la 016 sale con las etapas A y B.

