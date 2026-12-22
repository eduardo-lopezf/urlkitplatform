# Infraestructura

Configuración que atraviesa servicios. La web es estática y va a CDN; aquí solo está lo que
necesitan la API y su entorno. Ver [`docs/arquitectura.md`](../docs/arquitectura.md), sección 13.

| Directorio    | Qué contiene                                    | Cuándo se usa                                               |
| ------------- | ----------------------------------------------- | ----------------------------------------------------------- |
| `egress/`     | Cortafuegos de salida para la red del inspector | Perfiles `full` y `selfhosted`                              |
| `caddy/`      | Proxy inverso con HTTPS automático              | Solo si se autogestiona el despliegue (perfil `selfhosted`) |
| `monitoring/` | Prometheus y colector de OpenTelemetry          | Perfil `monitoring`                                         |

```bash
docker compose up -d                          # solo Valkey (desarrollo habitual)
docker compose --profile full up -d           # + API y proceso de lotes en contenedor, y cortafuegos de salida
docker compose --profile selfhosted up -d     # producción en un VPS: lo anterior + Caddy
docker compose --profile monitoring up -d     # + Prometheus y colector OTel
```

## Red de salida restringida (segunda barrera)

Redirect Inspector sigue enlaces arbitrarios, así que la API puede intentar conectar con
cualquier dirección. La defensa principal está en el código: `apps/api/src/inspect/safe-fetch.ts`
resuelve el nombre, valida **todas** las IPs, conecta a la IP validada y repite la validación en
cada salto (Principio V). La red es la **segunda barrera**: protege de un fallo en ese código, nunca
lo sustituye.

En Compose:

- La red `internal` es `internal: true`: Valkey y los servicios internos no tienen salida.
- La red `egress` es la única con salida, con subred fija `172.30.0.0/24`.
- El servicio `egress-guard` inserta en la cadena `DOCKER-USER` del host reglas `DROP` desde esa
  subred hacia los rangos privados, loopback, link-local (incluido `169.254.169.254`), CGNAT,
  multicast y reservados ([`egress/apply-rules.sh`](egress/apply-rules.sh)).

  Deja pasar las respuestas de conexiones ya establecidas (`ESTABLISHED,RELATED`): sin esa
  excepción, un cliente o balanceador con IP privada que llama al puerto publicado no recibe
  respuesta. Las conexiones nuevas hacia esos rangos siguen descartándose.

`DOCKER-USER` existe en Linux con Docker Engine y también en la VM de Docker Desktop, donde
`network_mode: host` aplica las reglas (comprobado en macOS el 2026-11-09). Las reglas se pierden
al reiniciar la máquina o Docker Desktop, así que `egress-guard` se queda en marcha con
`restart: unless-stopped`: Docker lo arranca de nuevo y vuelve a aplicarlas. Durante los primeros
segundos tras un arranque la API puede estar en marcha antes que las reglas; en ese intervalo solo
protege la validación del código.

Limitación: las reglas filtran el tráfico **reenviado** (cadena `FORWARD`). Las conexiones a
servicios que escuchan en el propio host no pasan por `DOCKER-USER`; contra ellas la barrera es la
validación del código y el cortafuegos del host. Por eso la suite SSRF (`apps/api/tests/ssrf`) no
depende de la red.

Los puertos que Compose publica (Valkey, PostgreSQL, API) escuchan solo en `127.0.0.1`. Con el
perfil `selfhosted`, lo único expuesto al exterior es Caddy (80/443). Prometheus y el colector no
publican ninguno: están solo en la red `internal`, y Docker descarta la publicación de un puerto
cuando el contenedor no está en ninguna otra red.

### Equivalente en el despliegue gestionado

Con un proveedor de contenedores gestionado se configura la misma política con sus herramientas:

- **Kubernetes**: una `NetworkPolicy` de salida para los pods de la API que permita `0.0.0.0/0`
  con `except` para los rangos anteriores, y solo el puerto de Valkey hacia su servicio.
- **AWS (ECS/Fargate)**: subred privada con NAT, grupo de seguridad de salida limitado a 80, 443,
  8080 y 8443, y NACL que deniega los rangos privados y `169.254.169.254` (con IMDSv2 obligatorio
  como defensa adicional).
- **Fly.io, Render y similares**: si el proveedor no permite filtrar la salida por rango, se
  documenta en el plan de despliegue y la validación del código queda como única barrera; no se
  despliega sin decidirlo explícitamente.

## IP del cliente para las cuotas

La API cuenta las cuotas anónimas por IP seudonimizada. Detrás de Caddy, Compose define
`TRUST_PROXY=1` y la API toma la **última** entrada de `X-Forwarded-For`, la que añade Caddy; las
anteriores las escribe el cliente y permitirían saltarse los límites. Sin `TRUST_PROXY`, todas las
personas compartirían la IP de Caddy y una sola cuota.

Esto supone **un único proxy** delante de la API. Si se añade otro delante de Caddy (el proxy de
Cloudflare, un balanceador), hay que declararlo en `trusted_proxies` de Caddy; si no, Caddy
reenvía la IP de ese proxy y todas sus visitas comparten cuota.

## Observabilidad

- Caddy no escribe log de acceso, y en sus propios logs (errores como un 502) se borra la petición
  entera: IP del cliente, URI y cabeceras. Solo quedan el mensaje, el estado y la duración.
- Los logs de los contenedores tienen un límite de tamaño: `json-file` con 3 ficheros de 10 MB por
  servicio (`x-logging` en `docker-compose.yml`). No hace falta configurarlo en el demonio de
  Docker del servidor.
- `monitoring/prometheus.yml` lee `/internal/metrics` de la API. Ese camino no se expone al
  exterior: Caddy responde 404. Las métricas son recuentos por herramienta, resultado y código
  de error, y los histogramas de duración: ni dominios, ni rutas, ni IPs, ni cuentas.
- Prometheus y el colector no se abren en el navegador, porque no publican puerto. Se consultan
  desde el servidor:
  `docker compose --profile monitoring exec -T prometheus wget -qO- localhost:9090/api/v1/targets`.
- `monitoring/otel-collector.yaml` recibe trazas OTLP y borra, como segunda barrera, cualquier
  atributo de URL o IP que llegara por error. La API ya limita los atributos a dominio
  registrable, estado y duración.

## Despliegue autogestionado (VPS)

Así se despliega el MVP (research R12): la web en Cloudflare Pages y la API en un VPS con el perfil
`selfhosted`. Los pasos que necesitan cuentas o el VPS son las tareas T111–T114.

### 1. Servidor

- Un VPS Linux con **Ubuntu 26.04 LTS** y **Docker Engine** del repositorio oficial de Docker, no
  Docker Desktop ni el paquete snap. En producción es un **Hetzner Cloud CPX22 en la UE**, que es
  **x86_64** (AMD), no Arm. Es la misma versión y la misma arquitectura en la que CI ejecuta sus
  trabajos (`.github/workflows/ci.yml`; `egress-linux` también en x86_64): si cambias la versión o
  la arquitectura del VPS, cambia también las de CI, o `egress-linux` dejaría de demostrar la
  segunda barrera SSRF en la arquitectura que de verdad se despliega.
- Cortafuegos de entrada del proveedor: solo 80/tcp, 443/tcp y 443/udp (HTTP/3), y 22/tcp
  restringido a tu IP. Nada más: Valkey, la API y la monitorización ya escuchan solo en loopback.
- Actualizaciones de seguridad automáticas del sistema (`unattended-upgrades`).

### 2. DNS

- Un registro `A` de `API_DOMAIN` a la IP del VPS. Sin `AAAA`: la red de salida no tiene IPv6.
- Si el DNS está en Cloudflare, ese registro va **solo DNS** (nube gris). Con el proxy activado,
  Caddy vería las IPs de Cloudflare y todas las visitas compartirían cuota (ver "IP del cliente
  para las cuotas").

**Estado (2026-12-07).** El dominio es **`urlpocketknife.com`**, registrado en Porkbun, y su DNS
autoritativo está en **Cloudflare**: la delegación del registro de `.com` y los resolutores
públicos ya devuelven `brianna.ns.cloudflare.com` y `coleman.ns.cloudflare.com`. En esa zona:

| Nombre                    | Estado                                                                                                                                                                                                                                                                                                    |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.urlpocketknife.com`  | ✅ registro `A` a la IP del VPS, en **solo DNS**. Es el `API_DOMAIN` del `.env` del VPS desde el 2026-12-07                                                                                                                                                                                               |
| `urlpocketknife.com`      | ✅ dominio personalizado del proyecto de Pages desde el 2026-12-07: `CNAME` aplanado a `urlkitplatform.pages.dev`, en modo proxy. Es el `WEB_ORIGIN`                                                                                                                                                      |
| `www` y los demás nombres | ✅ no existen: `www` se añadió por error como dominio personalizado y se quitó el 2026-12-07, y con él el **comodín** `*.urlpocketknife.com CNAME uixie.porkbun.com` que quedaba del aparcamiento y atrapaba cualquier nombre no declarado. No se usa `www`: el único origen que la API admite es el ápex |
| `MX` y `SPF`              | ✅ del reenvío de Porkbun, y se quedan. El correo de las cuentas saldrá de un subdominio aparte, `mail.urlpocketknife.com`, con sus propios `SPF`, `DKIM` y `MX` de Scaleway (ver "Correo de las cuentas"), para no tocar estos                                                                           |

La API es un **subdominio del dominio de la web**, así que entra en el HSTS con
`includeSubDomains` que envía `_headers`; sirve HTTPS, de modo que eso no es un problema, pero
cualquier subdominio nuevo de `urlpocketknife.com` tendrá que servir HTTPS también (ver "5. Web en
Cloudflare Pages").

### 3. Primer despliegue

```bash
git clone -b production <repositorio> urlkit && cd urlkit
cp .env.example .env        # rellenar QUOTA_SECRET (openssl rand -hex 32), POSTGRES_PASSWORD
                            # (openssl rand -hex 24), SMTP_URL y MAIL_FROM; API_DOMAIN y
                            # WEB_ORIGIN ya vienen con el dominio definitivo (ver "2. DNS")
                            # (y las tres STRIPE_*, solo al abrir los pagos;
                            # REPUTATION_SOURCES, solo al activar las listas)
docker compose --profile selfhosted up -d --build
```

Caddy pide el certificado de `API_DOMAIN` al arrancar; el registro DNS tiene que existir antes.

**Sin dominio todavía.** Con `API_DOMAIN=localhost` la pila arranca igual: Caddy usa su CA local y
no pide nada fuera. Así se comprueba el servidor, Docker y egress-guard antes de decidir el dominio
o el DNS. Mientras tanto basta con abrir el 22/tcp en el cortafuegos: la comprobación se ejecuta en
el propio servidor, contra `https://localhost`.

**Sin proveedor de correo todavía.** La imagen de la API fija `NODE_ENV=production`, así que la API
no arranca sin `SMTP_URL`, aunque las cuentas no se vayan a abrir aún. Para ese primer arranque,
`SMTP_URL=smtp://mailpit:1025`: Mailpit no tiene perfil, así que el `up` de `selfhosted` lo arranca
también, y la API lo alcanza por la red `internal`. Es lo mismo que hace CI en `egress-linux`.
Mailpit **atrapa el correo y no lo envía**, y su bandeja la lee cualquiera con acceso al servidor:
sirve para comprobar la pila, nunca para abrir las cuentas. Al elegir proveedor se rellenan
`SMTP_URL` y `MAIL_FROM` y se para Mailpit (`docker compose stop mailpit`).

Comprobación, la misma en local, en el servidor y en CI (trabajo `egress-linux`, sobre Docker
Engine en Linux):

```bash
infrastructure/check-selfhosted.sh
```

Lee `API_DOMAIN` de `.env` y comprueba:

- los seis servicios (con `postgres` y `batch-worker`), que `batch-worker` no publica ningún
  puerto, y el 443/udp;
- las 17 reglas de salida, y que **bloquean**: la API intenta conectar con `10.255.255.1` y el
  contador de la regla `DROP` de `10.0.0.0/8` tiene que subir. Una regla que existe pero no se
  recorre, por otro motor de `iptables` u otra cadena, no bloquea nada. Fallar la conexión no basta,
  porque también falla sin reglas. Lo mismo desde `batch-worker`, que hace las mismas peticiones
  salientes que la API;
- la salida a una dirección pública;
- `/v1/clean`, HTTP → HTTPS, `/internal/metrics` y el escenario 6 a través de Caddy;
- que los logs no contienen una IP de cliente marcada ni las URLs de prueba.

Solo lee: no cambia reglas, contenedores ni ficheros. Gasta una inspección de la cuota de Redirect
Inspector y termina con código 1 si algo falla. Justo después de un arranque, egress-guard tarda
unos segundos en aplicar las reglas: si falla la parte de reglas, repítelo.

Sin `BACKUP_DIR`, la comprobación normal omite la antigüedad de las copias para permitir pruebas
locales de la pila. Para declarar listo un despliegue, ejecútala en modo estricto y valida además el
ciclo completo de copia:

```bash
REQUIRE_BACKUP=1 infrastructure/check-selfhosted.sh
infrastructure/check-backup.sh
```

Ambos comandos deben terminar con código 0 y mostrar `Todo correcto.`; la salida estricta debe
incluir que hay una copia de las últimas 26 horas, no el aviso de `BACKUP_DIR` sin configurar.
`check-backup.sh` prueba cifrado, descifrado, restauración, retención y fallos. CI prepara una copia
efímera antes de ejecutar el modo estricto y después ejecuta esta misma prueba completa.

### 4. Actualizar

El servidor sigue la rama `production`, la misma que publica la web (ver "Publicar una versión").

```bash
git pull && docker compose --profile selfhosted up -d --build && infrastructure/check-selfhosted.sh
```

El `--build` no es opcional: el migrador importa las migraciones con una lista estática
(`apps/api/src/db/migrate.ts`), así que **van compiladas dentro de la imagen**. Un `git pull` con
`up -d` a secas deja el contenedor con las migraciones de la imagen vieja aunque los ficheros
nuevos estén en el disco, y la base se queda sin migrar sin un solo error en los registros. Para
comprobar qué se aplicó de verdad, la tabla `kysely_migration`, no los registros de la API, que
no dicen nada al migrar.

Si la versión cambia `infrastructure/egress/apply-rules.sh`, `up -d` tampoco basta: el script es un
volumen, así que Compose no recrea `egress-guard`. Las reglas nuevas se aplican con
`docker compose --profile selfhosted restart egress-guard`, y hasta entonces `check-selfhosted.sh`
falla en el recuento de reglas.

La API aplica sola las migraciones pendientes de la base de datos al arrancar. Valkey solo guarda
contadores con caducidad y los certificados de Caddy viven en el volumen `caddy_data`. Lo que hay
que conservar es `.env` y las copias de PostgreSQL (ver "Copias de seguridad").

**La API corre en una sola instancia.** Las tareas periódicas (recuentos de uso vencidos, lotes
vencidos, retos caducados, repaso de Stripe y cuentas inactivas) viven dentro del proceso de la API
(`apps/api/src/server.ts`), así que cada instancia ejecuta las suyas. Casi todas son idempotentes,
pero con dos instancias el aviso de cuenta inactiva llegaría dos veces. Antes de añadir una segunda
hay que hacer que cada tarea la ejecute una sola, por ejemplo con un bloqueo de PostgreSQL.

### Claves de API

Las organizaciones y sus claves se gestionan con la herramienta de administración, dentro del
contenedor de la API ([contrato](../specs/003-api-keys/contracts/admin-cli.md)). No hay ningún
endpoint de administración.

```bash
docker compose exec api node apps/api/src/admin/cli.ts plans list
docker compose exec api node apps/api/src/admin/cli.ts org create --name "Acme" --plan organization
docker compose exec api node apps/api/src/admin/cli.ts key create Acme      # la clave se muestra una vez
docker compose exec api node apps/api/src/admin/cli.ts key list Acme
docker compose exec api node apps/api/src/admin/cli.ts key revoke <id>      # efecto en menos de 1 min
docker compose exec api node apps/api/src/admin/cli.ts org deactivate Acme  # todas sus claves dejan de funcionar
docker compose exec api node apps/api/src/admin/cli.ts usage show Acme --from 2026-11-01
```

Con `--json` la salida es JSON. La clave completa solo aparece en la salida de `key create`: hazla
llegar al cliente por un canal seguro y no la guardes en el servidor. Antes de dar la primera clave
a un tercero, `docs/privacidad.md` describe qué se guarda (ya lo hace).

### Análisis por lotes

`batch-worker` analiza las entradas de los lotes de `/v1/batches` (005,
[contrato](../specs/005-batch-analysis/contracts/api-batches.md)). Es otro proceso de la misma
imagen que la API (`node apps/api/src/batch/worker.ts`), para que ese trabajo no frene las
peticiones individuales. Toma el trabajo de PostgreSQL, no abre ningún puerto y sale a internet por
la misma red `egress` que la API, con las mismas reglas.

- **Si se para**, las herramientas individuales siguen funcionando y los lotes esperan en cola. Al
  volver, retoma lo que quedó a medias: una entrada que estaba analizándose vuelve a la cola cuando
  vence su plazo de 2 minutos, y ninguna termina dos veces.
- **`BATCH_CONCURRENCY`** (en `.env`, 8 por defecto) es cuántas entradas analiza a la vez. Súbelo
  solo después de medir que las peticiones individuales no se vuelven más lentas
  (`apps/api/scripts/batch-load.ts --sc003`).
- **Registros**: `docker compose logs batch-worker`. Solo llevan la herramienta y el resultado de
  cada entrada, nunca sus URLs.
- **Conservación**: la API borra cada 5 minutos los lotes vencidos, 24 horas después de terminar,
  con sus entradas y resultados.

```bash
docker compose exec api node apps/api/src/admin/cli.ts batch list               # todos los lotes
docker compose exec api node apps/api/src/admin/cli.ts batch list --org Acme    # los de una organización
```

`batch list` muestra recuentos y fechas, nunca las entradas, las opciones ni los resultados.

### Correo de las cuentas

Las cuentas (006) envían el código para entrar y unos pocos avisos por SMTP
([research R3](../specs/006-user-accounts/research.md)). En `.env`:

- `SMTP_URL`: `smtp://usuario:contraseña@servidor:587` (STARTTLS) o `smtps://…:465` (TLS desde el
  principio), del proveedor elegido. En producción la API no arranca sin ella.
- `MAIL_FROM`: el remitente, por ejemplo `URL Pocket Knife <no-reply@dominio>`.

Que los correos no acaben en spam depende del proveedor y del DNS del dominio del remitente (SPF,
DKIM y DMARC, que el proveedor indica). El proveedor necesita su fila en la tabla de proveedores de
`docs/privacidad.md` **antes de abrir las cuentas al público**.

#### El proveedor elegido: Scaleway Transactional Email (2026-12-08)

Por qué: existe solo en la región `fr-par`, así que el tratamiento ocurre en la UE, igual que el
VPS; tiene relé SMTP, que es lo que usa `nodemailer`, sin pedir un SDK; y su plan Essential incluye
**300 correos al mes gratis** por organización y después cuesta 0,25 € por cada 1.000, lo que para
códigos de acceso sobra. Su fila está en `docs/privacidad.md`.

**Envía desde un subdominio, `mail.urlpocketknife.com`, no desde el ápex.** El servicio pide un
registro `MX` en el dominio remitente, y el `MX` del ápex es el reenvío de correo de Porkbun: si se
sustituye, se pierde el reenvío. Con un subdominio conviven los dos.

Pasos, que se siguieron el 2026-12-16 (registro en
`specs/001-mvp-url-toolkit/validation/deployment-run.md`, "Correo de las cuentas"):

1. En Scaleway, Transactional Email: añadir el dominio `mail.urlpocketknife.com`. Los registros que
   pide están en la pestaña **DNS Records** del dominio: `SPF`, `DKIM` y `DMARC` (`TXT`) y un `MX`
   `10 blackhole.tem.scaleway.com`, que no recibe nada y solo da al remitente un `MX` válido. **No
   activar «Autoconfiguration»**: solo sirve con el DNS en Scaleway.
2. En Cloudflare, en la zona `urlpocketknife.com`, crearlos **en modo «solo DNS»**, con el nombre
   relativo a la zona (`mail`, `<id>._domainkey.mail`, `_dmarc.mail`). En el `MX`, el `10` va en
   _Priority_ y el servidor en _Mail server_. **No tocar el `MX` ni el `TXT` del SPF del ápex.**
3. Pulsar **Check status** en Scaleway hasta que los dé por verificados.
4. En IAM, una _application_ propia para el envío (`urlpocketknife-smtp`), con una _policy_ cuya
   única regla da el _permission set_ de Transactional Email **solo sobre el proyecto del dominio**,
   y una clave de API de esa aplicación. La pestaña _Overview_ de la aplicación solo lista lo que ya
   tiene: la _policy_ se crea en _Groups & Policies_ o en IAM → _Policies_.
5. Credenciales SMTP: servidor `smtp.tem.scaleway.com`, usuario el **Project ID** y contraseña la
   **secret key** de esa clave. La consola no las muestra en la ficha del dominio. **Puerto 587**
   (STARTTLS, `smtp://`): Hetzner bloquea por defecto la salida por el 25 y el 465. Se comprueba
   desde el VPS, antes de tocar `.env`, con
   `docker compose exec api node -e "require('net').connect(587,'smtp.tem.scaleway.com').on('connect',()=>{console.log('ok');process.exit(0)}).on('error',e=>{console.log(e.code);process.exit(1)})"`.
   Es tráfico de salida: el cortafuegos de Hetzner no necesita regla mientras no tenga reglas
   _Outbound_.
6. En el `.env` del VPS, `SMTP_URL=smtp://<PROJECT_ID>:<SECRET_KEY>@smtp.tem.scaleway.com:587` y
   `MAIL_FROM=URL Pocket Knife <no-reply@mail.urlpocketknife.com>`; después,
   `docker compose --profile selfhosted up -d` y `docker compose stop mailpit`, en ese orden: Mailpit
   no tiene perfil y `up -d` lo vuelve a arrancar. Si queda en marcha no estorba, porque nadie le
   envía nada.
7. Enviarse un código a uno mismo y comprobar que llega, que no cae en spam y que SPF, DKIM y DMARC
   dan `PASS` en la cabecera del correo.

`SMTP_URL` lleva la contraseña, así que es un secreto: vive en el `.env` del servidor y no se
commitea.

En desarrollo, `docker compose up -d` arranca **Mailpit**, que recoge todos los correos sin
enviarlos: su bandeja está en `http://localhost:8025` y la API local usa
`SMTP_URL=smtp://localhost:1025`. Los códigos se leen ahí; nunca se escriben en un registro.

```bash
docker compose exec api node apps/api/src/admin/cli.ts account list                 # sin direcciones; con el número de entradas del historial
docker compose exec api node apps/api/src/admin/cli.ts account list --show-email
docker compose exec api node apps/api/src/admin/cli.ts account create --email ana@ejemplo.com --org Acme
docker compose exec api node apps/api/src/admin/cli.ts account delete ana@ejemplo.com
```

`account create` vincula una organización que ya existe a la dirección de una persona, que después
entra pidiendo acceso con ella. No envía nada.

### Pagos (Stripe)

Los planes de pago (009) usan Stripe por su API REST
([research R1–R7](../specs/009-paid-plans/research.md)). **Sin las tres variables, los pagos están
desactivados, también en producción**: la cuenta dice que aún no están disponibles y nada se comparte
con Stripe. En `.env`:

- `STRIPE_SECRET_KEY`: la clave secreta (`sk_live_…` en producción; `sk_test_…` en desarrollo).
- `STRIPE_PRICE_ORGANIZATION`: el precio mensual del plan `organization` (`price_…`). Su importe y su
  moneda **deben coincidir** con `selfService` de `apps/api/src/quota/plans.json`; si no, la API deja
  los pagos desactivados y registra `billing.price-mismatch`. Para cambiar el precio, se cambian los
  dos a la vez.
- `STRIPE_WEBHOOK_SECRET`: el secreto del endpoint de avisos (`whsec_…`).

En el panel de Stripe (no en el código):

1. Un producto llamado «URL Pocket Knife Organization» (el cliente lo ve al pagar) con un precio **mensual recurrente**, con el importe y la moneda de `plans.json` (29 USD) y
   los **impuestos incluidos** (`tax_behavior: inclusive`). Si el precio los suma aparte o no lo
   especifica, la API deja los pagos desactivados (`billing.price-mismatch`).
2. **Stripe Tax** activado, con el registro fiscal de quien vende.
3. El **Customer Portal** con facturas, medio de pago, datos de facturación (con el identificador
   fiscal) y cancelación **al final del periodo**; sin cambio de plan (solo hay uno).
4. En «Reintentos» (Billing → Revenue recovery): reintentos inteligentes y, al agotarse, **cancelar
   la suscripción**. Así una suscripción sin cobrar vuelve sola al plan de prueba.
5. Un endpoint de avisos en `https://<API_DOMAIN>/v1/billing/webhook` con estos seis tipos:
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `invoice.paid` e `invoice.payment_failed`, con la carga completa
   («snapshot»).
6. En _Settings → Public details_, la URL de las condiciones del servicio
   (`https://urlpocketknife.com/es/terms`). Desde la enmienda del 2026-12-17 la página de pago exige
   aceptarlas, y **sin esa URL Stripe rechaza crear la sesión de pago**, también en el entorno de
   prueba (009 research R13).
7. En los correos a clientes de Billing, el aviso de **próximas renovaciones**, con 7 días de
   antelación: la ley mexicana exige avisar al menos 5 días naturales antes de cada renovación
   automática (009 `validation/seller.md`). También los de **pago con tarjeta fallido** y **tarjeta a
   punto de caducar**, para que el cliente la corrija antes de que se cancele la suscripción.
8. En _Settings → Account_, la **zona horaria de México**. Sin ella el portal y los correos dan las
   fechas en UTC, un día después de lo que dice la web para un cobro nocturno (009
   `validation/quickstart.md`, 2026-12-19).
9. En _Public details_, el **nombre público** «URL Pocket Knife», que el cliente ve en la página de pago,
   y el descriptor del extracto bancario `URLPOCKETKNIFE`.

Cada cuenta de Stripe tiene sus propios ajustes: lo configurado en el entorno de prueba no pasa a la
real. La conversión a la moneda local (Adaptive Pricing) no hace falta apagarla en el panel: la API la
desactiva en cada sesión de pago (009 research R6).

La API llama a `api.stripe.com` por HTTPS: las reglas de salida lo permiten (es una dirección
pública). El aviso solo hace que la API lea la suscripción en Stripe; además, cada hora repasa las que
no han terminado. Los pagos están **abiertos desde el 2026-12-21**, con la fila de Stripe en
`docs/privacidad.md` cerrada y las condiciones del servicio publicadas; lo pendiente de 009
`validation/seller.md` (contador y revisión jurídica) sigue abierto por decisión de la persona.

En desarrollo, con una cuenta de Stripe en modo de prueba, los avisos se reenvían a la API local con
la CLI de Stripe, que imprime el `whsec_…` que va en `.env`:

```bash
stripe listen --events checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,invoice.paid,invoice.payment_failed --forward-to localhost:8787/v1/billing/webhook
```

En la CLI del operador, `org list` muestra si cada organización paga; `org set-plan` sobre una que
paga pide `--force` (el cambio dura hasta el siguiente aviso y no cancela la suscripción); y
`org deactivate` programa la cancelación al final del periodo. Los reembolsos se hacen en el panel de
Stripe.

### Listas de URL Reputation

URL Reputation (010) consulta listas públicas de phishing y malware que la API y `batch-worker`
descargan y guardan en su propia memoria
([research R1–R9](../specs/010-url-reputation/research.md)). **Sin `REPUTATION_SOURCES`, la
reputación está desactivada, también en producción**: la herramienta responde `503
reputation.disabled`, Security Analysis la da por no comprobada y no se descarga nada.

- `REPUTATION_SOURCES`: los `id` de las fuentes del catálogo que se activan, separados por comas. Hoy
  solo `tweetfeed`, la única que pasó la comprobación de licencia y procedencia
  (`specs/010-url-reputation/validation/sources.md`). Un `id` desconocido impide arrancar.
- `REPUTATION_SNAPSHOT_DIR` es solo para desarrollo y pruebas: con `NODE_ENV=production` la API no
  arranca, y por eso no se pasa a los contenedores.

Cada proceso descarga cada lista al arrancar y luego cada `refreshMinutes` (±20 %), con `If-None-Match`.
Una descarga sin `Last-Modified`, vacía, con menos del 10 % de las entradas de la anterior o con más de
la mitad de las líneas ilegibles se rechaza, y se sigue con la anterior. Las descargas van a hosts
públicos por el 443, que las reglas de salida permiten. **Presupuesto de memoria: 64 MiB por proceso**
(`api` y `batch-worker`); con TweetFeed son unos kilobytes. Los registros solo dicen
`reputation.refresh` con la fuente, el resultado, el número de entradas y la duración, nunca una URL.

Antes de activar una fuente nueva: comprobar su licencia y su procedencia en `validation/sources.md`,
añadirla al catálogo (versión MINOR) y añadir su fila en `docs/privacidad.md`.

### Copias de seguridad

PostgreSQL guarda las organizaciones, los resúmenes de las claves, los recuentos de uso, las
cuentas y el historial de cada cuenta. Si se pierde, todas las claves dejan de funcionar y cada
persona pierde lo que guardó. Una copia diaria basta: la hace `infrastructure/backup.sh`. La copia
**no incluye los datos de los lotes**: tienen URLs y se borran a las 24 horas, y una copia que se
guarda más tiempo las conservaría (`docs/privacidad.md`). Tras una restauración, los lotes que había
se pierden y sus organizaciones tienen que volver a crearlos. El historial **sí** va en la copia: es
lo que cada persona pidió conservar (007, research R8).

La copia se cifra al vuelo, sin pasar en claro por el disco, con el OpenSSL que Ubuntu ya trae
(AES-256-GCM: una copia alterada o cortada no se descifra). El servidor solo tiene un certificado,
que cifra pero no descifra.

**Una vez, en tu equipo (no en el servidor)**, crea la clave. Pide una contraseña: guárdala junto a
la clave privada, en un gestor de contraseñas y en otro sitio más. **Si se pierden, ninguna copia se
puede leer.**

```bash
openssl req -x509 -newkey rsa:4096 -days 36500 -subj /CN=urlkit-backup -keyout urlkit-backup-key.pem -out urlkit-backup.pem
```

Al servidor va **solo** `urlkit-backup.pem`. En él, crea el directorio de las copias, fuera del
repositorio y legible solo por el usuario que las hace, y rellena `BACKUP_DIR` y `BACKUP_CERT` en
`.env`. Después, en el `crontab -e` de ese usuario (que tiene que poder usar Docker):

```text
17 3 * * * cd /ruta/a/urlkit && infrastructure/backup.sh 2>&1 | logger -t urlkit-backup
```

El script borra también las copias vencidas, **aunque la copia de ese día falle**: ninguna llega a los
30 días que promete `docs/privacidad.md`. Por eso un fallo que nadie ve acaba dejando el servidor sin
copias. `check-selfhosted.sh` falla si la última tiene más de 26 horas; ejecútalo también de vez en
cuando, no solo al actualizar. El registro está en `journalctl -t urlkit-backup`.

**Fuera del servidor: hoy no las hay, y es una decisión.** La copia diaria vive en la misma máquina
que protege, así que un servidor perdido se lleva los datos y el respaldo. Se asume a sabiendas
(2026-12-08): no hay todavía datos de personas que justifiquen el coste y la superficie de otro
proveedor. **No hay nada que hacer hasta que se decida lo contrario.**

Si algún día se decide, esto es lo analizado, para no repetirlo:

- **No puede ser Hetzner**, que es donde corre el VPS: guardar la copia en lo mismo que puede
  fallar no es una copia. Una cuenta suspendida o perdida se llevaría las dos cosas.
- **El plazo lo tiene que hacer cumplir el destino**, no nuestro `find`: almacenamiento de objetos
  con una regla de ciclo de vida que borre a los 29 días cumple los 30 días que promete
  `docs/privacidad.md` aunque la copia falle o el cron se pare. Scaleway Object Storage en `fr-par`
  sería el candidato, por estar en la UE y no ser el proveedor del servidor.
- **Credenciales que suban pero no borren**, para que quien entre en el servidor no pueda destruir
  el archivo. Por eso **no** sirve un espejo con `--delete`: le daría justo ese poder.
- Hacerlo exige añadir la subida a `backup.sh`, con una herramienta S3 en el servidor: es una
  dependencia de infraestructura nueva, que se justifica en el plan antes de añadirla (Principio
  VII), y obliga a extender `infrastructure/check-backup.sh`.
- Y el destino necesitaría su fila en `docs/privacidad.md` **antes** de recibir la primera copia,
  aunque la reciba cifrada: dentro van direcciones de cuentas y URLs de historiales.

Para comprobar el script, en local, en el servidor o en CI:

```bash
infrastructure/check-backup.sh
```

Copia, descifra y restaura en una base temporal, con una clave de usar y tirar; comprueba el plazo, los
permisos y los fallos, y no toca las copias ni los datos reales.

**Restaurar** en una base vacía (por ejemplo, en un servidor nuevo, antes de arrancar la API). Primero,
en el equipo que tiene la clave privada, descifra la copia **a un fichero** y sigue solo si termina sin
error, porque OpenSSL no sabe si la copia está entera hasta el final:

```bash
openssl cms -decrypt -binary -inform DER -inkey urlkit-backup-key.pem -in urlkit-AAAA-MM-DDTHHMMSSZ.dump.cms -out urlkit.dump
```

Lleva `urlkit.dump` al servidor por SSH y, en él:

```bash
docker compose up -d --wait postgres
docker compose exec -T postgres pg_restore -U urlkit -d urlkit --clean --if-exists < urlkit.dump
docker compose --profile selfhosted up -d
```

Después, borra `urlkit.dump` de los dos sitios: está en claro. Las claves activas siguen funcionando y
las revocadas siguen revocadas, el historial vuelve entero y ningún lote viaja en la copia; lo comprueba
`apps/api/tests/integration/backup.test.ts`. Las copias contienen los nombres de las organizaciones,
**las direcciones de las cuentas** (006) y **las URLs y los resultados del historial** (007), aunque
ninguna clave ni contraseña. Con el plazo de 30 días, la dirección de una cuenta borrada y lo que
alguien borra de su historial desaparecen también de las copias, como dice `docs/privacidad.md`.

### Poner o cambiar el dominio, o el proveedor de DNS

El dominio de la API solo existe en `.env` (`API_DOMAIN`, y `WEB_ORIGIN` para CORS, los enlaces de
los correos y el `User-Agent` de las peticiones salientes) y en el `PUBLIC_API_URL` del build de la
web; ni el código ni la imagen dependen de él ni del proveedor de DNS. Para poner el primero o cambiarlo:

1. Crear el registro `A` del nuevo nombre a la IP del VPS en el DNS que toque (ver "2. DNS") y
   esperar a que resuelva.
2. Abrir 80/tcp, 443/tcp y 443/udp en el cortafuegos del proveedor. El 80 lo necesita Caddy para
   obtener el certificado.
3. Editar `API_DOMAIN` (y `WEB_ORIGIN` si cambia la web) en `.env` y aplicar:

   ```bash
   docker compose --profile selfhosted up -d && infrastructure/check-selfhosted.sh
   ```

   Compose recrea Caddy y la API con el valor nuevo, y Caddy pide el certificado del nombre nuevo.

4. Si cambia el nombre de la API, la web hay que reconstruirla con el `PUBLIC_API_URL` nuevo, que
   también fija la CSP (ver "5. Web en Cloudflare Pages").

**Hecho el 2026-12-07.** Los pasos 1 a 3 se ejecutaron con los valores de `.env.example`
(`API_DOMAIN=api.urlpocketknife.com`, `WEB_ORIGIN=https://urlpocketknife.com`): Caddy obtuvo el
certificado del nombre nuevo y la API responde por internet. Queda el paso 4, la web, que va con la
web en Pages (T112). El nombre de `sslip.io` ya no se sirve. Registro en
`specs/001-mvp-url-toolkit/validation/deployment-run.md`.

**Desplegar sin dominio todavía.** Para validar la API antes de elegir el definitivo sirve un
nombre de `sslip.io` formado con la IP del VPS, escrita **con puntos** (`<ip>.sslip.io`): resuelve
a esa IP sin crear ningún registro, y Caddy le obtiene su certificado. `sslip.io` resuelve también
la forma con guiones, pero el certificado es solo del nombre que esté en `API_DOMAIN`, así que la
otra forma corta el saludo TLS. Ese provisional **no vale para la web**: `_headers` envía HSTS con
`includeSubDomains` y `sslip.io` es un dominio compartido. Al pasar al definitivo solo cambian
`API_DOMAIN`, `WEB_ORIGIN`, el `PUBLIC_API_URL` del build y el registro `A`.

Cambiar de proveedor de DNS es lo mismo sin tocar `.env`: crear el registro `A` en el nuevo y mover
los servidores de nombres del dominio. Lo único propio de Cloudflare es que el registro vaya en
modo **solo DNS**, y su fila en `docs/privacidad.md`, que hay que actualizar si cambia.

### 5. Web en Cloudflare Pages

La web es estática y va a un CDN; el proveedor no es parte del plan (001 research R12, `plan.md` y
`docs/arquitectura.md` dicen «CDN»). Se eligió Cloudflare por el mismo panel que ya sirve el DNS.
**Es un proyecto de Pages**, creado el 2026-12-07: `urlkitplatform`, con su alias de producción
`urlkitplatform.pages.dev`.

El panel ya no ofrece Pages por su nombre. Lo que hay es «Create an application → from Git
repository → Begin setup», y lo que sale de ahí depende de lo que se rellene: con un preset de
framework `None`, un comando de build y un **directorio de salida**, el resultado es un proyecto de
Pages. Si en vez de eso se deja que Cloudflare detecte el proyecto, el build ejecuta `wrangler
deploy` y falla en la raíz de un monorepo de pnpm: «The Cloudflare application detection logic has
been run in the root of a workspace instead of targeting a specific project». Ese camino (Workers
con assets estáticos) también serviría, poniendo el directorio raíz en `apps/web` y un
`wrangler.jsonc` ahí, pero no es el que está en uso.

Ajustes del proyecto, confirmados contra el panel el 2026-12-07. El directorio de salida es
relativo al directorio raíz, así que `apps/web` + `dist` sería igual de válido; no es lo que está
puesto:

| Ajuste                      | Valor                             |
| --------------------------- | --------------------------------- |
| Directorio raíz             | raíz del repositorio              |
| Directorio de salida        | `apps/web/dist`                   |
| Preset de framework         | `None`                            |
| Comando de build            | `pnpm --filter @urlkit/web build` |
| Variable `PUBLIC_API_URL`   | `https://api.urlpocketknife.com`  |
| Variable `PUBLIC_SITE_URL`  | `https://urlpocketknife.com`      |
| Variable `NODE_VERSION`     | `24`                              |
| Rama de producción          | `production`                      |
| Despliegues de vista previa | desactivados                      |

- La rama de producción es `production`, no `main`: Pages publica en cuanto recibe un push, sin
  esperar a CI. Ver "Publicar una versión".
- Sin vistas previas: cada rama tendría una copia pública en `*.pages.dev` que llama a la API de
  producción. CORS solo admite `WEB_ORIGIN`, así que su Redirect Inspector fallaría igualmente.
  El 2026-12-21 se vio que estaban activadas para todas las ramas y se desactivaron ese día; las
  copias ya publicadas siguen en línea hasta que se borren.
- `PUBLIC_API_URL` se fija en el build: decide a qué API llama Redirect Inspector y qué origen
  admite la CSP (`connect-src`). Cambiarla exige volver a desplegar la web.
- `PUBLIC_SITE_URL` (001/T115) es el origen público de la web: sale en `sitemap.xml`, en `robots.txt` y
  en las direcciones canónicas y por idioma. Sin ella, el build de Pages falla a propósito y sigue en
  línea la versión anterior. Está puesta en el entorno de producción desde el 2026-12-21.
- **Cloudflare inyecta su baliza de analítica por defecto** en los nombres en modo proxy que
  sirven HTML, sin que haya nada creado en Web Analytics: `static.cloudflareinsights.com/beacon.min.js`,
  solo cuando el `User-Agent` es de un navegador. La CSP lo bloquea, pero el sitio no debe depender
  de eso. Se apaga dando de alta el nombre en _Analytics & Logs → Web Analytics_ y luego, en
  _Manage site_, desactivando la inyección del snippet (hecho para el ápex el 2026-12-08;
  `validation/production-run.md`). **Repasarlo con cada nombre nuevo en modo proxy.**
- **No confundir con GitHub Pages**, el servicio del repositorio (_Settings → Pages_), que no se
  usa y debe quedar en `Source: None`. Sus ajustes se parecen (rama de publicación, carpeta), pero
  no compila: con «Deploy from a branch» y la carpeta raíz serviría el repositorio tal cual en una
  URL `*.github.io`, sin `_headers`, sin CSP y como un segundo origen que la API no admite. Por eso
  no ofrece `apps/web/dist`: solo deja elegir la raíz o `/docs`. Los ajustes de este apartado están
  en el panel de **Cloudflare**, en el proyecto → _Settings → Build_.
- `apps/web/public/_headers` llega a `dist/_headers`, y Pages lo aplica tal cual. Comprobado en el
  despliegue del 2026-12-07: las siete cabeceras llegan y la CSP de la página lleva
  `connect-src 'self' https://api.urlpocketknife.com`.
- **Página 404** (T112a, 2026-12-07): el build genera `404.html` desde
  `apps/web/src/pages/404.astro` y Pages lo sirve con estado 404. Antes de existir, Pages
  respondía a cualquier ruta desconocida con el `index.html` de la raíz y estado 200, un 404
  blando que los buscadores indexan. La página es bilingüe y lleva `noindex`, porque la ruta que
  falló no dice en qué idioma estaba la visita. Comprobado en producción el 2026-12-07:
  `/noexiste` y `/es/noexiste` responden 404.
- `apps/web/wrangler.jsonc` quedó del intento con Workers y **Pages no lo usa**. Si el proyecto se
  queda en Pages, el fichero se puede borrar; mientras esté, no afecta al build.
- HSTS de la web: `max-age=63072000; includeSubDomains`, sin `preload`. Desde la primera visita,
  el navegador exige HTTPS durante dos años en **todos** los subdominios del dominio de la web: el
  dominio tiene que ser solo para URL Pocket Knife, o tener HTTPS en todos sus subdominios. `preload` se
  quitó a propósito: con él, cualquiera puede enviar el dominio a la lista que los navegadores
  traen de serie, y salir de ella tarda meses. Entrar en esa lista es una decisión aparte, más
  adelante.
- El dominio propio de la web es el que va en `WEB_ORIGIN` del `.env` del VPS (CORS):
  `urlpocketknife.com`, el ápex. Hay que añadirlo como dominio personalizado del proyecto y dejar
  que Cloudflare sustituya los registros del aparcamiento de Porkbun (ver "2. DNS").
- **No activar** Web Analytics, Bot Fight Mode ni Zaraz: añaden scripts de terceros o cookies, y
  el MVP no tiene ninguno de los dos (Principio V).

#### T112, cerrada el 2026-12-07

Ya están: el dominio en Cloudflare y `api.urlpocketknife.com` sirviendo la API (ver "2. DNS"), la
rama `production`, el proyecto de Pages, creado y desplegado el 2026-12-07 con las cabeceras y la
CSP correctas, y el ápex como dominio personalizado, comprobado desde fuera ese mismo día
(`validation/deployment-run.md`, "Dominio de la web"): HSTS y las demás cabeceras, la CSP, las 28
páginas, el 404 y una petición real del ápex a la API, que es la que demuestra que el `WEB_ORIGIN`
del VPS y el `PUBLIC_API_URL` del build concuerdan. También está quitado `www`, con el comodín del
aparcamiento que lo sostenía (misma sección, "`www`, quitado el 2026-12-07"). Todo ello queda
registrado ahí, como se hizo con T111. La **regla de rama** sobre `production` también está: se
creó y se verificó el 2026-12-02 (ver "6. Publicar una versión") y el 2026-12-07 se comprobó en
_Settings → Rules → Rulesets_ que sigue activa. Y en el panel del proyecto se confirmaron ese mismo
día la **rama de producción** (`production`), los **despliegues de vista previa** desactivados y los
dos directorios de la tabla de arriba. Con eso T112 queda cerrada. Lo que sigue no es suyo:

1. **Decidir si se borran las dos `TXT` de `_acme-challenge`** del ápex, restos de la validación
   por DNS del certificado que Porkbun emitía para el dominio aparcado: el VPS valida por HTTP-01 y
   Cloudflare gestiona el suyo, así que no las usa nadie.
2. **Decidir si se borra `apps/web/wrangler.jsonc`**, que quedó del intento con Workers.
3. **Seguir con T113** (los escenarios del quickstart contra producción).

El build se reprodujo en local en `node:24-bookworm-slim` con pnpm 10.34.9 y desde una
copia limpia del repositorio (`specs/001-mvp-url-toolkit/validation/quickstart-run.md`). Da el mismo
resultado que con Node 26. El aviso de Shiki sobre la CSP no afecta: la web no tiene Markdown ni
bloques de código.

Sin verificar: que la imagen de build de Pages use la versión de pnpm de
`packageManager` en `package.json`. Si usa otra, se fija con la variable `PNPM_VERSION=10.34.9`.

### 6. Publicar una versión

Ningún cambio se integra con alguna puerta de calidad en rojo, y CI tarda varios minutos en
`main`. Conectada a `main`, la web se publicaría antes de que CI termine. Por eso producción es la
rama `production`, que solo avanza a un commit que ya pasó CI en `main`:

1. Push a `main` y esperar a que los dos trabajos de CI (`quality` y `egress-linux`) estén en verde.
2. Llevar ese mismo commit a producción, sin crear otro:

   ```bash
   git push origin main:production
   ```

   Cloudflare compila y publica la web.

3. En el servidor, a continuación, "Actualizar" (sección 4).

La web y la API salen así del mismo commit. Durante los minutos entre los pasos 2 y 3, la web
nueva puede llamar a la API anterior: los cambios de `/v1` son aditivos, así que solo fallaría una
herramienta nueva que aún no tenga endpoint.

Para que GitHub lo haga cumplir y no dependa de la disciplina, una regla sobre `production` en
_Settings → Rules_ (o _Branches_):

- exigir que pasen los checks `quality` y `egress-linux`. El push del paso 2 lleva un commit que ya
  los pasó en `main`, así que se acepta; uno que no los pasó, no;
- bloquear los force push y el borrado de la rama.

En un repositorio privado con el plan gratuito de GitHub estas reglas no están disponibles. Sin
ellas, el paso 1 es responsabilidad de quien publica.

Creada y verificada el 2026-12-02, en los dos sentidos; el 2026-12-07 se comprobó que sigue activa.
La regla rechazó el push del paso 2 cuando el commit
no estaba en `main` (`GH013`, «2 of 2 required status checks are **expected**»: no es que fallaran,
es que no existían) y también mientras los checks estaban **queued**; lo aceptó en cuanto `quality`
y `egress-linux` terminaron en verde sobre ese commit. Los nombres de la regla coinciden con los de
los trabajos de `.github/workflows/ci.yml`, que es lo que hace que la comprobación sea efectiva.
