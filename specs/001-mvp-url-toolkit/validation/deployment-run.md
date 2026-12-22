# Despliegue del VPS (T111)

**Fecha**: 2026-12-01 · **Servidor**: Hetzner Cloud CPX22 (x86_64, AMD) en Helsinki, Ubuntu 26.04 LTS, Docker
Engine del repositorio oficial · **Rama**: `production`, commit `2fdee22` · **Perfil**:
`selfhosted` · **Dominio provisional** de `sslip.io`, formado con la IP del VPS (la primera
comprobación fue sin dominio, con `API_DOMAIN=localhost` y la CA local de Caddy).

**T111 cerrada el 2026-12-01**: las dos comprobaciones que la tarea exige terminaron con código 0.

## Preparación del servidor

| Paso | Resultado |
|---|---|
| Usuario `urlkit` sin contraseña, en `sudo` y en `docker`; root y contraseñas deshabilitados en SSH | ✅ |
| `unattended-upgrades` | ✅ |
| Docker Engine del repositorio oficial de Docker (no snap, no Desktop) | ✅ |
| Cortafuegos del proveedor: solo 22/tcp desde la IP de la persona | ✅ 80, 443 y 443/udp siguen cerrados: sin dominio no hay nada que servir y la comprobación se ejecuta dentro del servidor |

`.env` del primer arranque: `API_DOMAIN=localhost`, `WEB_ORIGIN=http://localhost:4321`,
`SMTP_URL=smtp://mailpit:1025`, `QUOTA_SECRET` y `POSTGRES_PASSWORD` generados con `openssl rand`.
Vacías `STRIPE_*`, `REPUTATION_SOURCES`, `SENTRY_DSN` y `OTEL_EXPORTER_OTLP_ENDPOINT`: activarlas es
una decisión aparte del despliegue.

`SMTP_URL` apunta a Mailpit porque la imagen de la API fija `NODE_ENV=production` y la API no
arranca sin ella (006). Mailpit no tiene perfil, así que el `up` de `selfhosted` lo arranca. **Atrapa
el correo y no lo envía**: vale para comprobar la pila, nunca para abrir las cuentas.

## `infrastructure/check-selfhosted.sh`

`docker compose --profile selfhosted up -d --build` y después el script, que terminó con
`Todo correcto.` y código 0:

| Grupo | Resultado |
|---|---|
| Servicios | ✅ `redis`, `postgres`, `api`, `batch-worker`, `egress-guard` y `caddy` en marcha; PostgreSQL solo en `127.0.0.1:5432`; `batch-worker` sin puertos publicados; Caddy publica 443/udp |
| Reglas de salida | ✅ 16 reglas sobre `172.30.0.0/24`. **Bloquean**: la API no llega a `10.255.255.1` y el contador de `DROP` sube 0 → 3; `batch-worker`, 3 → 6. Salida a una dirección pública (1.1.1.1) ✅ |
| API a través de Caddy | ✅ `/v1/clean` quita `utm_source`; HTTP → HTTPS (308); `/internal/metrics` responde 404; escenario 6 (`169.254.169.254`) bloqueado por el código |
| Logs | ✅ sin IPs, URLs ni datos de la petición |
| Copias de seguridad | — sin configurar (`BACKUP_DIR`), esperado en esta fase |

Es la primera vez que la pila se ejecuta sobre **x86_64**: hasta el 2026-11-30 el despliegue se
suponía Arm, y el trabajo `egress-linux` de CI corría en `ubuntu-26.04-arm`. El contador de `DROP`
es lo que demuestra que las reglas se recorren; una conexión fallida no prueba nada, porque también
falla sin reglas.

## Dominio provisional (2026-12-01)

Mientras se decide el definitivo, `API_DOMAIN` es `<IP-del-VPS>.sslip.io`: ese servicio resuelve a
la IP que el propio nombre contiene, así que no hay que registrar nada ni tocar ningún DNS. En el
cortafuegos se abrieron 80/tcp (lo necesita el desafío HTTP-01), 443/tcp y 443/udp.

| Comprobación | Resultado |
|---|---|
| Caddy obtiene el certificado de Let's Encrypt | ✅ `sslip.io` no está en la Public Suffix List, así que su cuota semanal es compartida por todo el mundo; esta vez no estaba agotada |
| `check-selfhosted.sh` con el dominio real | ✅ el script solo usa `curl -k` cuando `API_DOMAIN` es `localhost`, así que esta ejecución **validó el certificado**. Contador de `DROP` 12 → 15 y 15 → 18 |
| `POST /v1/clean` desde fuera del servidor | ✅ desde el equipo de la persona, sin `-k`: quita `utm_source` y responde con `catalogVersion` 1.4.0 |

**No vale para la web**: `apps/web/public/_headers` envía HSTS con `includeSubDomains` y dos años,
y `sslip.io` es un dominio compartido con terceros. El correo sigue en Mailpit, así que esto no
habilita las cuentas. Al llegar el dominio definitivo solo cambian `API_DOMAIN` y `WEB_ORIGIN` del
`.env`, el `PUBLIC_API_URL` del build de la web y el registro `A`.

## Dominio definitivo (2026-12-07)

El dominio es **`urlpocketknife.com`** (registrado en Porkbun el 2026-12-06), con el DNS
autoritativo en **Cloudflare**. DNS comprobado el 2026-12-07 desde el equipo de la persona:

| Comprobación | Resultado |
|---|---|
| Delegación en el registro de `.com` (`dig NS @a.gtld-servers.net`) | ✅ `brianna.ns.cloudflare.com` y `coleman.ns.cloudflare.com` |
| La misma delegación en `1.1.1.1`, `8.8.8.8` y `9.9.9.9` | ✅ idéntica; `SOA` servido por `brianna.ns.cloudflare.com` |
| `A` de `api.urlpocketknife.com` | ✅ la IP del VPS, y **no** una IP de proxy de Cloudflare: el registro está en solo DNS |
| `A` del ápex y de `www` | ⏳ aparcamiento de Porkbun (`207.207.210.0/24`); los sustituye el proyecto de Pages (T112) |
| `DS` de la zona | — sin DNSSEC |

Ese mismo día la persona puso `API_DOMAIN=api.urlpocketknife.com` y
`WEB_ORIGIN=https://urlpocketknife.com` en el `.env` del VPS y recreó la pila. Comprobado desde el
equipo de la persona, por internet:

| Comprobación | Resultado |
|---|---|
| Certificado de Let's Encrypt del nombre nuevo | ✅ `CN=api.urlpocketknife.com`, emisor `YE2`, válido del 2026-12-07 al 2027-03-07. Desafío HTTP-01 resuelto desde siete validadores |
| `GET /v1/openapi.json` | ✅ 200, `application/json`, 133 421 bytes |
| `POST /v1/clean` | ✅ quita `utm_source`, conserva `id` y responde con `catalogVersion` 1.4.0 |
| HTTP → HTTPS | ✅ 308 a `https://api.urlpocketknife.com/…` |
| `/internal/metrics` desde fuera | ✅ 404 (lo tapa Caddy) |
| Una ruta que no existe (`/v1/health`) | ✅ 404 `request.invalid`: la API no tiene endpoint de salud, así que ese 404 es la respuesta correcta y no un fallo del despliegue |

## Web en Cloudflare Pages (2026-12-07)

Proyecto `urlkitplatform`, creado ese mismo día y desplegado desde el repositorio. El panel ya no
ofrece Pages por su nombre: el primer intento, dejando que Cloudflare detectara el proyecto, ejecutó
`wrangler deploy` y falló con «The Cloudflare application detection logic has been run in the root of
a workspace instead of targeting a specific project», porque la raíz es un workspace de pnpm. Con
preset de framework `None`, comando de build y directorio de salida, el resultado es un proyecto de
Pages. Comprobado en `urlkitplatform.pages.dev` desde el equipo de la persona:

| Comprobación | Resultado |
|---|---|
| Las siete cabeceras de `_headers` | ✅ `Strict-Transport-Security: max-age=63072000; includeSubDomains` (sin `preload`), `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options`, `Cross-Origin-Opener-Policy`, `X-Frame-Options` y la CSP de `_headers` |
| CSP de la página | ✅ `connect-src 'self' https://api.urlpocketknife.com`, con los hashes de Astro; ningún otro origen |
| Páginas | ✅ 200 en `/`, `/es/`, `/en/` y `/es/clean/` |
| Ruta desconocida | ✅ tras T112a y un despliegue nuevo, `/noexiste` y `/es/noexiste` devuelven **404** con la página bilingüe (`noindex`, sin redirección) y `/es/clean/` sigue en 200. Antes devolvían el `index.html` de la raíz con estado 200, un 404 blando |

`apps/web/wrangler.jsonc` quedó del intento con Workers y Pages no lo usa.

La regla de rama sobre `production` ya estaba, creada y verificada el 2026-12-02 (`infrastructure/README.md`,
"Publicar una versión"); el 2026-12-07 se comprobó en _Settings → Rules → Rulesets_ que sigue
activa, así que ningún `push` a `production` publica sin haber pasado CI. En el panel del proyecto se
confirmaron ese día la rama de producción (`production`), los despliegues de vista previa
desactivados, el directorio raíz (la raíz del repositorio) y el de salida (`apps/web/dist`), con lo
que **T112 queda cerrada**. GitHub Pages, el servicio del repositorio, no se usa y sigue sin
configurar: no hay sitio publicado ni rastro en el repositorio (ni workflow, ni rama `gh-pages`, ni
`CNAME`).
`urlkitplatform.pages.dev` no pasa el CORS de la API, porque `WEB_ORIGIN` es el ápex, y es lo
esperado.

## Dominio de la web (2026-12-07)

El ápex se añadió como dominio personalizado del proyecto de Pages ese mismo día, y `www` también.
Comprobado desde el equipo de la persona; su resolutor seguía con los `A` del aparcamiento en caché,
así que las peticiones van con `curl --resolve` a la IP que da 1.1.1.1.

| Comprobación | Resultado |
|---|---|
| DNS del ápex | ✅ `104.21.7.61` y `172.67.187.132` (Cloudflare, con el `CNAME` aplanado); los tres `A` de Porkbun ya no están |
| DNS de `api` | ✅ un solo `A` a la IP del VPS, en «solo DNS» |
| Correo | ✅ intactos los `MX` (`fwd1`/`fwd2.porkbun.com`) y el `TXT` del SPF |
| `http://urlpocketknife.com/` | ✅ 301 a `https://urlpocketknife.com/`; el 302 al aparcamiento (`urlpocketknife-com.l.ink`) ya no está |
| Las siete cabeceras de `_headers` en el ápex | ✅ las mismas que en `*.pages.dev`, HSTS incluido |
| CSP de la página en el ápex | ✅ `connect-src 'self' https://api.urlpocketknife.com` con los hashes de Astro |
| Páginas | ✅ 200 en `/`, `/es/`, `/en/` y las 28 de los dos idiomas (once herramientas, `about`, `api` y `account`); `/es/clean` sin barra final da 308 a `/es/clean/` |
| Ruta desconocida | ✅ 404 con la página bilingüe de T112a |
| **Petición real del ápex a la API** | ✅ `OPTIONS` y `POST /v1/inspect` con `Origin: https://urlpocketknife.com` devuelven `access-control-allow-origin: https://urlpocketknife.com`; el `POST` responde 200 con la cadena de dos saltos y las cabeceras `ratelimit-*`. Es la prueba de que el `WEB_ORIGIN` del VPS y el `PUBLIC_API_URL` del build concuerdan |
| Orígenes que no son el ápex | ✅ el preflight con `Origin` de `urlkitplatform.pages.dev` o de `www.urlpocketknife.com` responde 204 **sin** `access-control-allow-origin`, así que el navegador lo corta |

### `www`, quitado el 2026-12-07

`www` se añadió también como dominio personalizado, así que servía la misma web con 200 en vez de
redirigir: un segundo origen que la API no admite, donde las siete herramientas que cruzan a ella
fallaban por CORS. **Decisión del 2026-12-07: se quita**, en vez de redirigirlo; el dominio del
producto es el ápex y `www` no se usa. Redirigirlo habría exigido ponerlo en modo proxy, y los
nombres de esta zona que no son el ápex están en «solo DNS».

Al quitar el dominio personalizado, `www` no desapareció: siguió respondiendo con un 302 al
aparcamiento de Porkbun (`urlpocketknife-com.l.ink`). La causa **no era un registro de `www`**, que
no existía, sino un **comodín** heredado del aparcamiento, `*.urlpocketknife.com CNAME
uixie.porkbun.com`, que atrapaba cualquier nombre no declarado. Eso además chocaba con el HSTS de
`_headers`, que lleva `includeSubDomains`: el navegador exige HTTPS en todo subdominio, y el comodín
mandaba cualquier nombre inventado a una página de venta ajena. Se borró ese comodín.

| Comprobación | Resultado |
|---|---|
| Nombre no declarado (`noexiste-abc123…`) | ✅ NXDOMAIN; el comodín ya no está |
| `www.urlpocketknife.com` | ✅ NXDOMAIN, visto expirar la caché de los resolutores (TTL 185 → 0 y entonces NXDOMAIN) |
| Ápex | ✅ 200 en `/es/clean/` desde `104.21.7.61`, con las siete cabeceras de `_headers` |
| Ruta desconocida | ✅ 404 |
| `api` | ✅ un solo `A` a la IP del VPS, en «solo DNS» |
| Correo | ✅ intactos los dos `MX` y el `TXT` del SPF |
| Ápex → API | ✅ `POST /v1/clean` con `Origin` del ápex responde 200 y quita el `utm_source` |

En la zona quedan dos `TXT` de `_acme-challenge` del ápex, restos de la validación por DNS del
certificado que Porkbun emitía para el dominio aparcado. No las usa nadie: el VPS valida por HTTP-01
y Cloudflare gestiona el suyo. Se pueden borrar cuando se quiera.

## Smart Check en el VPS y la regla 17 de `egress-guard` (2026-12-12)

`production` avanzó a `c93d1ad`, con la 011 completa en `38b84e3`: enlaces de paso, acortadores en el
catálogo 1.7.0 y contrato 1.12.0. La web la publicó Pages; la API se actualizó en el VPS con «4.
Actualizar».

**Hallazgo previo**: antes de actualizar el VPS, la web publicada ya tenía Smart Check, pero
`POST /v1/check` respondía **404** (`/v1/explain` y `/v1/reputation` daban 200). «Comprobar a dónde
lleva» mostraba que no estaba disponible. Es el intervalo entre los pasos 2 y 3 de «6. Publicar una
versión», que duró más de lo previsto. Una herramienta nueva solo funciona en producción cuando el
VPS va a la par de Pages.

| Comprobación | Resultado |
|---|---|
| `POST /v1/check` sin `follow` con `https://lili.ly/1a93d519`, el caso de 011/T048a | ✅ 200, `phase: "local"`, `pending`, `catalogVersion: "1.7.0"`, condición `shortener` y destino oculto en `warn` |
| El mismo enlace con `follow: true` | ✅ 200, `phase: "full"`, **`incomplete`** por `chain-unresolvable`: lili.ly redirige a un subdominio de un sitio de encuestas que no existe (NXDOMAIN, comprobado con `dig`); TweetFeed consultada y ningún salto listado. Es el nivel correcto para una cadena que no llega (FR-037) |
| `/v1/clean` y `/v1/check` con `follow: true` desde fuera, tras el reinicio de `egress-guard` | ✅ 200 |
| Primera `infrastructure/check-selfhosted.sh` tras actualizar | ✗ «reglas: 16 de 17», con todo lo demás en verde |
| `docker compose --profile selfhosted restart egress-guard` y de nuevo `check-selfhosted.sh` | ✅ «17 reglas sobre 172.30.0.0/24», contador de `DROP` 54 → 57 y 57 → 60, `Todo correcto.` |

**La regla que faltaba era `192.88.99.0/24`**, añadida a `infrastructure/egress/apply-rules.sh` el
2026-12-06 (`b340242`). El script se monta como volumen, así que `up -d --build` no recrea
`egress-guard` y la regla no se aplicó hasta el reinicio. Es el caso que ya describe «4.
Actualizar». Ese rango lo bloqueaba también la validación SSRF del código
(`apps/api/src/inspect/ssrf.ts`): lo que faltaba era la segunda barrera para ese rango, no la
protección.

### Destino que no responde y siguiente paso (2026-12-12, segunda publicación)

`production` avanzó a `d6e098d`, con 011/T048c–T048f en `02d87f6`: contrato 1.13.0 (`destination.last`
y `lastDomain`), sin cambios en el catálogo (1.7.0) ni en las reglas de salida. La web y el VPS se
actualizaron seguidos, para que la web nueva no llamara a una API sin `last`.
`infrastructure/check-selfhosted.sh` en el VPS: 17 reglas, contador de `DROP` 60 → 63 y 63 → 66,
`Todo correcto.`, sin reiniciar `egress-guard`.

| Comprobación | Resultado |
|---|---|
| `POST /v1/check` con `follow: true` y `https://lili.ly/1a93d519` | ✅ 200, `incomplete` por `chain-unresolvable`, `final: null`, `lastDomain: "kfcvisit.com"`, `last` con el subdominio que no resuelve, `hops: 1` |
| La web, fase 1 del mismo enlace | ✅ título «Enlace acortado. Falta comprobar la dirección de destino» (FR-044) |
| La web, «Comprobar a dónde lleva» | ✅ «El destino no responde», «Sitio real: lili.ly», «Iba a kfcvisit.com»; en «Dónde termina», la última dirección de la cadena, «Redirecciones seguidas: 1.» y TweetFeed consultada; sin «Comprobar seguridad» (FR-027a) |
| La web, `https://example.com/` con «Comprobar a dónde lleva» | ✅ «Sin señales de alarma» y «Te lleva a example.com»; «Siguiente paso» con «Comprobar seguridad» (`/es/security` con la dirección final) y Smart Cleaner; sin Redirect Inspector, porque no hubo redirecciones, y nada repetido en «Para saber más» (FR-045) |

## La 014 rectangular, el catálogo 1.11.0, la 015 y «Comprobar el enlace» (2026-12-16)

`main` y `production` avanzaron a `39d1623`, con cinco commits sobre `00cd2f4`: la bandera suiza 2:3
(`d5597d0`), el registro de la publicación de la 012 (`898e2e7`), el catálogo 1.11.0 (`f695ce5`), la
015, Proofpoint URL Defense (`ed81db7`, catálogo 1.12.0 y contrato 1.18.0), y 011/T048g–T048i
(`39d1623`, contrato 1.19.0, `destination.cleaned`). Sin cambios en las reglas de salida. La salida
de `infrastructure/check-selfhosted.sh` de esta publicación no se revisó aquí.

| Comprobación | Resultado |
|---|---|
| `GET /v1/openapi.json` | ✅ contrato 1.19.0 |
| `POST /v1/check` con `follow: true` y `https://github.com/Taewan-P/gpt_mobile` | ✅ `no-signals`, `catalogVersion` 1.12.0, `cleaned: null` |
| `POST /v1/check` con `follow: true` y `https://example.com/?utm_source=sms&id=7` | ✅ `no-signals`, `cleaned: "https://example.com/?id=7"` |
| `POST /v1/check` sin `follow` y un enlace de Proofpoint v3 hacia `example.com` | ✅ `pending`, `realDomain: "example.com"`, `wrapped` con la plataforma «Proofpoint URL Defense» |
| La web, fase 1 del enlace de GitHub | ✅ título «Sin señales de alarma en la dirección. Falta comprobar el enlace» (FR-046); botón «Comprobar el enlace» con el aviso nuevo (FR-020, FR-021); «Aún no sabemos si funciona ni a dónde lleva» y el consejo nuevo |
| La web, «Comprobar el enlace» con el enlace de GitHub | ✅ «Sin señales de alarma»; «Siguiente paso» solo con «Comprobar seguridad», sin Smart Cleaner (FR-045) |
| La web, «Comprobar el enlace» con `utm_source` | ✅ «Siguiente paso» con «Comprobar seguridad» y Smart Cleaner (`m=safe`) |

## La 016 y las condiciones del servicio en Checkout (2026-12-18)

`main` y `production` avanzaron de `39d1623` a `2e057d4`. Entre lo publicado están la 016
(`935f321`, `779d321`, `312a674`, `0eb5fb8` y `8a7ef68`; catálogo 1.13.0 y contrato 1.21.0) y
009/T047a–T047e (`890a7df`: aceptar las condiciones en Checkout, con la página de las condiciones
oculta hasta aprobarlas). El resto son documentos. Sin cambios en las reglas de salida. Ni el resultado
de CI ni la salida de `infrastructure/check-selfhosted.sh` de esta publicación se revisaron aquí, y
009/T047a–T047e no se comprobó contra el despliegue: los pagos siguen sin abrirse.

| Comprobación | Resultado |
|---|---|
| `GET /v1/openapi.json` | ✅ contrato 1.21.0 |
| `POST /v1/inspect` con `https://twitter.com/nasa` | ✅ `twitter.com` → `x.com/nasa`, `domains: 2`, `stopReason: "final"`, `catalogVersion` 1.13.0 |
| `POST /v1/check` con `follow: true` y el mismo enlace | ✅ `no-signals`, `catalogVersion` 1.13.0, `destination.domains: 2` |
| La web, `/es/`, `/en/` y `/de/`, páginas de Redirect Inspector y Smart Check | ✅ llevan `ui.inspect.domains`, `ui.check.domains`, `ui.check.title.cookie-loop`, `inspect.cookie-loop` y `chain-cookie-loop` |

## La 018, el seguimiento dentro del fragmento (2026-12-20)

`main` y `production` avanzaron de `93cd90c` a `f16be9a`, con la 018 (`f16be9a`; contrato 1.23.0, el
catálogo sigue en la 1.14.0) y un commit de documentos (`617df37`). Sin cambios en las reglas de
salida ni migraciones. Ni el resultado de CI ni la salida de `infrastructure/check-selfhosted.sh` de
esta publicación se revisaron aquí. Todas las URLs de prueba son de `example.com`.

| Comprobación | Resultado |
|---|---|
| `GET /v1/openapi.json` | ✅ contrato 1.23.0 |
| `POST /v1/clean` con `#utm_source=x&utm_medium=y`, `#xtor=RSS-1` y `?utm_source=a#utm_source=b&seccion=3` | ✅ sin `#` en los dos primeros y `https://example.com/#seccion=3` en el tercero, cada parámetro con su `location`; `catalogVersion` 1.14.0 |
| Lo mismo con `"keep":["utm_source"]` | ✅ sin cambios, nada quitado |
| `POST /v1/clean` con `#/carrito?utm_source=x`, `#utm_source=x:~:text=frase` y `#seccion&utm_source=x` | ✅ sin cambios |
| `POST /v1/explain` con `#utm_source=x&seccion=3` | ✅ dos partes `fragment-param`, con `explain.part.param.tracking` y `explain.part.fragment.param` |
| `POST /v1/diff` con `#utm_source=a` frente a `#utm_source=b` e `ignoreTracking` | ✅ equivalentes |
| `POST /v1/check` (fase 1) con `#utm_source=x` | ✅ `tracking.removed: 1`, `cleaned` sin `#`, nivel `pending`, el mismo que sin el seguimiento |
| La web, `/es/`, `/en/` y `/de/` | ✅ llevan `ui.clean.location.fragment` y `ui.explain.component.fragment-param` en los tres idiomas |

## La 017, el formulario que se envía al cargar (2026-12-19)

`main` y `production` avanzaron de `2e057d4` a `b76b639`, con la 017 (`b76b639`; catálogo 1.14.0 y
contrato 1.22.0) y dos commits de documentos (`148466b` y `2737451`). Sin cambios en las reglas de
salida. Ni el resultado de CI ni la salida de `infrastructure/check-selfhosted.sh` de esta publicación
se revisaron aquí.

| Comprobación | Resultado |
|---|---|
| `GET /v1/openapi.json` | ✅ contrato 1.22.0 |
| `POST /v1/inspect` con `https://www.reddit.com/login/`, que sirve al analizador una verificación que se envía sola | ✅ un salto `form-submit` con `method: "GET"`, `stopReason: "form-submit"`, `final: null`, `catalogVersion` 1.14.0 |
| `POST /v1/check` con `follow: true` y el mismo enlace | ✅ `incomplete`, `final: null`, `formAction: "https://www.reddit.com/login/"`, `formDomain: "reddit.com"` |
| `POST /v1/reputation` con el mismo enlace | ✅ `chain.state: "incomplete"`; la dirección del formulario, buscada en TweetFeed como último elemento de `hops` |
| La web, `/es/`, `/en/` y `/de/`, páginas de Redirect Inspector y Smart Check | ✅ llevan los textos `inspect.form-submit` y `check.reason.chain-form-submit` |

## Las condiciones del servicio (2026-12-21)

Publicadas con `production` en `3d9bbb1` (009/T047g); solo la web, la API no cambia.

| Comprobación | Resultado |
|---|---|
| `/es/terms/`, `/en/terms/`, `/de/terms/` | ✅ 200, trece secciones, `lang` `es`, `en` y `de-CH`, «en vigor desde el 21 de diciembre de 2026» |
| Enlace del pie en `/es/`, `/en/` y `/de/` | ✅ |
| Marcas del borrador y «ß» en la página alemana | ✅ ninguna |
| Cabeceras (HSTS, CSP) | ✅ las de siempre |
| Correo de contacto | ❌ → ✅ Cloudflare lo ocultaba: _Email Address Obfuscation_, activada por defecto, cambiaba las tres apariciones por enlaces a `/cdn-cgi/l/email-protection` e inyectaba `email-decode.min.js`, que la CSP deja pasar por ser del mismo origen; sin JavaScript no se veía. Se apagó desde _Security → Settings_ y al momento las tres páginas dan tres `mailto:` cada una, sin `/cdn-cgi` |
| URL de las condiciones en los datos públicos de la cuenta real de Stripe (T047h) | ✅ guardada |
| «Pasar al plan de pago» en `/es/account/`, con una cuenta real | ✅ abre el Checkout real con la casilla de las condiciones (lo comprobó la persona; se salió sin pagar). Los pagos quedan abiertos |

## Correo de las cuentas (2026-12-16)

Scaleway Transactional Email, región `fr-par`, con los pasos de `infrastructure/README.md`,
"Correo de las cuentas". Desde hoy, `SMTP_URL` del VPS ya no apunta a Mailpit.

| Comprobación | Resultado |
|---|---|
| Dominio `mail.urlpocketknife.com` en Scaleway, con `SPF`, `DKIM`, `DMARC` y `MX` creados en Cloudflare en «solo DNS» | ✅ Scaleway los da por verificados con **Check status** |
| Los registros, vistos desde fuera de Scaleway | ✅ `TXT` `v=spf1 include:_spf.tem.scaleway.com -all`, `MX` `10 blackhole.tem.scaleway.com.` y `_dmarc.mail` `v=DMARC1; p=none`. El `DKIM` no se consultó aquí |
| El correo del ápex | ✅ intactos los dos `MX` de Porkbun y su `TXT` del SPF |
| Clave de API de una _application_ propia, `urlpocketknife-smtp`, con Transactional Email solo sobre el proyecto del dominio | ✅ |
| Salida del contenedor de la API a `smtp.tem.scaleway.com:587` | ✅ `ok`, sin reglas nuevas en el cortafuegos de Hetzner |
| `SMTP_URL` con el Project ID y la secret key, en el 587; `MAIL_FROM` de `.env.example` | ✅ |
| Código pedido en `/es/account/sign-in/` con la dirección de la persona | ✅ llegó y la persona entró en la cuenta |
| Dónde cayó el correo | ✅ en la bandeja principal, no en spam |
| `infrastructure/check-selfhosted.sh` tras el cambio (2026-12-17) | ✅ `Todo correcto.`: 17 reglas, contador de `DROP` 96 → 99 → 102, copia de las últimas 26 horas y registros sin IPs, URLs ni datos de la petición |

No se comunicó aquí: el resultado de SPF, DKIM y DMARC en la cabecera del correo y si Mailpit quedó
parado (`up -d` lo arranca de nuevo; no estorba). La fila de Scaleway en `docs/privacidad.md` se
cerró el 2026-12-17 con su política de Transactional Email.

## Copias de seguridad

| Qué | Estado |
|---|---|
| Certificado de las copias, creado fuera del servidor; al VPS va solo el `.pem` | ✅ 2026-12-01 RSA 4096, `/CN=urlkit-backup`, 36500 días; la clave privada y su contraseña no salen del equipo de la persona |
| `BACKUP_DIR` y `BACKUP_CERT` en `.env`, directorio `700` fuera del repositorio | ✅ 2026-12-01 |
| Primera copia a mano con `infrastructure/backup.sh` | ✅ 2026-12-01 `urlkit-2026-12-02T001840Z.dump.cms`, 28 281 bytes, permisos 600 |
| **La clave privada real descifra una copia real**, fuera del servidor | ✅ 2026-12-01 `openssl cms -decrypt` en el equipo de la persona: 27 564 bytes, sin error. No lo cubre ninguna comprobación automática, porque `check-backup.sh` usa una clave efímera |
| Cron diario del usuario que puede usar Docker | ✅ 2026-12-01 `17 3 * * *` |
| `REQUIRE_BACKUP=1 infrastructure/check-selfhosted.sh` en verde, con copia de las últimas 26 horas | ✅ 2026-12-01 `✓ hay una copia de las últimas 26 horas`; contador de `DROP` 6 → 9 y 9 → 12 |
| `infrastructure/check-backup.sh` en verde (cifrado, descifrado, restauración, retención y fallos) | ✅ 2026-12-01 |

`check-backup.sh`, ejecutado **en el VPS**, terminó con `Todo correcto.` y código 0: copia con permisos 600 y sin datos en
claro; el plazo borra la de 30 días y conserva la de 28 sin tocar otros ficheros; la restauración se
descifra con la clave privada, lleva el historial, **no lleva datos de los lotes** y deja
`kysely_migration` con sus 5 filas y el resto de tablas igual; y los cuatro fallos se comportan
(copia alterada que no descifra, volcado a medias que no deja copia parcial pero sí borra las
vencidas, y rechazo de un certificado que contiene su clave privada). Usa una clave de usar y tirar,
así que **no sustituye** al certificado real ni a la copia diaria: esas siguen pendientes.

Fuera de T111, y por decidir: el **destino externo** de las copias (borrado a los 30 días como mucho
y su fila en `docs/privacidad.md`), el **dominio** y el **proveedor de correo**. Mientras no haya
dominio, T112 no puede empezar: el build de Pages fija `PUBLIC_API_URL`.
