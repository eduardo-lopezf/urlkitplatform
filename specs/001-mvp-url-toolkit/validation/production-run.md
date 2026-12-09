# Escenarios contra producción (T113)

T113 pide los escenarios de `specs/001-mvp-url-toolkit/quickstart.md` y los 1–15 y las
comprobaciones de privacidad de `specs/002-v2-network-analysis/quickstart.md`, contra el despliegue.
Se hizo en dos tandas: la del 2026-12-02 y siguientes, **por API**, cuando la web aún no estaba
publicada (el nombre del dominio no cambia el comportamiento de la API), y la del 2026-12-07, **por
el navegador contra la web publicada** (ver "La web publicada"). De ahí salió un hallazgo, la baliza
de analítica que Cloudflare inyectaba en el ápex, apagado y comprobado el 2026-12-08.

**Fecha**: 2026-12-02 · **API**: el VPS (Hetzner CPX22, perfil `selfhosted`, detrás de Caddy), por
el dominio provisional de `sslip.io` · **Desde**: la máquina de desarrollo, por internet.

## Hecho

| Qué | Resultado |
|---|---|
| SC-001, tiempos de las cinco herramientas de la v2 | ✅ 50 muestras (10 por herramienta), 100 % por debajo del objetivo, 0 errores y 0 cortes por cuota. Tabla completa en `specs/002-v2-network-analysis/validation/reference-sets.md`, "Medición en producción" (cierra 002/T098a) |
| Escenario 1 (001): Smart Cleaner quita `utm_source` | ✅ `POST /v1/clean` devuelve `https://ejemplo.com/`, `changed: true`, regla `tracking.utm` y `catalogVersion` 1.4.0 |
| Escenario 5 (001): acortador de 2 saltos | ✅ `POST /v1/inspect` de `http://youtu.be/…`: 3 saltos (301 → 303 → 200), `stopReason: final`, destino en `youtube.com/watch` |
| Escenario 6 (001): destinos privados bloqueados | ✅ `169.254.169.254` y `localtest.me` (que resuelve a `127.0.0.1`): `stopReason: blocked`, `inspect.blocked.private-address`, `durationMs: 0` — **no se intentó la conexión**. Con egress-guard activo, que es lo que nunca se había probado |
| El certificado del dominio se valida desde fuera | ✅ todo lo anterior, sin `curl -k` |

### Escenarios de la v2, por API (2026-12-02, 03:10–03:25 UTC)

Ejecutados con una clave de API creada para esto (`org create --name Validation --plan organization`
y `key create`, con la CLI dentro del contenedor), porque la cuota anónima de 10 por hora la había
agotado la medición de SC-001. La clave respondió con `ratelimit-limit: 100`, así que **esta es
también la primera prueba en producción de la 003**: la CLI en el contenedor, la organización en
PostgreSQL y la clave autenticando.

| # | Escenario | Resultado |
|---|---|---|
| 1 | Headers de `example.com` | ✅ `status` 200, 10 cabeceras, 6 entradas de seguridad, `catalogVersion` 1.4.0 |
| 2 | Headers de un acortador con 2 redirecciones | ✅ `hops: 2`, `stopReason: final`, destino en `youtube.com/watch` |
| 3 | Página que pone dos cookies | ✅ dos `Set-Cookie` con valor `<omitido>`; atributos por cookie y hallazgos (`headers.cookie.not-secure`, `not-httponly`) solo en la que los merece. **Los valores de las cookies no salen en la respuesta**, solo los nombres |
| 4 | `http://127.0.0.1:8080/` y un nombre que resuelve a loopback | ✅ ambos `stopReason: blocked` con `inspect.blocked.private-address`, sin cabeceras ni cookies |
| 5 | El 11.º análisis de la hora muestra el límite | ✅ **anónimo**: 429 `quota.exceeded`, `ratelimit-remaining: 0` y `retry-after: 2087`, que cae justo en el cambio de hora (ventana fija). `inspect` y `clean` siguen a 200: las cuotas son por herramienta |
| 6 | Metadata con Open Graph completo | ✅ orígenes `basic`, `openGraph`, `twitter`, `links`, `lang`; `effective.title.from` e `image.from` = `openGraph` |
| 7 | Metadata de un PDF | ✅ aviso `metadata.not-html` con `params.type` = `application/pdf` |
| 8 | TLS de los cuatro hosts de `badssl.com` | ✅ `tls.expired`, `tls.self-signed`, `tls.name-mismatch` y `tls.incomplete-chain`, cada uno con su cadena recibida (3, 1, 4 y 1 certificados) |
| 9 | TLS de un host válido | ✅ `trust: trusted`, `TLSv1.3`, `transparency: embedded`, y `daysRemaining` (31) con `validFrom`/`validTo` en cada certificado de `chain` |
| 10 | DNS de `https://www.example.com/x` | ✅ consulta `www.example.com` y ofrece `alternative: example.com` con `kind: registrable`; registros por tipo con TTL |
| 11 | DNSSEC roto y sin firmar | ✅ `dnssec-failed.org` → `bogus`; `github.com` y `neverssl.com` → `unsigned` (`dig +dnssec` confirma 0 RRSIG). Resolutor indicado (`cloudflare`) |
| 12 | Nombre inexistente y `localhost` | ✅ `nxdomain` con un nombre bajo `wikipedia.org`; `localhost` rechazado con `dns.special-use` (ver el hallazgo de abajo) |
| 13 | Security de un sitio sin HSTS | ✅ hallazgos ordenados por gravedad (dos `medium`, luego `low`), cada uno con su `tool`; `scope.notChecked` = `["reputation", "content"]`; **ningún veredicto ni nota** |

En el 13, `parts` quedó `{explain, redirects, headers, dns: complete, tls: skipped, reputation:
skipped}`. `reputation` sale `skipped` porque `REPUTATION_SOURCES` está vacía en el servidor, que es
el comportamiento documentado: sin fuentes, la reputación está desactivada y Security la da por no
comprobada.

### Hallazgo: la expectativa del escenario 12 está obsoleta

El quickstart de la v2 esperaba `outcome: nxdomain` para `no-existe-${aleatorio}.example.org`. Ese
nombre responde **NOERROR sin registros** (NODATA), no NXDOMAIN, y `dig` da exactamente lo mismo que
la API: la herramienta devolvió `outcome: exists` con todos los tipos en `state: empty`, que es la
respuesta correcta a lo que el DNS dice. Con un nombre que sí da NXDOMAIN, el resultado es
`nxdomain`.

No es un defecto del producto, sino un objetivo de prueba que dejó de servir, y **ya se sabía**: la
misma trampa aparece en SC-006 (`validation/reference-sets.md`), donde se explica que algunos
autoritativos firmados contestan `NOERROR` a propósito («black lies») y el caso se cambió por un
`.com` inexistente, que es lo que usa `apps/api/scripts/reference-sets.json`. Lo que faltaba era
arrastrar esa corrección al quickstart, hecho en el escenario 12.

## Cierre de esta tanda (2026-12-02)

Con el Caddyfile y el script corregidos ya publicados en `production` y desplegados,
`infrastructure/check-selfhosted.sh` volvió a pasar entera en el servidor. Esa ejecución es la
primera en la que el repaso de los logs **podía fallar**, porque su prueba de redirección ya lleva
ruta y consulta. La clave de API creada para la validación quedó **revocada**.

## Comprobaciones de privacidad sobre los logs del servidor

`docker compose logs api batch-worker caddy --since 45m`, buscando los dominios, rutas y consultas
de todo lo anterior y cualquier IP.

| Comprobación | Resultado |
|---|---|
| Logs de `api` y `batch-worker` | ✅ **ninguna coincidencia**: ni una URL, ruta, consulta, cabecera, valor de cookie ni IP de cliente, tras las decenas de análisis de esta tanda |
| Log de acceso del sitio de la API | ✅ no existe: el bloque del sitio tiene `log { output discard }` |
| Log del servidor de redirección del puerto 80 | ❌ **hallazgo**, corregido abajo |

### Hallazgo: la URI volvía al log por la cabecera `Location`

El servidor que redirige HTTP→HTTPS **es un servidor aparte**, generado por Caddy, y no está
cubierto por el `log { output discard }` del bloque del sitio: registra por el `log default`. Ahí el
filtro borraba `request`, así que no aparecían ni la IP del cliente ni el campo `uri`, pero
`resp_headers` es un campo distinto y en una redirección lleva `Location` con **la ruta y la consulta
completas de la petición original**. En los logs se vio con una petición de rastreo:
`Location: https://<ip>/cgi-bin/luci/;stok=/locale?form=country&operation=write&country=$(wget …)`.

Con un visitante real eso habría sido su ruta y su consulta, contra el Principio V. Corregido en
`infrastructure/caddy/Caddyfile` añadiendo `resp_headers delete` al filtro global.

**Comprobado**: con la configuración corregida cargada, una petición a `http://<servidor>/ruta?marca`
no deja ninguna coincidencia en los logs de Caddy. Reproducido además en local con la misma imagen
(`caddy:2-alpine`), con un `Host` que coincide con el sitio y con uno que no: el log sale limpio en
los dos casos.

Cuidado al medir esto. La primera comprobación en el servidor dio un falso positivo: se reutilizó el
mismo marcador que en la prueba anterior a la recarga y `docker compose logs --since 1m` es relativo
al momento de ejecutarlo, así que contó la línea vieja. **Cada prueba necesita un marcador nuevo**,
por ejemplo con `date +%s`.

### Hallazgo: la comprobación daba el log por bueno con la fuga delante

`check-selfhosted.sh` pasó su repaso de los logs (`✓ sin IPs, URLs ni datos de la petición`) en la
misma ejecución en la que la URI estaba filtrándose. La causa: su prueba de redirección pedía
`http://$API_DOMAIN/`, sin ruta ni consulta, así que el `Location` de esa respuesta no contenía nada
que buscar. La comprobación existía, pero no ejercitaba el caso.

Corregido pidiendo `http://$API_DOMAIN/probando?utm_source=x`: `utm_source` ya era una de las agujas
del repaso de logs, así que si el `Location` vuelve a llegar al log, la comprobación falla. El
comentario que acompaña al cambio explica por qué la ruta y la consulta no son adorno, para que nadie
las quite al "simplificar". Como `egress-linux` ejecuta este mismo script, la regresión queda cubierta
también en CI.

### Nota: un bind mount no recarga Caddy

`docker compose --profile selfhosted up -d --build` dejó el contenedor de Caddy como `Running`, no
`Recreated`: el Caddyfile es un *bind mount* y nada del contenedor cambió, así que Compose no lo
recreó y Caddy, que no vigila el fichero, siguió con la configuración anterior en memoria. Tras
cambiar el Caddyfile hace falta `docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile`
(en caliente, conserva los certificados) o `docker compose restart caddy`.

### Residuo conocido, sin corregir

Durante la emisión del certificado, Caddy registra `served key authentication` con un campo `remote`
que lleva la IP de cada validador de Let's Encrypt (siete líneas). Son IPs de la infraestructura de
Let's Encrypt, no de visitantes, y solo aparecen al emitir o renovar. Queda anotado como decisión
consciente, no como descuido.

### Nota de operación

A la media hora de abrir el 80 y el 443 ya había peticiones de rastreo automático buscando
vulnerabilidades de routers (`/cgi-bin/luci/…`). Caddy las responde con un 308 y no llegan a la API;
es ruido de fondo esperable en cualquier IP pública, pero conviene saber que está ahí desde el primer
día.

## La v3 contra el despliegue (2026-12-03)

Fuera de T113, que solo cubre los quickstarts de la 001 y la 002: las cuentas (006), el historial
(007), los informes (008) y los lotes (005) nunca se habían ejecutado contra el servidor. Se podía
hacer sin dominio y sin proveedor de correo, porque Mailpit corre en el servidor y atrapa los
códigos. Cuenta de prueba `validacion@example.invalid`, borrada al terminar.

| Qué | Resultado |
|---|---|
| `POST /v1/account/sign-in` | ✅ 202 con `challengeId` y `expiresAt`, y cabeceras `ratelimit-*` del grupo `account` |
| El correo sale y llega a Mailpit | ✅ asunto y cuerpo en español, con el código de 6 cifras y el enlace. **El enlace apunta a `http://localhost:4321`**, que es el `WEB_ORIGIN` de hoy: no servirá hasta que la web esté desplegada con su origen real |
| Código equivocado | ✅ 400 `account.code-invalid` con `message.params.attemptsLeft: 4` |
| `POST /v1/account/verify` | ✅ 200 con sesión `uks_…` (60 caracteres). **Cuenta y organización creadas**, plan `trial`, y los límites del plan en la respuesta |
| `POST /v1/account/keys` | ✅ 201 con la clave completa una sola vez |
| `POST /v1/account/history` | ✅ 201 con el resumen; `domain` y `primaryUrl` derivados de la entrada |
| `GET /v1/account/history/report?format=csv&lang=es` | ✅ 200, `text/csv; charset=utf-8; header=present` con BOM, `Cache-Control: no-store`, nombre `urlkit-history-report-<fecha>.csv` y 18 columnas |
| `…&format=html` | ✅ 200 con `Content-Security-Policy: sandbox; default-src 'none'; style-src 'unsafe-inline'` |
| `POST /v1/batches` con clave | ✅ 202 `queued`, y `batch-worker` lo dejó `completed` 2/2 sin errores en segundos |
| `GET /v1/batches/{id}/report` | ✅ 200, nombre `urlkit-batch-<id>-report.csv`, una fila por entrada |
| El informe no alarga el plazo del lote (008, FR-004) | ✅ `expiresAt` idéntico antes y después |
| Separación de credenciales | ✅ una clave `uk_` en el informe del historial da 401 (006, FR-032), y una sesión `uks_` en el informe del lote también |
| `DELETE /v1/account` con confirmación que no coincide | ✅ 400 `account.confirm-mismatch`, sin borrar |
| `DELETE /v1/account` correcto | ✅ 204, y la sesión pasa a 401 en la petición siguiente |

Con esto, las cuatro partes de la v3 con persistencia quedan ejercitadas en producción: las
migraciones aplicadas al arrancar, PostgreSQL guardando organizaciones, cuentas, claves, historial y
lotes, y `batch-worker` tomando trabajo de la cola. Antes solo sabíamos que arrancaban.

Dos cosas que conviene saber:

- El contrato de la 008 pone `URLkit-Report-Format: 1.0.0` en su apartado «Comunes», y el servidor
  envía **1.1.0**. No es un defecto: añadir una columna es MINOR, así que el ejemplo del contrato se
  quedó atrás.
- `lang` es **obligatorio** en el informe del historial. Pedirlo sin él devuelve `400
  request.invalid`, que es correcto.

## El perfil `monitoring` (2026-12-03)

Primera vez que se levanta en el VPS: `docker compose --profile selfhosted --profile monitoring up
-d`. Los dos contenedores arrancan y siguen en marcha. Prometheus carga
`/etc/prometheus/prometheus.yml`, levanta su TSDB y escucha en `0.0.0.0:9090` dentro del contenedor;
desde dentro, el objetivo `urlkit-api` sale `health: up`, `lastError` vacío, raspado en ~0,19 s.

**Las métricas no llevan nada de la petición.** `curl localhost:8787/internal/metrics` filtrado por
dominios de ejemplo, `utm_`, `wikipedia` y cualquier IPv4 devuelve `0`. Lo que expone son
`tool_runs_total{tool,outcome}`, `errors_total{tool,code}` e histogramas de duración: recuentos por
herramienta y resultado, sin dominio, ruta, IP ni cuenta. Principio V se cumple.

### Hallazgo: los puertos publicados de Prometheus y del colector no existían

`ss -ltnp | grep -E '9090|4318'` no devolvía nada y el `curl` al 9090 moría con error 7, aunque los
dos contenedores estaban `Up`. La columna `PORTS` de `docker compose ps` lo delata: dice `9090/tcp`
y `4317-4318/tcp`, sin ningún `127.0.0.1:…->`.

La causa no es el servidor. Los dos servicios estaban solo en la red `internal`, declarada
`internal: true`, y **Docker descarta en silencio la publicación de un puerto cuando el contenedor
no está en ninguna otra red**. Reproducido en local con el mismo Compose: contenedor `Up`, `curl`
con error 7 y `docker inspect --format '{{json .NetworkSettings.Ports}}'` devolviendo
`{"9090/tcp":[]}`, lista de bindings vacía. Valkey y PostgreSQL publican bien porque están en
`[default, internal]`.

Así que `ports: ['127.0.0.1:9090:9090']` y `ports: ['127.0.0.1:4318:4318']` nunca hicieron nada, y
no se había notado porque el perfil no se había levantado jamás. Se quitaron las dos líneas, con un
comentario que dice por qué, y `infrastructure/README.md` ya no afirma que Prometheus y el colector
publiquen puerto; documenta en su lugar la consulta por `docker compose exec`.

Darles la red `default` publicaría el puerto, pero también una ruta de salida que no necesitan
—Prometheus solo raspa `api:8787` por `internal`—, así que eso es una decisión del plan
(Principio VII) y no se tomó aquí.

### El colector OTel no recibe nada, a propósito

Arranca y se queda esperando: la API solo le manda trazas si `OTEL_EXPORTER_OTLP_ENDPOINT` tiene
valor, y en producción va vacía. `docs/privacidad.md` dice que activar esa variable o `SENTRY_DSN`
«exige añadir antes su fila a esta tabla». Apuntar la API al colector local no sacaría nada del
servidor, así que la frase sobre que las trazas «no salen del servidor» seguiría siendo cierta; pero
leída al pie de la letra pedía la fila igual. **Decidido el 2026-12-05**: se precisó la frase. La
tabla exige fila por cada destino ajeno, así que apuntar OTLP a un servicio de terceros la necesita
y apuntarlo al colector del propio servidor no, porque no añade ningún destino. Dicho igual en
`CLAUDE.md`. Activar el colector sigue siendo opcional; nadie lo pide.

Una condición para ese día: `check-selfhosted.sh` construye sus llamadas con `docker compose
--profile selfhosted`, así que su revisión de logs **no lee los contenedores de `monitoring`**. Hoy
da igual, porque el colector no recibe nada y Prometheus solo registra su arranque. Pero el colector
exporta con `debug`, es decir, escribe cada traza en su propio log de contenedor, el único que la
comprobación no mira. El filtro de atributos borra URLs e IPs antes de llegar ahí, así que no es una
fuga; es que la red de seguridad no cubre ese cable. Si se activa OTLP, hay que extender la
comprobación al mismo tiempo.

## El escenario 14 de la v2 no es un pendiente (2026-12-03)

No se puede ejecutar contra ninguna API en marcha, ni en producción ni en local: los resolutores DoH
son fijos en `apps/api/src/probes/dns/doh.ts` (`DEFAULT_RESOLVERS`) y no hay variable de entorno que
los sustituya; solo se inyectan por parámetro, dentro del proceso.

Y ya está cubierto por una prueba automática que corre en CI:
`apps/api/tests/integration/security.test.ts` apunta el resolutor a un puerto cerrado y exige
`dns: { state: 'incomplete', reason: { code: 'dns.unavailable' } }` con `explain`, `redirects` y
`headers` en `complete`. Ejecutada el 2026-12-03: 3 pruebas en verde. El escenario manual no añade
nada, así que se da por cubierto y sale de la lista de pendientes.

## URL Reputation contra el despliegue (2026-12-03)

Las métricas lo delataron: `tool_runs_total` tiene `clean`, `inspect`, `headers`, `metadata`, `tls`,
`dns` y `security`, y **no tiene `reputation`**. La undécima herramienta nunca se había ejecutado en
el VPS. El texto de T113 nombra los quickstarts de la 001 y la 002 porque se redactó antes de que
existiera la 010, así que el hueco no estaba en ninguna lista.

### Apagada se comporta como manda la spec

Con `REPUTATION_SOURCES` vacía, que es el estado de hoy, es el escenario 6 del quickstart de la 010:

| Qué | Resultado |
|---|---|
| `POST /v1/reputation?lang=es` con una URL cualquiera | `503 reputation.disabled`, con el texto en español |
| `POST /v1/security` | `parts.reputation: { state: 'skipped', reason: { code: 'reputation.disabled' } }` |
| El alcance de esa misma respuesta | `scope.notChecked: ['reputation', 'content']`; `checked` sin reputación |

Una lista no consultada no cuenta como «no listado», que es lo que la 010 exige.

### Lo que esto deja abierto

`docs/privacidad.md:67` afirma en presente que «nuestro servidor descarga las listas enteras cada
cierto tiempo (hoy, TweetFeed cada 30 minutos)». En el despliegue **eso no ocurre**, porque la
variable va vacía. Es el mismo tipo de afirmación adelantada que el comentario de Mailpit y el log
de Caddy. Se arregla activando las listas, no reescribiendo la frase, porque la frase describe el
producto que se quiere.

Activarlas no depende de ninguna decisión previa, al contrario que OTLP: la fila de TweetFeed ya está
en la tabla de privacidad, el catálogo se validó el 2026-11-27 (`specs/010-url-reputation/validation/sources.md`)
y `infrastructure/README.md` documenta la variable. Falta solo ponerla en el `.env` del servidor y
reiniciar la API y `batch-worker`.

### Con las listas activas (2026-12-03)

`REPUTATION_SOURCES=tweetfeed` en el `.env` del servidor y `up -d api batch-worker`. La primera
descarga queda en el log tal como promete `infrastructure/README.md`, con fuente, resultado,
recuento y duración, y sin una sola URL:

```
{"level":"info","event":"reputation.refresh","source":"tweetfeed","outcome":"loaded","durationMs":299,"entries":3217}
```

Entrada de prueba: `https://thymeconcert.live/`, de la lista pública, elegida entre las que **no
tienen registro `A` ni `NS`**. Un dominio muerto no se puede visitar ni por accidente, y sirve igual
porque la búsqueda es local. `catalogVersion` 1.4.0, `dataAsOf` 2026-12-04T00:00:03Z.

| # | Entrada | Resultado |
|---|---|---|
| 1 | `https://thymeconcert.live/` | Salto 0 `listed`, `match: "url"`, `category: phishing`; hallazgo `reputation.listed.url` de gravedad alta; `chain.stopReason: blocked` con `inspect.blocked.unresolvable` |
| 4 | `http://THYMECONCERT.LIVE/#algo` | Idéntico al 1: normaliza mayúsculas del host, fragmento y esquema |
| 3 | `https://example.com/` | Ningún salto `listed`, `summary: reputation.not-listed`, `scope.consulted: ['tweetfeed']` |
| 7 | `http://127.0.0.1/` | `chain.reason: inspect.blocked.private-address`, `hops: []`. **Ver el hallazgo de abajo** |
| 10 | `POST /v1/security` con la URL del 1 | `parts.reputation: complete` y `scope.checked` con `reputation`; hallazgo `reputation.listed.url` primero, por gravedad |

El 10 es la mejor prueba de que la búsqueda es local: el host no resuelve, así que `redirects`,
`headers`, `tls` y `dns` salen `skipped` por `inspect.blocked.unresolvable`, y reputación sale
`complete` de todos modos. `scope.notChecked` se queda solo con `content`.

### Hallazgo: un destino bloqueado se resume como «no listado»

Con `http://127.0.0.1/`, el bloqueo es correcto (`hops: []`, nada consultado), pero la respuesta
trae `summary: { code: 'reputation.not-listed', params: { sources: 1 } }`, cuyo texto afirma que el
enlace no está en las listas. **No se buscó nada**: no hubo ningún salto que buscar.

La condición está en `packages/core/src/tools/reputation/check.ts`: `consulted.length > 0 &&
!anyListed`. `consulted` cuenta las **fuentes cargadas**, no los saltos consultados, así que con
cero saltos sigue siendo 1. Choca con el principio de la 010, «una lista no consultada nunca cuenta
como no listado»: aquí la lista estaba cargada, pero sobre esta URL no se consultó.

No está cubierto por ninguna prueba. Las dos del caso bloqueado
(`packages/core/tests/unit/reputation/tool.test.ts`) dejan siempre un salto vivo: una bloquea el
segundo salto, la otra comprueba que un host que ya no resuelve se busca igual. El caso del
**primer** destino bloqueado no lo prueba nadie, y el contrato
(`specs/010-url-reputation/contracts/api-reputation.md`) no dice qué debe valer `summary` en ese
caso, así que el código no contradice nada escrito.

**Arreglado el 2026-12-03.** Prueba primero: «gives no summary when no hop was looked up, even with
a source loaded» en `packages/core/tests/unit/reputation/check.test.ts`, comprobada en rojo
(devolvía `reputation.not-listed` con `sources: 1`). Luego la condición de `check.ts` pasó a
`consulted.length > 0 && result.length > 0 && !anyListed`, y el contrato dice ahora qué vale
`summary` sin saltos. Puertas en verde: 2341 pruebas, `typecheck` y `lint`.

Ningún resultado de los de arriba cambia: con `hops` vacío solo desaparece el `summary`, y el
escenario 3 (`example.com`, un salto consultado) lo mantiene.

**Verificado en el despliegue el 2026-12-05**, tras publicar por `production` y reconstruir la
imagen (el arreglo va compilado dentro, así que hace falta `up -d --build`):

| Entrada | Resultado |
|---|---|
| `http://127.0.0.1/` | `summary: null` y `hops: []`, con `chain.reason: inspect.blocked.private-address`. Antes daba `reputation.not-listed` |
| `http://uspsfund.online` | `listed`, `match: "url"`, `category: phishing`, hallazgo `reputation.listed.url` de gravedad alta |
| `https://example.com/` | `reputation.not-listed` con `scope.consulted: ['tweetfeed']` |

`REQUIRE_BACKUP=1 infrastructure/check-selfhosted.sh` siguió entero en verde, aunque conviene saber
que esa comprobación **no distingue** si el arreglo está desplegado: no toca reputación.

De paso quedó probado lo que la primera tanda no probó: `dataAsOf` salió `2026-12-05T15:30:03Z` con
`stale: false`, es decir, el refresco periódico de 30 minutos funciona por su cuenta, no solo la
carga del arranque.

### Cuidado al repetir esto: la entrada de prueba caduca

La fuente es `https://api.tweetfeed.live/v1/month/url`, una **ventana móvil de un mes**. El
2026-12-05, `https://thymeconcert.live/` —la entrada usada el 2026-12-03, fechada el 2026-11-04—
devolvía ya `not-listed` sin hallazgos, porque la ventana empezaba el 2026-11-05 y había salido de
la lista. No es una regresión: el producto refleja la lista que hay. Quien repita estos escenarios
tiene que **sacar una entrada nueva de la lista del día**, y conviene seguir eligiendo una sin
registro `A` ni `NS` para que el servidor no pueda conectarse a nada.

## Defecto: la undécima herramienta no cabía en la base de datos (2026-12-05)

Al intentar el escenario 11 de la 010 —un lote con tres entradas de reputación— el despliegue
respondió `503 batch.unavailable`, que es la rama de «el almacén no responde». No lo era.

Descartando alternativas antes de tocar nada: `GET /v1/batches` leyó bien (`{"batches":[]}`), un
lote de `clean` se creó con `202`, y un `tool` inventado dio `400 request.invalid` mientras
`reputation` daba 503. Ni base de datos, ni autenticación, ni contrato.

La causa: `apps/api/src/db/migrations/0002-batches.ts` y `0004-history.ts` fijan cada una un `CHECK`
sobre su columna `tool` con **las diez** herramientas, en lista literal. La 010 añadió la undécima y
no añadió la migración que amplía esas restricciones. PostgreSQL lo confirma por el nombre:
`batches_tool_check` y `history_entries_tool_check`.

Dos efectos, y el segundo no se había visto:

1. **Ningún lote de reputación se puede crear.** El `INSERT` viola el `CHECK` y la ruta traduce la
   excepción a 503.
2. **Guardar un resultado de URL Reputation en el historial falla igual**, por la restricción
   gemela. Es cara al usuario: el botón «Guardar en el historial» bajo la undécima herramienta.

### Por qué ninguna prueba lo vio

`apps/api/tests/contract/batches.test.ts` **sí** crea un lote de reputación y exige 202, pero corre
contra un almacén en memoria, donde no hay `CHECK`. Y la prueba de esquema contra PostgreSQL real
(`apps/api/tests/integration/db.test.ts`) llevaba la lista de diez herramientas **copiada a mano**,
igual que la migración: dos copias de la misma lista, ninguna derivada del registro, y las dos se
quedaron atrás juntas.

### Arreglo

Pruebas primero, comprobadas en rojo contra un PostgreSQL real (las dos inserciones fallaban con el
nombre de la restricción). Las dos pruebas recorren ahora `TOOL_IDS` de `packages/core`, no una
copia, así que una herramienta nueva romperá la prueba hasta que se añada su migración.

Después, la migración `0006-reputation-tool.ts`: amplía las dos restricciones a once herramientas.
Las migraciones aplicadas no se editan, por eso es una nueva. Su lista sigue siendo literal a
propósito —una migración aplicada no puede cambiar de significado porque el código añada una
herramienta—, y lo que mantiene el esquema y el registro en paso es la prueba. Su `down` vuelve a
las diez y **falla si ya hay filas de `reputation`**, que es lo correcto: revertir las invalidaría.
Hay una prueba nueva del rollback de 0006 que comprueba que las dos restricciones vuelven a no
mencionar `reputation`.

Puertas con PostgreSQL y Valkey reales: 2439 pruebas, `typecheck` y `lint` en verde. En la primera
ejecución completa falló un fichero que el resumen cortó y no se pudo identificar; en dos
ejecuciones posteriores pasa todo. La causa probable es que varias suites de base de datos crean y
borran su propia base en paralelo sobre un único PostgreSQL de pruebas; en CI cada una tiene su
servicio. Queda dicho, no resuelto.

**El despliegue sigue roto hasta publicar esto**, y con él los escenarios 11 y 12 de la 010.

## El SDK contra el despliegue (2026-12-05)

`packages/sdk` nunca se había apuntado a producción: su prueba (`apps/api/tests/sdk/`) usa una API
local con `fetch` sustituido. Ejercido con una clave de organización:

| Qué | Resultado |
|---|---|
| Versión del contrato | `CONTRACT_VERSION` del SDK y `info.version` de `/v1/openapi.json` del despliegue, **1.9.1 las dos** |
| Operaciones declaradas | Las once, `checkReputation` incluida |
| `cleanUrl` | `https://ejemplo.com/?id=1`; `rateLimit` leído, límite 6000 |
| `checkReputation` | `reputation.not-listed` con `scope.consulted: ['tweetfeed']`; `rateLimit` límite 100, el del plan `organization` |
| Error tipado | `javascript:alert(1)` lanza `UrlkitApiError` con `status: 400` y `code: url.unsupported-scheme` |

Nota de método: el primer intento usó `no-es-una-url` esperando un error, y la API devolvió 200. No
era un fallo del SDK: esa entrada no es inválida para la API, que asume el esquema
(`input.scheme-assumed` es un código del contrato). Un esquema rechazado sí lo es.

## Escenarios 11 y 12 de la 010, tras publicar la migración (2026-12-05)

Primero hubo que descubrir que publicar no basta. Con el commit ya en `production` y en el disco del
servidor, el lote seguía dando 503, y la base de datos lo explicó: `batches_tool_check` seguía con
diez herramientas. La causa: `docker compose exec api ls apps/api/src/db/migrations/` mostraba
**cinco** ficheros mientras el disco tenía seis. `migrate.ts` importa la lista de migraciones de
forma estática, así que va compilada dentro de la imagen y un `git pull` sin `--build` deja la API
corriendo con el código viejo. Tras reconstruir, `kysely_migration` registró
`0006-reputation-tool` a las 18:28:03Z y las dos restricciones pasaron a once herramientas.

Lección de método: el comando que se usó primero para comprobarlo (`logs | grep -iE 'migrat|error'`)
no vale. La API no registra nada al migrar, así que su silencio no distingue «aplicada» de «ni se
enteró». Lo que lo dice es `SELECT name FROM kysely_migration` o la definición de la restricción.

### Escenario 11: lote con tres entradas de reputación

`202` con `counts: {total: 3, pending: 3}`, y `completed` con 3 hechas y 0 errores al primer sondeo.

| Posición | Entrada | Resultado |
|---|---|---|
| 0 | `http://uspsfund.online` | `listed`, hallazgo `reputation.listed.url`, `summary: null` |
| 1 | `https://example.com/` | `not-listed`, `summary: reputation.not-listed` |
| 2 | `http://127.0.0.1/` | `hops: []`, sin hallazgos, `summary: null` |

Los tres con `catalogVersion` 1.4.0, y los mismos resultados que da la API directamente, que es lo
que pide el escenario. La posición 2 confirma además el arreglo del resumen **por la vía del lote**:
`invokeTool()` es el mismo punto de entrada, y se comporta igual.

### Escenario 12, mitad del informe: `GET /v1/batches/{id}/report?format=csv`

| Qué | Resultado |
|---|---|
| Cabeceras | `text/csv; charset=utf-8; header=present`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` |
| Nombre | `urlkit-batch-<id>-report.csv`, como el contrato |
| Versión del formato | `URLkit-Report-Format: 1.1.0` |
| BOM | Presente (`EF BB BF`) |
| Columnas | 18, con las cinco `reputation_*` |
| Fila listada | `reputation_listed: 1`, `reputation_matches_codes: reputation.listed.url`, texto en español |

### Hallazgo: el contrato de los informes no conocía la undécima herramienta

`specs/008-analysis-reports/contracts/api-reports.md` no mencionaba `reputation` **ni una vez**,
decía «el orden fijo de las diez» y su tabla de `ROW_COLUMNS` tenía diez filas, mientras el servidor
emite cinco columnas `reputation_*`. Y las columnas del CSV son contrato público con versión. Eso
cierra además el cabo suelto del 2026-12-02, cuando se anotó que el contrato citaba 1.0.0 y el
servidor enviaba 1.1.0 «sin saber de qué era la subida»: era de estas columnas. Corregido en el
contrato, con su fila y la aclaración de que `reputation_listed` y `reputation_not_consulted` son
recuentos y no veredictos, así que un destino bloqueado sale con los dos a `0` y lo que distingue
ese caso es `reputation_final` vacío.

### Escenario 12, mitad del historial: `GET /v1/account/history/report?format=csv`

Cerrada el mismo día, un rato después. El historial es solo de sesión por diseño (006), así que
esta mitad no vale con una clave: hace falta una cuenta.

Cómo se hizo, que es lo que habrá que repetir si se repite: `account create --email
validacion-t113@example.com --org Validation` con la CLI dentro del contenedor, `POST
/v1/account/sign-in` desde fuera, el código de 6 cifras leído en Mailpit
(`curl -sS localhost:8025/api/v1/message/latest` en el servidor) y `POST /v1/account/verify`, que
devuelve la sesión `uks_…`.

| Paso | Resultado |
|---|---|
| Análisis de una URL listada (`POST /v1/reputation`, con clave) | ✅ `reputation.listed.url` (severidad alta), `summary: null` porque hay coincidencia, `catalogVersion: 1.4.0`, `dataAsOf` del día |
| Guardado (`POST /v1/account/history`, con sesión) | ✅ **201**, con el dominio registrable extraído (`uspsfund.online`) y la URL principal |
| La lista lo ve (`GET /v1/account/history?tool=reputation`) | ✅ `total: 1`, `max: 10000` |
| Informe (`GET …/history/report?format=csv&lang=es&tool=reputation`) | ✅ 200, `content-type: text/csv; charset=utf-8; header=present`, `cache-control: no-store`, `content-disposition: attachment; filename="urlkit-history-report-2026-12-05.csv"`, `urlkit-report-format: 1.1.0`, BOM `efbbbf` |
| El contenido | ✅ 18 columnas, las cinco `reputation_*` con valor: `reputation_listed = 1`, `reputation_not_consulted = 0`, `reputation_matches_codes = reputation.listed.url` y su texto en español. `report_source = history`, `report_selection = tool=reputation` |

Con esto **el escenario 12 queda cerrado por las dos vías**, lote y historial, y las columnas
`reputation_*` quedan ejercidas en producción por los dos generadores de informes.

### De paso: el borrado autoservicio de la 006, comprobado en producción

La limpieza ejerció un camino que no se había probado en el despliegue. `DELETE /v1/account` con la
dirección como confirmación devolvió 204, la sesión pasó a `auth.invalid` en el acto, y la
organización de la cuenta quedó `inactive` con su `deactivated_at`. Lo mismo se ve en la fila de la
cuenta borrada el 3 de diciembre, así que no es casualidad del momento. Antes de eso, `DELETE
/v1/account/history/{id}` devolvió 204 y la lista quedó en `total: 0`: **no queda ninguna URL de
estas pruebas en la base**.

### Cuidado: dos organizaciones, y la clave no muere con la cuenta

La clave de estas tandas (`gvb4zn4qzg6e`) vive en `Validacion-T113`, no en `Validation`, que es la
del 2 de diciembre. Al borrar la cuenta se desactivó `Validation` —la suya— y la clave siguió
respondiendo 200, lo que durante un rato pareció un defecto del borrado. No lo es: una clave muere
con **su** organización, y la caché de 30 s de `apps/api/src/auth/verify.ts` no entra en esto.
Quien repita esto y quiera cerrar la clave tiene que hacerlo aparte, con `key revoke <key-id>` y
`org deactivate <org>`.

### Trampa del dominio provisional: va con puntos

`API_DOMAIN` es `204.168.211.163.sslip.io`, **con puntos**. `sslip.io` resuelve también la forma con
guiones (`204-168-211-163.sslip.io`) y a la misma IP, pero Caddy solo tiene certificado para el
nombre de `API_DOMAIN`, así que esa otra forma corta el saludo TLS con `tlsv1 alert internal error`.
Una dirección equivocada da además un síntoma que invita a diagnosticar mal: el TCP conecta y el
saludo TLS muere, igual que si el proxy estuviera caído. Antes de culpar al despliegue, comprobar el
nombre contra el `.env`.

`WEB_ORIGIN` sigue en `http://localhost:4321`, y por eso el enlace de acceso del correo apunta a
localhost y no sirve desde fuera. Para el código de 6 cifras da igual; el enlace solo se podrá
probar cuando T112 fije el origen de la web.

## Escenario 9 de la 010: la cuota anónima, contra el despliegue (2026-12-05)

Es el único de los cinco que quedaban que no necesita nada que el despliegue no tenga: ni listas de
prueba, ni servidor local, ni la web. Doce peticiones anónimas seguidas a `POST /v1/reputation`
desde la máquina de desarrollo, a partir de las 21:49:53 UTC.

| Qué | Resultado |
|---|---|
| Las diez primeras | ✅ `200`, con `ratelimit-limit: 10` y `ratelimit-remaining` bajando de 9 a 0 |
| La undécima y la duodécima | ✅ `429` con `quota.exceeded` y `retryAfterSeconds: 598`; `ratelimit-remaining: 0` |
| Las demás herramientas, con reputación agotada | ✅ `parse`, `clean`, `inspect`, `headers` y `dns` siguen en `200`, cada una con su propio tramo intacto (600 las de navegador, 10 las de red) |

### De paso: Security Analysis no hereda el agotamiento de reputación

No lo pide ningún escenario, pero con el tramo de reputación a cero `POST /v1/security` siguió
dando `200` con `parts.reputation: { state: "complete" }` y `reputation` en `scope.checked`
(`notChecked: ["content"]`). Es lo que dice el código —un análisis gasta solo el tramo `security`, y
la consulta va por su propio adaptador, nunca por la ruta `/v1/reputation`—, y ahora está
comprobado en producción y no solo leído.

## Los escenarios 5, 8 y 14 de la 010 no son pendientes (2026-12-05)

Ninguno de los tres puede ejecutarse contra el despliegue, y los tres están ya cubiertos. Salen de
la lista por el mismo criterio que el 14 de la v2.

- **5 (lista rota)**: necesita sustituir el fichero de una fuente, y eso solo se puede hacer con
  `REPUTATION_SNAPSHOT_DIR`, que en producción impide arrancar a propósito (R8). Cubierto por
  `apps/api/tests/integration/reputation-refresh.test.ts`, que corre en CI.
- **8 (redirección a una URL listada)**: necesita un servidor local que redirija. Hacerlo con un
  redirector público significaría mandar la URL listada a un tercero, justo lo que la 010 existe
  para no hacer. Cubierto por `apps/api/tests/integration/reputation-chain.test.ts`.
- **14 (la API no arranca)**: es una comprobación de configuración al arrancar, y la imagen fija
  `NODE_ENV=production`, así que el perfil `selfhosted` en local ejerce **el mismo código con el
  mismo entorno** que el VPS. Ya se ejecutó así (`validation/quickstart.md`, escenario 14, con los
  dos mensajes de `config.invalid`). Repetirlo en el VPS solo añadiría un rato de API caída.

Queda solo el **13**, que es de la web y espera a T112.

## La web publicada (2026-12-07)

Con el ápex sirviendo la web (T112), queda la parte que faltaba: todo lo que pasa por el navegador.
Ejecutado desde el navegador integrado del equipo de la persona contra
**`https://urlpocketknife.com`**, con la API en `https://api.urlpocketknife.com`.

### Escenarios de la 001

| # | Qué | Resultado |
|---|---|---|
| 1 | Smart Cleaner, `shop.example/p?id=7&utm_source=x&fbclid=y` | ✅ salida `https://shop.example/p?id=7`; los dos parámetros listados con su motivo y su plataforma (UTM, Meta), con botón «Copiar» |
| 2 | Envoltorio de Google | ✅ `https://ejemplo.com/`, con el aviso «Era una redirección: se ha extraído el destino real» y el `utm_medium` aparte |
| 3 | Producto de tienda con «Limpieza máxima» | ✅ `https://www.amazon.es/dp/B08N5WRWNW`, con la ruta y los tres parámetros explicados. La preferencia **sobrevive a recargar**: `localStorage` guarda `urlkit.clean.mode=max`, y nada más |
| 4 | URL Parser, `https://usuario@münchen.de:8080/a%20b/c?x=1&x=2&y=#sec` | ✅ host Unicode `münchen.de` y Punycode `xn--mnchen-3ya.de`, puerto 8080, ruta decodificada `/a b/c`, los dos `x`, la `y` vacía y el fragmento `sec` |
| 7 | Límite de inspecciones | ✅ ver abajo |
| 8 | URL Diff, dos URLs que solo difieren en `utm_campaign` y en el orden | ✅ «Diferencias (1)»: solo `utm_campaign` |
| 9 | Explain URL, `https://paypal.com@ejemplo-malo.xyz/login` | ✅ aviso de que lo que va antes de `@` no es el destino, sitio real `ejemplo-malo.xyz`, y un aviso informativo aparte por el `.xyz`. Sin veredicto |
| 10 | Navegación entre herramientas | ✅ «Enviar a Explain URL» lleva la URL **en el fragmento** (`/es/explain#u=…`), no en la consulta, así que nunca llega al servidor; abierto en otra pestaña reproduce la entrada |

Los escenarios 5 y 6 ya se cerraron por API el 2026-12-02 y no cambian con la web.

#### Escenario 7: el límite, de verdad

Diez inspecciones agotaron la cuota (`ratelimit-remaining` de 9 a 0) y la **undécima**, hecha desde
la web, mostró: «Has alcanzado el límite gratuito de inspecciones. Podrás volver a usarlo en 18
min», con la explicación de las redes compartidas. En ese mismo momento `POST /v1/headers` seguía
respondiendo 200 con `ratelimit-remaining: 8`: **las demás herramientas no se ven afectadas**, que
es la otra mitad del escenario.

### Escenarios de la v2 y de la 010

| # | Qué | Resultado |
|---|---|---|
| 1 (v2) | HTTP Headers de `https://example.com/` | ✅ estado 200, tabla de seguridad con las seis cabeceras del catálogo (todas «Falta», que es lo que tiene ese sitio) y las cabeceras de la respuesta |
| 9 (v2) | TLS de un host con certificado válido | ✅ `example.com:443` de confianza, TLSv1.3, `TLS_AES_256_GCM_SHA384`, ALPN `h2`, cadena completa de tres certificados con huellas y 76 días restantes |
| 10 (v2) | DNS de `https://www.example.com/x` | ✅ consulta `www.example.com`, ofrece «Consultar también example.com», registros `A` y `AAAA` con TTL y el resolutor que respondió (Cloudflare, 1.1.1.1) |
| 15 (v2) | Headers → TLS → DNS | ✅ la misma entrada en cada paso, por el fragmento; y **nada se lanza solo** al abrir el enlace: la página de destino espera a que se pulse el botón |
| 13 (010) | Página de URL Reputation | ✅ `/es/reputation` responde con las listas **activas**: «No aparece en las listas consultadas (1)», TweetFeed con su licencia CC0-1.0 y la fecha de los datos (7 dic 2026, 20:15), y el texto que insiste en que no aparecer no es garantía. Sin veredicto |

### Comprobaciones de privacidad en el navegador

| Qué | Resultado |
|---|---|
| Las cuatro herramientas locales no llaman a la API | ✅ tras usar Smart Cleaner, URL Parser, URL Diff y Explain URL, **ninguna petición** a `api.urlpocketknife.com` salvo el evento anónimo (abajo); el resto son los `_astro/*` del propio sitio |
| Cookies | ✅ `document.cookie` vacío |
| Almacenamiento | ✅ solo `urlkit.clean.mode`; `sessionStorage` vacío. Ninguna URL guardada |
| El evento de métricas | ✅ un `POST https://api.urlpocketknife.com/v1/metrics/events`, y nada más |
| La URL en los enlaces de «Enviar a» y de compartir | ✅ siempre en el fragmento (`#u=…`), que el navegador no envía al servidor |

### Hallazgo: Cloudflare inyecta su baliza de analítica en el ápex

El ápex sirve una página que la CSP rechaza en cada carga:

```text
Loading the script 'https://static.cloudflareinsights.com/beacon.min.js/…' violates the following
Content Security Policy directive: "script-src 'self' 'sha256-…'". The action has been blocked.
```

No está en el despliegue: es el **RUM de Cloudflare Web Analytics**, que el borde añade al HTML de
los nombres en modo proxy. Se reproduce sin navegador, y solo en el ápex:

```bash
UA='Mozilla/5.0 … Chrome/140.0 Safari/537.36'
curl -s https://urlpocketknife.com/es/explain/ -H 'accept: text/html' -A "$UA" | grep -c cloudflareinsights   # 1
curl -s https://urlkitplatform.pages.dev/es/explain/ -H 'accept: text/html' -A "$UA" | grep -c cloudflareinsights   # 0
```

`urlkitplatform.pages.dev` no pasa por la zona y no la lleva, así que la inyección es **de la zona**,
no del proyecto.

Qué está bien y qué no:

- **La CSP lo bloquea**, así que hoy no se ejecuta ningún script de terceros y el navegador no habla
  con `static.cloudflareinsights.com`. El Principio de "sin scripts de terceros" se sostiene, pero
  por la última defensa, no por la configuración.
- Lo que no está bien es depender de eso: cualquier relajación futura de la CSP encendería un
  rastreador de terceros sin que nadie lo decidiera, el HTML servido deja de ser el del build, y la
  consola de cada visitante lleva un error en cada carga.
#### Apagado el 2026-12-08

No estaba donde parecía. Cloudflare inyecta esta baliza **por defecto** en los nombres en modo
proxy, sin que haya sitio creado en Web Analytics, así que la pantalla de la analítica salía como
«Get started» y no había nada que apagar ahí. Tampoco sirvió el interruptor de la zona. Lo que lo
apagó fue, contra toda intuición, **dar de alta el ápex en Web Analytics y entonces desactivar la
inyección**: _Analytics & Logs → Web Analytics → el sitio → Manage site_, donde queda como «The JS
Snippet will not be injected and has been disabled».

Comprobado después, con `User-Agent` de navegador porque la inyección está condicionada a él:

| Comprobación | Resultado |
|---|---|
| HTML de `/`, `/es/explain/`, `/en/clean/` y `/es/reputation/` | ✅ 0 apariciones de `cloudflareinsights`, con `?cb=…` y `cache-control: no-cache` (`cf-cache-status: DYNAMIC`, sin `age`: no es caché) |
| En el navegador, `/es/clean/` | ✅ el único host de todos los recursos es `urlpocketknife.com`; la baliza no está en el DOM |
| Consola | ✅ **sin errores**; el aviso de CSP en cada carga ha desaparecido |
| Cookies | ✅ ninguna |

Con esto la web no intenta cargar nada de terceros, y la frase de `docs/privacidad.md` («No hay
analítica de terceros de ningún tipo») se sostiene sin matices. **Ojo al añadir nombres nuevos a la
zona**: la inyección es el comportamiento por defecto de Cloudflare, así que cada nombre en modo
proxy que sirva HTML hay que revisarlo.

## Pendiente

| Qué | Por qué espera |
|---|---|
| Escenarios de la v2 que necesitan sitios concretos: 2, 3, 6, 7, 8, 11, 12, 13 | Ya ejecutados por API el 2026-12-02 contra el despliegue; no cambian por pasar ahora por el navegador |
| Trazas por el colector OTel | `OTEL_EXPORTER_OTLP_ENDPOINT` va vacía; activarla es opcional y ya no depende de ninguna fila. Si se activa, hay que extender a la vez la revisión de logs de `check-selfhosted.sh` |

Lo que se ejecutó contra el dominio provisional **no hay que repetirlo** con el definitivo: la API
se comporta igual, y el certificado ya se validó.
