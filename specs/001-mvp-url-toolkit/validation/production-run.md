# Escenarios contra producción (T113)

**En curso.** T113 pide los escenarios de `specs/001-mvp-url-toolkit/quickstart.md` y los 1–15 y
las comprobaciones de privacidad de `specs/002-v2-network-analysis/quickstart.md`, contra la API
desplegada. Esta primera tanda es la parte que **no depende de la web**, que aún no está publicada
(T112), ni del dominio definitivo: el nombre no cambia el comportamiento de la API.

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

El quickstart de la v2 espera `outcome: nxdomain` para `no-existe-${aleatorio}.example.org`. Hoy
**`example.org` responde NOERROR sin registros** (NODATA), no NXDOMAIN, y `dig` da exactamente lo
mismo que la API: la herramienta devolvió `outcome: exists` con todos los tipos en `state: empty`,
que es la respuesta correcta a lo que el DNS dice. Con un nombre bajo `wikipedia.org`, que sí da
NXDOMAIN, el resultado es `nxdomain`. No es un defecto del producto, sino un objetivo de prueba que
dejó de servir: conviene cambiarlo en `specs/002-v2-network-analysis/quickstart.md`.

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

## Pendiente

| Qué | Por qué espera |
|---|---|
| Escenario 14 de la v2 (DoH falso parado) | Necesita el entorno local; no se reproduce en producción |
| Escenarios 2, 3, 4, 7, 8, 9, 10 de la 001 y 15 de la v2, y las comprobaciones del panel de red | Son de la web, que no está desplegada hasta T112 |
| Volver a ejecutar `check-selfhosted.sh` tras el cambio del Caddyfile | El cambio toca Caddy, y la comprobación incluye HTTP→HTTPS y el repaso de los logs |
| Revocar la clave de validación | Al terminar: `key revoke <id>` |

Lo que se ejecute contra el dominio provisional **no hay que repetirlo** con el definitivo: la API
se comporta igual, y el certificado ya se validó. Lo que sí hay que hacer con el definitivo es todo
lo que pase por la web, porque `PUBLIC_API_URL` se fija en el build.
