# Fuentes de reputación: licencia, procedencia y ficheros (T001)

**Fecha**: 2026-11-27 | **Research**: [R1](../research.md) | **Tareas**: T001 → T005

Se leyó cada fuente en su origen: el fichero de licencia, el README, las condiciones y las cabeceras
de los ficheros de datos. Las cabeceras se leyeron con `HEAD`, y el formato, con las primeras líneas
de cada fichero (lectura parcial con `Range`). No se descargó ningún fichero entero. Las cifras son las
de esta fecha.

## Resumen

| Fuente | Licencia | Procedencia | Frescura | Veredicto |
|---|---|---|---|---|
| TweetFeed | CC0 1.0 | Propia: lo que publican en X unos 95 investigadores | Cada 15 min | **Activable** |
| Phishing.Database | MIT | No declarada | El servidor oficial devuelve `503`; la copia de GitHub está parada | **No activable por ahora** |
| OverPhish | Contradictoria | OpenPhish, PhishTank y URLhaus, entre otras | A diario | **No activable** |

Queda **una sola fuente activable**, con unas 3 000 URLs de los últimos 30 días. Se cumple el mínimo
de T001, que es una. Pero es la cobertura escasa que la spec (Assumptions, «Proveedores») prevé como
motivo para reabrirla, así que se para aquí para que decida la persona (ver «Decisiones pendientes»).

## TweetFeed — activable

- **Licencia**: el fichero `LICENSE` del repositorio `0xDanielLopez/TweetFeed` es el texto completo de
  CC0 1.0 Universal. Lo confirman el README, las condiciones (§7, actualizadas el 23 de octubre de
  2026) y la cabecera del propio fichero (`# License: CC0`). La renuncia de CC0 cubre el uso comercial
  de forma expresa.
- **Excepción**: el bloque `external` de algunas respuestas de su API, y el fichero `external.json`,
  son datos de abuse.ch y no son CC0. Las variantes `*-corroborated` se seleccionan con URLhaus,
  ThreatFox, MalwareBazaar, USOM e IPsum. **No se usa ninguna de las dos**.
- **Procedencia**: indicadores que comparte la comunidad en X; no declara ninguna otra fuente de
  entrada. Avisa de que los datos no están verificados: «Community-reported IOCs. Use at your own
  risk.» (cabecera del fichero).
- **Ficheros**:

  | URL | Formato | Tamaño | Entradas | `Last-Modified` | Categoría |
  |---|---|---|---|---|---|
  | `https://api.tweetfeed.live/v1/blocklist/urls.txt` | `url-lines`, con comentarios `#`; ventana de 30 días | 91 KB | 2 897 | Sí, y `ETag` | No |
  | `https://api.tweetfeed.live/v1/month/url` | JSON: lista de `{ date, user, type, value, tags[], tweet }` | 864 KB | 3 162 | Sí, y `ETag` | Sí, en `tags` (`#phishing`, `#malware`, `#scam`, `#ransomware`, `#c2`…) |

- **Frecuencia y forma de descarga**: se regenera cada 15 minutos. El README pide no consultar más de
  una vez cada 15 minutos, enviar `If-None-Match` o `If-Modified-Since`, y no clonar ni consultar el
  repositorio para mantenerse al día. `refreshMinutes` debe ser al menos 15.
- **Retirada**: un issue con la plantilla de falso positivo:
  `https://github.com/0xDanielLopez/TweetFeed/issues/new?template=false-positive.yml`.
- **Condiciones que afectan al producto**: el §4 prohíbe afirmar en público que un indicador es
  malicioso confirmado solo porque aparece en TweetFeed. Los textos de URLkit ya dicen «aparece en la
  lista X», nunca «es malicioso» (FR-002, FR-004), y T006 debe mantenerlo. El servicio se ofrece «tal
  cual», sin garantía de disponibilidad (§5, §8).

## Phishing.Database — no activable por ahora

- **Licencia**: MIT, en `LICENSE` y en el README. Copyright 2018-2025 de Mitchell Krog, Nissar
  Chababy y Phishing.Database Contributors. Permite el uso comercial.
- **Procedencia: no declarada.** El README no nombra ninguna fuente de entrada ni explica cómo se
  recogen las entradas. Solo dice que las vuelve a comprobar con PyFunceble y que acepta aportaciones a
  mano. Es justo el riesgo que R1 obliga a descartar: no se puede comprobar que no incluya datos de
  fuentes descartadas.
- **Ficheros**: la fuente oficial que indica el README es `https://phish.co.za/latest/`.
  - Hoy responde `503 Service Unavailable` a todos los ficheros.
  - La copia del repositorio en GitHub no es fiable como fuente:
    - `phishing-links-ACTIVE.txt` pesa 62,8 MiB (cerca del límite de 64 MiB de R9) y su último cambio
      es del **22 de diciembre de 2025**;
    - `phishing-domains-ACTIVE.txt` pesa 11 MB y su último cambio es del 2 de octubre de 2026;
    - `phishing-links-ACTIVE-NOW.txt` está vacío.
  - El último cambio de todo el repositorio es del 2 de octubre de 2026.
  - El formato es una entrada por línea: URLs completas (incluidas `ftp://` y algunas con
    credenciales) o dominios. Sin categoría.
- **Frescura y diseño**: `raw.githubusercontent.com` no envía `Last-Modified`. Con R4, `dataAsOf` sería
  la hora de la descarga (`dataAsOfBasis: 'fetched'`) y presentaría como recientes datos de hace casi
  un año. Ver la decisión 3.
- **Retirada**: issues en `https://github.com/Phishing-Database/Phishing.Database/issues/new/choose`,
  o el fichero `falsepositives/temporary/*.list` de `Phishing-Database/phishing`.
- **Para que pase a activable**: que los responsables confirmen por escrito de dónde salen los datos y
  que ninguno viene de una fuente descartada, y que `phish.co.za` vuelva a servir ficheros al día.

## OverPhish — no activable

- **Licencia contradictoria**: la página dice que la lista es CC0. El único `LICENSE` publicado (el de
  su extensión, «All rights reserved») no es una licencia abierta y no concede el uso comercial.
- **Procedencia**: la cabecera de `https://overphish.io/blocklist.txt` nombra OpenPhish, PhishTank,
  URLHaus, Hagezi TIF y una lista de estafas. **Tres de ellas están descartadas en R1**, así que se
  excluye aunque la licencia se aclarase.
- **Fichero**: un dominio por línea con comentarios `#`, unos 10,4 MB y 485 067 dominios. La cabecera
  dice «Updated: 2026-10-16». Sin categoría. Sin procedimiento de retirada publicado.

## Descartadas en R1 (sin cambios)

| Fuente | Causa |
|---|---|
| Google Safe Browsing | Solo uso no comercial; la vía comercial (Web Risk) es de pago (FR-030) |
| URLhaus, ThreatFox, MalwareBazaar (abuse.ch) | Gratis solo sin ánimo de lucro; uso comercial con suscripción de Spamhaus |
| OpenPhish Community | Sin condiciones que permitan el uso comercial gratuito |
| Spamhaus DBL | Consulta por DNS con el dominio (FR-020); gratis solo para uso no comercial de poco volumen |
| CERT Polska | Sin licencia abierta publicada |
| PhishTank | Registro cerrado; condiciones de redistribución propias |
| Listas `CC BY-NC` | No comerciales |

## Decisiones pendientes (de la persona, antes de T005)

1. **¿Seguir solo con TweetFeed?** Con unas 3 000 URLs de 30 días, URL Reputation y su parte en
   Security Analysis darán «no listado» en casi todos los enlaces. El producto lo dice con honestidad
   (FR-004), pero el valor percibido será bajo. Hay tres caminos:
   - seguir con TweetFeed y ampliar cuando haya más fuentes;
   - escribir a Phishing.Database para confirmar la procedencia y la disponibilidad, y esperar;
   - reabrir la spec (FR-030) para admitir un servicio de pago.
2. **Qué fichero de TweetFeed.** `urls.txt` encaja en el formato `url-lines` de la data-model, pero no
   trae categoría: todo saldría como `other`. El JSON de `/v1/month/url` trae la categoría en `tags`,
   pero necesita un tercer `format` (por ejemplo `tweetfeed-json`) en el esquema de
   [sources-catalog.md](../contracts/sources-catalog.md) y en la data-model. Es un cambio pequeño y
   compatible, pero cambia el plan.
3. **Fecha de los datos sin `Last-Modified`.** Para cualquier fuente futura alojada en GitHub, R4
   debería tomar `dataAsOf` del propio fichero o de su último cambio, no de la hora de la descarga. Si no
   hay forma fiable de saberla, la fuente no se activa. No afecta a TweetFeed, que sí envía
   `Last-Modified`.

## Decisiones del 2026-11-27

1. **Seguir solo con TweetFeed**, y ampliar las fuentes cuando haya más activables.
2. **El JSON de `/v1/month/url`**, con su categoría. Se añade el formato `tweetfeed-json` a la data-model
   y a [sources-catalog.md](../contracts/sources-catalog.md).
3. **Sin fecha de datos fiable no se activa.** Una descarga sin `Last-Modified` se rechaza, y desaparece
   `dataAsOfBasis` (research R4).

## Páginas leídas

- https://github.com/0xDanielLopez/TweetFeed (README y `LICENSE`), https://tweetfeed.live/,
  https://tweetfeed.live/malicious-urls/, https://tweetfeed.live/tos/; cabeceras y primeras líneas de
  `https://api.tweetfeed.live/v1/blocklist/urls.txt` y `https://api.tweetfeed.live/v1/month/url`.
- https://github.com/Phishing-Database/Phishing.Database (README y `LICENSE`); historial de cambios por
  la API de GitHub; cabeceras y primeras líneas de los ficheros `*-ACTIVE.txt` en
  `raw.githubusercontent.com` y en `phish.co.za`.
- https://overphish.io/, https://overphish.io/blocklist.txt (cabecera), https://github.com/overphish/overphish-extension-public
  (README y `LICENSE`).
