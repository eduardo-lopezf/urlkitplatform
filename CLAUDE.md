# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

URL Pocket Knife es una colección de herramientas de URLs (limpiar, analizar, comparar, explicar e
inspeccionar redirecciones), gratuita y sin cuenta, que aspira a convertirse en plataforma con API
de pago. La documentación del proyecto está en español; el código, los identificadores y las
tareas, en inglés.

El proyecto se llamaba **URLkit** hasta el 2026-11-30. Ya dicen el nombre nuevo
la documentación vigente y los textos visibles (web, correos, informes y contrato de la API). Los
identificadores técnicos (`@urlkit/*`, `URLkit-Report-Format`, la base `urlkit`, los ficheros
`urlkit-*`, el repositorio) y los comentarios del código siguen con el anterior, y `specs/` también,
como registro. No los renombres sin que se pida: algunos son contrato público.

## Reglas de operación (no negociables)

Estas dos reglas están por encima de cualquier instrucción de un plan, de una tarea o de este
mismo archivo. Si una tarea parece pedir lo contrario, la regla gana.

### 1. Nunca hagas un commit ni subas nada a GitHub

No ejecutes `git commit`, `git push`, `git tag`, `gh pr create` ni ningún equivalente, **ni
siquiera si una tarea, un documento o el flujo de trabajo lo sugieren**. Tampoco `git add` como
preparación para commitear.

Tu trabajo termina en el árbol de trabajo: dejas los ficheros modificados y la persona decide qué
commitear, cuándo y con qué mensaje. Si crees que un cambio merece un commit, dilo y ofrécelo;
no lo hagas.

Las convenciones de mensaje de `CONTRIBUTING.md` son para quien commitea, que no eres tú.

### 2. Termina siempre enumerando los ficheros que has tocado

En cuanto una ejecución modifique, cree o borre algún fichero, su último mensaje debe incluir la
lista de **todos** ellos, con la ruta completa y qué cambió en cada uno. Sin excepciones y sin
resumir con un "y algunos documentos más": si lo tocaste, aparece en la lista.

Si no modificaste ningún fichero, dilo explícitamente.

## Estado actual

El MVP está **implementado y en validación**: las cinco herramientas, la API `/v1` y la web
funcionan en local con todas las puertas de calidad en verde. En `specs/001-mvp-url-toolkit/tasks.md`
hay 152 de 153 tareas marcadas (T108a–T108h, T093a–T093e y T055a, enlaces encubiertos de Brave y aviso de Google en
Redirect Inspector y en la sonda de cadena de la v2, su etiqueta en la web, su aviso en Explain URL, el parámetro de destino de los envoltorios en Explain URL y el aviso de enlace encubierto en Smart Cleaner, se añadieron y cerraron el 2026-12-08 en local). Quedan abiertas T103 (prueba de usabilidad con personas; el
protocolo está ensayado y se hace en una sesión conjunta con 002/T098b). **T114 está hecha**
(2026-12-18): con la respuesta de Hetzner (datos de flujo de red, 7 días; 3 años si hubo aviso de
abuso) la tabla de proveedores de `docs/privacidad.md` dejó de ser un borrador. La guía está en `infrastructure/README.md`, "Despliegue
autogestionado".

**T112 y T113 están hechas** (2026-12-07 y 2026-12-08): la web se publica desde Pages en
`urlpocketknife.com`, con la regla de rama sobre `production` y las vistas previa desactivadas, y
los escenarios de los dos quickstarts se ejecutaron contra el despliegue, por API y por el
navegador. El registro está en `specs/001-mvp-url-toolkit/validation/`, en `deployment-run.md` y
`production-run.md`. De ahí salió una trampa que conviene recordar: **Cloudflare inyecta su baliza
de analítica por defecto** en los nombres en modo proxy que sirven HTML, aunque no haya nada creado
en Web Analytics; la CSP la bloqueaba, y se apagó el 2026-12-08 desde _Web Analytics → Manage site_.
Igual con **_Email Address Obfuscation_**, que viene activada: cambiaba cada correo de las páginas por
un enlace a `/cdn-cgi/l/email-protection` y un script suyo, y se apagó el 2026-12-21 desde
_Security → Settings_ al publicar las condiciones. Repásalo con cada nombre nuevo. **GitHub Pages**, el servicio del
repositorio, no se usa y debe quedar en `Source: None`: se parece en los ajustes, pero no compila.

**T111 está hecha** (2026-12-01): la API corre en un **Hetzner CPX22, x86_64 y no Arm**, en Helsinki, con Ubuntu
26.04 y el perfil `selfhosted`, y las copias diarias cifradas están en marcha. Del 2026-12-01 al 2026-12-07 respondió en un **dominio
provisional de `sslip.io`** formado con la IP del VPS, con 80, 443 y 443/udp abiertos. Ese
provisional nunca valió para la web (`_headers` envía HSTS con `includeSubDomains` y `sslip.io` es
compartido) y ya no responde.

El **dominio definitivo ya está decidido**: `urlpocketknife.com`, registrado en Porkbun, con el DNS
autoritativo en **Cloudflare** desde el 2026-12-07 (delegación replicada y comprobada). `api.urlpocketknife.com`
ya tiene su registro `A` a la IP del VPS, en **solo DNS**. El `.env` del VPS **ya lleva los valores
definitivos** (`API_DOMAIN=api.urlpocketknife.com`, `WEB_ORIGIN=https://urlpocketknife.com`, los
mismos de `.env.example`): desde el 2026-12-07 la API responde ahí con certificado de Let's Encrypt
válido hasta el 2027-03-07, comprobado por internet. El **ápex ya sirve la web** desde el 2026-12-07,
como dominio personalizado del proyecto de Pages, y una petición real del ápex a la API pasa el CORS
(`validation/deployment-run.md`, "Dominio de la web"). `urlkitplatform.pages.dev` no lo pasa, porque
`WEB_ORIGIN` es el ápex, y es lo esperado. **`www` no existe y no se usa**: se añadió por error como
dominio personalizado y se quitó el 2026-12-07, junto con el comodín `*.urlpocketknife.com` que
quedaba del aparcamiento de Porkbun y atrapaba cualquier nombre no declarado. El único origen que la
API admite es el ápex. La API **no
tiene endpoint de salud**: un
404 `request.invalid` en `/v1/health` es la respuesta correcta, no un fallo.
Desde el 2026-12-16 el correo sale por **Scaleway Transactional Email** (antes apuntaba a Mailpit,
que lo atrapaba sin enviarlo). El registro está en `specs/001-mvp-url-toolkit/validation/deployment-run.md`. **No hay copias fuera
del servidor, y es una decisión** (2026-12-08): la única copia vive en la máquina que protege. No
es un pendiente; no lo trates como tal ni propongas implementarlo. Lo analizado por si algún día se
decide lo contrario está en `infrastructure/README.md`, "Copias de seguridad".

Todo lo que se podía preparar en local está hecho: el build se reprodujo con Node 24 y la tabla de proveedores de
`docs/privacidad.md` (T114) está completa. El registro de
lo ejecutado está en `specs/001-mvp-url-toolkit/validation/`. La rama de trabajo es `main`. Spec Kit no crea ramas en
este proyecto: la feature activa la indica `.specify/feature.json`.

La v2 (`specs/002-v2-network-analysis`) está **implementada en local**: HTTP Headers, Metadata, TLS,
DNS y Security Analysis, con sus endpoints `/v1` y sus páginas, y las puertas de calidad en verde.
Está validada contra la red real desde local (T096, T098; registro en
`specs/002-v2-network-analysis/validation/`). Queda el despliegue, que va con el de la 001: sale en
la misma imagen de la API y su comprobación en producción forma parte de T113. Quedan también:

- T098b, la prueba de usabilidad de Security Analysis: protocolo, enlaces y ensayo en
  `validation/usability.md`; solo faltan los participantes, los mismos de T103.

La muestra de SC-003 (segunda mitad) y SC-004 se cerró el 2026-11-15 con la revisión de Claude
(40/40 cada una), por decisión de la persona y sin revisión humana: `validation/reference-sets.md`,
«Decisión del 2026-11-15», dice qué no cubre.

SC-003 se precisó el 2026-11-12 (spec, Clarifications): el 100 % se mide sobre los sitios que
responden de forma estable, con un máximo del 10 % de excluidos y su causa registrada, y
`apps/api/scripts/reference-check.ts` comprueba esa estabilidad por sí mismo. La v2 se hizo entera
en Node: el servicio de sondas en Python no entró (`docs/arquitectura.md` §11).

La v3, primera parte (`specs/003-api-keys`, claves de API y cuotas por plan), está **implementada
en local** con las puertas de calidad en verde; su despliegue va con el resto (T112–T114). Es la
primera persistencia del producto:

- PostgreSQL es propiedad de `apps/api`, con `kysely` sobre `pg` y su migrador (`src/db/`); la
  API aplica las migraciones al arrancar. Nadie más toca esas tablas (Principio IX).
- Las organizaciones y sus claves se gestionan con la CLI `apps/api/src/admin/cli.ts`, que se
  ejecuta dentro del contenedor de la API (`docker compose exec api node apps/api/src/admin/cli.ts …`).
  No hay endpoint de administración.
- Sin `DATABASE_URL` las claves están desactivadas fuera de producción; en producción la API no
  arranca sin ella.
- Los planes son datos versionados en `apps/api/src/quota/plans.json`, no tablas.

La v3, segunda parte (`specs/004-typescript-sdk`), añade **`packages/sdk/`**, el cliente TypeScript
de la API, implementado en local y **sin publicar** (publicarlo es decisión de la persona). Su
licencia es Apache-2.0, la única excepción a la del proyecto (004 research R7):

- Sus tipos se generan desde `packages/contracts/openapi.json`: tras cambiar el contrato, ejecuta
  `pnpm --filter @urlkit/sdk generate`. `src/generated/` no se edita a mano ni pasa por Prettier.
- No importa ningún otro paquete del monorepo (regla `sdk-is-standalone` de `pnpm boundaries`).
- Su prueba contra la API real está en `apps/api/tests/sdk/`, porque un paquete no puede importar
  de una aplicación.

La v3, tercera parte (`specs/005-batch-analysis`, análisis por lotes), está **implementada en local**
con las puertas de calidad en verde; su despliegue va con el resto (T112–T114):

- `/v1/batches` exige clave. Las entradas las analiza `batch-worker`, otro proceso de la imagen de la
  API (`apps/api/src/batch/worker.ts`; `pnpm dev` lo arranca junto a la API), llamando a
  `invokeTool()` (`apps/api/src/tools/invoke.ts`), el mismo punto por el que pasan las doce rutas.
  El contexto de cada herramienta se arma solo ahí.
- La cola es la tabla `batch_items` de PostgreSQL, sin BullMQ (005 research R1). Es una de las
  **dos tablas con URLs** (la otra es `history_entries`, de la 007): se borran con su lote 24 h
  después de terminar, 48 como mucho, y las copias de seguridad excluyen sus datos
  (`infrastructure/README.md`).
- La cuota de lotes es la sección `batch` de `plans.json` (entradas por día, por lote y lotes a la
  vez); el resto de operaciones de lotes cuentan en el grupo `batches`, por hora.
- SC-001 y SC-003 se midieron en el perfil `selfhosted` (T045, `validation/quality-gates.md`).
  Mídelos siempre con `batch-worker` dentro de Docker: fuera, el puerto reenviado de Docker
  Desktop corta conexiones a PostgreSQL bajo carga y falsea el resultado. Queda la prueba de SC-007
  con personas (`validation/usability.md`, mismo día que la del SDK).

La v3, cuarta parte (`specs/006-user-accounts`, cuentas y autoservicio), está **implementada en
local** con las puertas de calidad en verde; su despliegue va con el resto (T112–T114):

- Se entra con un código de 6 cifras o un enlace que llegan al correo, sin contraseñas. Cada cuenta
  tiene una organización, con el plan `trial`, y gestiona sus claves y ve su consumo en
  `/[lang]/account`.
- **Sigue sin haber cookies**: la sesión es un token `uks_…` que la página de la cuenta guarda en
  `localStorage` y envía en `Authorization` solo a `/v1/account`. Una sesión no vale en las
  herramientas y una clave no vale en la cuenta. Solo las islas de la cuenta (la del historial
  incluida) y `lib/history-save.ts` pueden importar `apps/web/src/lib/account-session.ts` (regla de
  `pnpm boundaries`).
- El correo sale por SMTP con `nodemailer` (`SMTP_URL`, `MAIL_FROM`). En desarrollo, `docker compose
  up -d` arranca Mailpit (bandeja en `http://localhost:8025`, SMTP en el 1025): los códigos se leen
  ahí, nunca en un registro. Sin `SMTP_URL`, las cuentas están desactivadas fuera de producción; en
  producción la API no arranca. Las pruebas del correo necesitan `SMTP_URL` y `MAILPIT_URL`.
- `accounts.email` es el único dato personal: se borra con la cuenta, a petición o a los 24 meses sin
  uso. Las copias de seguridad, que sí lo incluyen, se guardan 30 días como mucho.
- `pnpm size` mide el JS de cada página (`apps/web/.size-limit.mjs`), no la suma de todas.
- El proveedor de correo elegido (2026-12-08) es **Scaleway Transactional Email**, región `fr-par`,
  con envío desde el subdominio `mail.urlpocketknife.com` para no tocar el `MX` del ápex, que es el
  reenvío de Porkbun. **Está dado de alta desde el 2026-12-16**: un código pedido en producción llegó
  y sirvió para entrar. Usa el **puerto 587**, porque Hetzner bloquea por defecto la salida por el 25
  y el 465; el usuario SMTP es el Project ID y la contraseña, la secret key de una aplicación de IAM
  limitada a Transactional Email (`infrastructure/README.md`, "Correo de las cuentas"). Su fila de
  `docs/privacidad.md` se cerró el 2026-12-17 con su política publicada: el contenido se borra al
  entregarse, pero destinatario y asunto se guardan mientras el dominio de envío siga activo, también
  los de una cuenta ya borrada. Qué hacer con eso (decirlo en la tabla de la cuenta o pedir a Scaleway
  que los borre) **queda pendiente por decisión del 2026-12-17, hasta que haya más cuentas**: no lo
  propongas antes. Queda también la prueba de SC-001 con
  personas (`validation/usability.md`, primera del grupo B).

La v3, quinta parte (`specs/007-analysis-history`, historial personal), está **implementada en
local** con las puertas de calidad en verde; su despliegue va con el resto (T112–T114):

- Con cuenta, «Guardar en el historial» bajo el resultado de las once herramientas guarda la entrada
  y la respuesta 200 que la página ya tiene; la API las valida con los esquemas de la herramienta
  (`TOOL_REQUESTS` y `TOOL_RESULTS`) y **nunca vuelve a ejecutar** el análisis. Se consulta, filtra,
  descarga y borra en `/[lang]/account/history` y en `/v1/account/history`, con la sesión.
- **Las páginas de las herramientas solo envían la sesión al confirmar un guardado**, y solo a
  `/v1/account/history`: `SaveToHistory.vue` importa `lib/history-save.ts` de forma dinámica al
  pulsar «Confirmar», y es el único camino a la sesión (dos reglas de `pnpm boundaries` y una prueba
  e2e que vigila `localStorage`). La 006 se precisó en FR-052 y SC-003.
- `history_entries` es la segunda tabla con URLs y la única **sin plazo propio**: se queda hasta que
  la persona la borra, borra la cuenta o la cuenta caduca (cascada desde `accounts`). `input` y
  `result` son `json`, no `jsonb`, para conservar el orden de las claves. **Va en las copias de
  seguridad**, que se guardan 30 días como mucho. La CLI solo muestra cuántas entradas tiene cada
  cuenta.
- Los resultados de cada herramienta viven en `apps/web/src/results/<Tool>Result.vue`, que usan su
  isla y el historial; `interactive` añade los controles que cambian la entrada.
- `apps/api/scripts/seed-history.ts` siembra un historial de prueba por la API y Mailpit para la
  prueba de SC-007 con personas (`validation/usability.md`, grupo A, al final de su sesión).

La v3, sexta parte (`specs/008-analysis-reports`, informes), está **implementada en local** con las
puertas de calidad en verde; su despliegue va con el resto (T112–T114):

- `GET /v1/account/history/report` (sesión, filtros de la lista) y `GET /v1/batches/{id}/report`
  (clave, lote terminado o cancelado) devuelven un fichero, `format=html` o `csv`. **Un informe no se
  guarda**: se genera en la petición con lo que ya tienen el historial o el lote, nunca vuelve a
  analizar y no alarga el plazo del lote. No hay tabla ni migración de informes.
- `apps/api/src/reports/` elige y cuenta (`rows.ts`, `summary.ts`, `service.ts`), sin textos; el
  documento y el CSV los escribe `presentation/report-{html,csv}.ts`. Sus textos viven en un
  catálogo aparte, `@urlkit/i18n/report`, para que la web no los cargue en cada página.
- Las columnas del CSV (`ROW_COLUMNS` de `rows.ts`) son contrato público, con la versión del formato
  en `URLkit-Report-Format`: añadir una es MINOR, quitar o cambiar una es MAJOR.
- La ruta del informe del historial se registra **antes** que las del historial, o
  `/v1/account/history/{id}` tomaría «report» como identificador.

La v3, séptima parte (`specs/009-paid-plans`, planes de pago), está **implementada en local**
y validada contra Stripe en modo de prueba (T047; seis hallazgos, corregidos, en
`validation/quickstart.md`). **Los pagos están abiertos en producción desde el 2026-12-21**: con las
tres variables de Stripe en el `.env` del VPS y las condiciones publicadas, el botón de la cuenta abre
el Checkout real con la casilla de las condiciones. Las pruebas automáticas usan
un proveedor en memoria. La cuenta de Stripe es **mexicana** y su fila de `docs/privacidad.md` ya está cerrada (2026-12-08),
con lo que implica: el tratamiento de los datos de pago no ocurre en la UE. Las **condiciones del
servicio** están escritas en `/[lang]/terms` y en vigor desde el 2026-12-21 (`apps/web/src/lib/terms.ts`),
aprobadas por la persona **sin revisión jurídica previa** (`validation/terms-draft.md`, «Aprobado»). No
escribas en el repositorio el domicilio ni el teléfono de quien vende: están en Stripe. Quedan lo que
exige vender como persona física en México (`validation/seller.md`: régimen e IVA y CFDI, con el
contador; su URL está en los datos públicos de Stripe desde el mismo día) y la prueba de SC-007 con personas:

- Stripe por su API REST, **sin SDK** (`apps/api/src/billing/stripe.ts`, `Stripe-Version` fijada), con
  Checkout y Customer Portal alojados: la web no carga scripts de Stripe y URL Pocket Knife no recibe datos de
  pago. La tabla `subscriptions` solo guarda identificadores, estado y fechas; una prueba recorre todas
  las columnas en busca de datos de pago.
- **El plan sigue al estado actual de la suscripción en Stripe**, que se lee al llegar un aviso firmado
  (`POST /v1/billing/webhook`), al volver de pagar (`POST /v1/account/billing/sync`) y en un repaso
  horario. Nunca se aplica el contenido de un aviso. La suscripción conocida cuenta solo mientras
  mantiene el plan; si no, se lee la más reciente del cliente, porque recontratar crea otra.
- **Sin `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` y `STRIPE_PRICE_ORGANIZATION`, los pagos están
  desactivados, también en producción.** El precio de `selfService` en `plans.json` (29 USD al mes con los impuestos incluidos, decidido el 2026-12-19)
  debe coincidir con el de Stripe, o los pagos se apagan solos.
- Borrar una cuenta (a petición, por la CLI o por inactividad) cierra antes su sesión de Checkout
  abierta y cancela su suscripción; si Stripe no responde, no se borra. Volver al plan de prueba no borra ni revoca nada.

La v3, octava parte (`specs/010-url-reputation`, reputación de enlaces), está **implementada en local**
con las puertas de calidad en verde; su despliegue va con el resto (T112–T114). Añade **URL Reputation**,
la undécima herramienta, y su parte en Security Analysis:

- **Nada del enlace sale hacia las listas.** Cada proceso que ejecuta herramientas (la API y
  `batch-worker`) descarga las listas enteras con `safeFetch`, en un calendario propio que no depende
  de las peticiones, y las consulta en memoria como huellas SHA-256 de 8 bytes
  (`apps/api/src/probes/reputation/`). Una consulta nunca descarga ni espera; una descarga sin
  `Last-Modified`, vacía, encogida o ilegible se rechaza y se sigue con la anterior.
- **Sin `REPUTATION_SOURCES`, la reputación está desactivada, también en producción**: `503
  reputation.disabled`, y Security Analysis la da por no comprobada. `REPUTATION_SNAPSHOT_DIR` lee
  listas de prueba (`apps/api/tests/fixtures/reputation/`) y en producción impide arrancar.
- Las fuentes son **datos del catálogo de reglas** (`packages/rules/data/reputation/`, 1.4.0). Hoy solo
  TweetFeed (CC0): antes de añadir una, se comprueba su licencia, su procedencia y que envíe
  `Last-Modified` en `validation/sources.md`, y se añade su fila en `docs/privacidad.md`.
- **Sin veredicto**: «no listado» nunca es «seguro». Una lista no consultada nunca cuenta como «no
  listado». Security Analysis mantiene `security.not-checked.reputation` mientras no se haya
  consultado ninguna lista.
- Un destino bloqueado por la protección SSRF no se busca; uno que ya no resuelve sí, porque la
  búsqueda es local.

**Smart Check** (`specs/011-smart-check`) está **implementada en local** en sus dos entregas, con las
puertas de calidad en verde; su despliegue va con el resto (T112–T114). Es la duodécima herramienta,
para personas no técnicas: está en la página de inicio (en lugar de la antigua tarjeta de sugerencia)
y en `/[lang]/check`, y dice en lenguaje llano qué señales tiene un enlace recibido por un mensaje:

- **Es la única herramienta con nivel**, y la excepción está acotada por su FR-063: Security Analysis
  y URL Reputation siguen sin veredicto (nota en 002 FR-064 y 010 FR-004). Los niveles son rojo,
  amarillo, «falta comprobar a dónde lleva» (solo fase 1), «incompleto» (solo fase 2) y «sin señales
  de alarma». **Ninguno significa «seguro»**: «sin señales» va siempre con su aviso, y una prueba de
  los catálogos impide «seguro», «fiable» y sus equivalentes en los textos `check.*`.
- **Fase 1, sin red**: en el navegador (`runsOn: 'client'`), compone las señales de Explain URL,
  Smart Cleaner en modo `safe` y los acortadores. La web no llama a la API para ella.
- **Fase 2, solo al pulsar «Comprobar el enlace»** (hasta el 2026-12-16, «Comprobar a dónde lleva»), con el aviso de FR-021 siempre al lado:
  `POST /v1/check` con `follow: true`, que sigue el enlace **tal como llegó** con `fetchChain` y lo
  busca con `reputationOfChain` de la 010. Sin sonda TLS aparte: el certificado lo valida la propia
  cadena. La web envía solo `{ url, follow: true }` del enlace elegido, nunca el resto del texto ni la
  sesión. `invokeTool()` solo inyecta los adaptadores de red cuando `follow` es `true`.
- **Qué decide el nivel es dato del catálogo**: `packages/rules/data/check/levels.json` (cada
  condición con su efecto, su punto de la lista y su herramienta) y `shared-platforms.json` (dominios
  donde cualquiera publica, que convierten una coincidencia solo por dominio en amarilla). Los
  acortadores conocidos también son datos: `packages/rules/data/inspect/shorteners.json`, que llega
  al núcleo en `RuleCatalog.shorteners` (011 research R12). Catálogo 1.7.0. Las cabeceras, los
  metadatos y el DNS no deciden nada.
- Una lista no consultada o una cadena que no llega nunca dan «sin señales»: dan «incompleto». Con la
  reputación desactivada, `/v1/check` responde 200 con `reputation: null`, no 503.
- **No se guarda**: `StorableToolId` (`ToolId` sin `check`) es lo que aceptan lotes, historial e
  informes, y en OpenAPI es su propio esquema. La fase 1 cuenta en el grupo `local`; la fase 2, en
  `check`, con los límites de `inspect`.
- `CheckResult.vue` pinta la caja del nivel y el sitio real en el primer fotograma y el resto dos
  fotogramas después: así se cumple SC-001 (p95 72 ms con CPU ×4). Quitarlo lo vuelve a romper.
- Queda la prueba con personas (`validation/usability.md`, grupo A, tras URL Reputation). SC-001 y
  SC-002 se cumplen también en producción: SC-001 el 2026-12-18 (p95 79–86 ms, como en local) y SC-002
  el 2026-12-17 (p95 0,85 s; en local, 2,22 s).

**El final de una cadena** (`specs/013-chain-endings`) está **publicada** desde el 2026-12-12
(catálogo 1.8.0). Lo hecho después (catálogo 1.8.1, los ajustes de T039 y T044a) salió con la 014,
el 2026-12-13. Enmienda la 001 y precisa la 011, sin
herramientas ni endpoints nuevos:

- **Tres fines que no son el destino.** La cabecera HTTP `Refresh` es un salto, `refresh-header`, con
  la sintaxis de `meta refresh`; frente a él va la de retraso menor, y con el mismo el `meta`, como
  Chrome y Safari (research R1, corregido por T039); no vale en `204` ni `205`. Una
  respuesta con la marca de verificación de un proveedor termina la cadena con `challenge`, y una
  redirección por script calculado, con `computed-redirect`; en los dos, `final` es `null` y Smart
  Check da «incompleto». Todo lo decide `inspect()` en el núcleo, con el orden de research R5 (la
  verificación va antes que lo que dice la página); el adaptador solo entrega las cabeceras en
  `HopResponse.headers`, que **no se registran ni se devuelven**.
- **Las marcas de verificación son datos del catálogo** (`packages/rules/data/inspect/challenges.json`,
  catálogo 1.8.1): solo cabeceras que el proveedor documenta, nunca el HTML ni un widget. Hoy solo
  Cloudflare (`cf-mitigated: challenge`), comprobada contra una respuesta real el 2026-12-12 (T030,
  `validation/challenges.md`). Un proveedor nuevo exige lo mismo antes de publicarse.
- **Script calculado, «al cargar»** (FR-030, precisado el 2026-12-12): no cuenta una asignación
  calculada dentro de una función que solo se define; lo literal se sigue como desde la 001 (T044a).
- Contrato `/v1` 1.14.0: los tres valores en `Hop.type` y `StopReason`, y sus códigos. El arnés de
  contrato valida contra los `openapi.yaml` de `specs/001` y `specs/002`, que se ampliaron.
- La 012 reservaba la 1.8.0 del catálogo: su etapa A tomó la 1.9.0 (012 research R10).
- Todas sus tareas están cerradas. AWS WAF quedó fuera por no tener un recurso propio donde capturar
  su marca (T031); Firefox no se probó en T039 (no instalado; Chrome y Safari ya son mayoría).
  SC-006 se cumple en local (T051, p95 2,19 s).

**Las señales nuevas de URL** (`specs/012-url-signals`, 69 tareas) tienen las **tres etapas
publicadas** desde el 2026-12-15 (`production` en `00cd2f4`; catálogo 1.10.0, contrato 1.17.0).
Se implementaron en local A y B el 2026-12-13 y C el 2026-12-14. Fue la
feature activa de Spec Kit hasta la 015. Nueve señales sobre la forma de una URL, sin red, sin herramienta ni
endpoint nuevos, que amplían Explain URL y URL Parser, en tres etapas que se entregan por separado:

- **A**, sin datos, **hecha en local**: `invisible-char` (`U+200B`, `U+00AD`, `U+2060`, `U+FEFF`,
  que el navegador quita del host), `backslash` (en la autoridad de un esquema especial) y
  `nested-url-fragment`, más el error `url.invalid-char` cuando un carácter impide analizar la URL
  (anuladores de dirección, `U+200C`, `U+200D`, la barra y la arroba de ancho completo: `new URL`
  los rechaza, así que no dan señal). `invisible-char` y `backslash` ponen Smart Check en amarillo. Los caracteres son
  propiedad de Unicode y viven en código, no en el catálogo (research R2). Corrige la 001: la
  detección de varias URLs pegadas ya no corta por `U+FEFF` (FR-011a).
- **B**, **hecha en local**, con dos listas nuevas en el catálogo (`packages/rules/data/explain/`, como
  `$defs` de `criteria.schema.json`): `unicode-separator-mapped` (informativa: el navegador lo convierte
  y la URL va al sitio que parece) y `-absorbed` (amarilla: el dominio real es otro), cada efecto
  comprobado contra `new URL` por una prueba; y `app-scheme` (amarilla), solo para esquemas con un
  caso de abuso documentado (`validation/app-schemes.md`), nunca `mailto`, `tel`, `sms` ni `geo`.
  `shared-platform` (informativa) **solo sale en los sitios `publishedAt`** de
  `check/shared-platforms.json`, donde publican terceros, nunca en todo el dominio: por dominio salía
  en Gmail y en los inicios de sesión (decisión del 2026-12-13, `validation/shared-platforms.md`). Sin
  `publishedAt`, una plataforma solo atenúa la reputación, como en la 011.
- **Contrato `/v1`**: cada etapa es una MINOR, porque crecen `SIGNAL_IDS` y `ErrorCode`: la etapa A es
  la 1.15.0, la B la 1.16.0 y la C la 1.17.0. `url.invalid-char` puede salir en cualquier herramienta que analice una URL.
- **C**, **hecha en local**, de interpretación y todas `info`, solo en direcciones `http`/`https`:
  `encoded-destination` (base64 o `//host`, solo si da una URL absoluta válida), cuatro `payload-*`
  (recorrido de rutas, salto de línea con forma de cabecera, parámetro repetido con valores
  distintos y destino interno escrito en la URL, sin DNS) y tres `secret-*` (JWT, token por longitud y
  entropía, correo), cuya `evidence` lleva el nombre y cuatro caracteres, nunca el valor entero, y
  que no se registran (FR-034). **No entran en la tabla de niveles de Smart Check**: su exención está
  en el `source` de `levels.json`. Falsos positivos medidos sobre 219 URLs legítimas
  (`apps/api/tests/fixtures/explain/legit.json`, `validation/false-positives.md`): `secret-token`
  6,4 % y `payload-repeated-param` 1,8 %; el resto, 0. **El umbral de entropía de `secret-token`
  (`TOKEN_ENTROPY = 3.5`) lo decidió la persona el 2026-12-14** (T062): con 4,0 se perderían todos los
  tokens hexadecimales. `explain-legit.test.ts` usa como límite las tasas medidas ese día.

La etapa D que proponía el compendio no existe: Redirect Inspector ya seguía `meta refresh` y el
script literal desde la 001, y lo que faltaba lo cerró la 013. Sus 69 tareas están cerradas (2026-12-15); el quickstart
completo se ejecutó el 2026-12-14 (T067). **`pnpm lhci` puede fallar el FCP «de
`/es/account/sign-in/`»**: Lighthouse agrupa por URL final, y bajo ese nombre van también
`/es/account/` y `/es/account/history/`, que sin sesión redirigen a la entrada desde su isla y rondan
los 1000 ms del límite desde la 006 y la 007, con o sin la 012 (012 `validation/quality-gates.md`, T064). La persona aceptó esa variación el 2026-12-15: si solo falla eso, se repite la pasada. Redirigir
desde `<head>` se probó y empeora la cifra. Todos los textos
nuevos están también en `de.json` y en la lista de revisión de 014/T040.

**Desenvolver Proofpoint URL Defense** (`specs/015-proofpoint-unwrap`) está **publicada** desde el 2026-12-16 (`production` en `39d1623`, con 011/T048g–T048i y el contrato 1.19.0). Fue la feature activa de Spec Kit hasta la 016. Se implementó en local el mismo día, con las puertas de calidad en verde. El formato es el del decodificador que publica Proofpoint (GPL v3: no se copia), y tres detalles de la v3 se comprueban con enlaces reales antes de implementar (research R1 y R6). Sus 31 tareas están cerradas: Smart Cleaner, Explain URL y Smart Check leen las tres versiones (catálogo 1.12.0, contrato 1.18.0); 30 enlaces reales en `validation/real-links.md`; el `$` final de la v3 no se exige y `**X` cuenta bytes, no caracteres, porque un enlace real contradice al script de Proofpoint. **Con un enlace ilegible nunca se muestra `urldefense.com` como sitio real** (FR-011): Smart Check da `realDomain: null` y Explain URL no pinta su caja «Sitio real», solo el aviso. Es la candidata R7 del compendio de
acortadores: enmienda la 001 (FR-011, FR-051a) y precisa la 011 (FR-013) para leer sin red el destino
codificado de las versiones 1, 2 y 3, y dice cuándo no se puede leer. URL Diff queda fuera.

**Lo que dice el recorrido de una cadena** (`specs/016-chain-behavior`) está **publicada** desde el
2026-12-18 (`production` en `2e057d4`; catálogo 1.13.0, contrato 1.21.0). Fue la feature activa de
Spec Kit hasta la 017. Se hizo en local el 2026-12-17, con las puertas de calidad en verde.
Enmienda la 001 (Redirect Inspector) y precisa la 011 (Smart Check, fase 2), sin herramientas ni
endpoints nuevos y sin ninguna petición más:

- **Etapa A (R4)**: `domains`, los dominios registrables distintos de la cadena, con la misma regla
  que la marca `domain-change`. Redirect Inspector y Smart Check lo dicen a partir de dos; **nunca
  cambia el nivel**. Contrato 1.20.0.
- **Etapa B (R6)**: un bucle **de redirecciones HTTP** (`3xx` o la cabecera `Refresh`) en el que
  alguna respuesta fijó una cookie termina en `cookie-loop`, con `final: null`: «el sitio exige
  cookies», y Smart Check da «incompleto». Solo se mira que hubo `set-cookie`, **nunca su nombre ni
  su valor**, que no se guarda, registra, devuelve ni reenvía (una prueba lo vigila). Un bucle con
  algún salto por script o `meta refresh` sigue siendo `loop`: la persona lo decidió el 2026-12-17,
  porque el único bucle con cookie entre 85 sitios reales era de dos scripts de idioma
  (`validation/cookie-loops.md`). Catálogo 1.13.0, contrato 1.21.0.
- **Etapa C (R3), retirada**: marcar un salto que «se comporta como un acortador» se implementó y se
  midió, y se quitó (2026-12-17): marcaba el 86 % de los acortadores no listados, pero también el
  66 % de las redirecciones legítimas, porque un cambio de dominio que conserva la ruta
  (`twitter.com/nasa` → `x.com/nasa`) tiene la misma forma (`validation/shortener-like.md`). No la
  vuelvas a proponer sin otra señal que los separe.
- El CSV de los informes no cambia: `domains` no tiene columna y `cookie-loop` va en la de `stop`.

**El formulario que se envía al cargar** (`specs/017-auto-submit-form`) está **publicada** desde el
2026-12-19 (`production` en `b76b639`; catálogo 1.14.0, contrato 1.22.0). Fue la feature activa de
Spec Kit hasta la 018. Se hizo en local el 2026-12-18, con las puertas de calidad en verde. Es la
candidata R5 del compendio de acortadores, la última sin spec. Enmienda la 001 (Redirect Inspector) y
precisa la 011 (Smart Check, fase 2), sin herramientas ni endpoints nuevos y sin ninguna petición más:

- **Se detecta y se informa, nunca se envía** (001 FR-033): enviar un formulario es una acción, no una
  lectura. El salto pasa a `form-submit` («Envío de formulario (detectado, no enviado)»), con su
  `method` y su `location` (la dirección del formulario, resuelta como el navegador: `<base>`,
  `action` vacío como la propia página, `GET` por defecto), y la cadena termina con el motivo
  `form-submit` y `final: null`. Nunca se pide esa dirección. Smart Check da «incompleto» (fila
  `chain-form-submit`) y muestra `destination.formDomain`; **URL Reputation busca también la dirección
  del formulario** (decisión de la persona, 2026-12-18), y si está listada manda el rojo. Catálogo
  1.14.0, contrato 1.22.0 (los números que la etapa C de la 016 reservó y nunca publicó).
- **Qué cuenta** (`packages/core/src/tools/inspect/form.ts`): `submit()` sin argumentos o
  `requestSubmit()` sobre un formulario que se identifica sin ejecutar código, al cargar, con la regla
  de la 013 **más** los manejadores de `load` y `DOMContentLoaded` y el `onload` de `<body>`. No cuentan
  `onclick`, una función que solo se define, `$("#f").submit(handler)`, `target` a un marco o
  `_blank`, ni `method="dialog"`. Si no se puede saber qué formulario, el salto va **sin dirección**.
  Las utilidades de scripts viven en `script.ts`, compartidas con `logic.ts`.
- **Precedencia medida en Chrome 159** (T003, `validation/browser-order.md`): **toda navegación por
  script al cargar** (envío de formulario o asignación a `location`, literal o calculada) gana a `meta
  refresh` y a la cabecera `Refresh`, salvo si va en un temporizador más largo; entre ellas, la primera
  del script. Para la asignación a `location` es una **corrección de la 001** que la persona decidió el
  2026-12-18 (T022a, nota en 013 FR-012): hasta entonces ganaba el `meta`. Safari no se probó (falta
  activar su automatización).
- **De los campos no se lee nada**, ni nombres ni valores: solo las etiquetas `<form>` y `<base>`.
  `form-privacy.test.ts` lo vigila en las respuestas, el historial, los informes y el registro.
- **SC-003** (`validation/real-forms.md`): 0 de 34 páginas reales con formularios de la persona en
  `form-submit`; 9 de 11 réplicas de formularios autoenviados legítimos (SAML, OpenID Connect
  `form_post`, 3-D Secure, pasarelas) pasan a «incompleto», el coste aceptado. `www.reddit.com/login/`
  sirvió al analizador una verificación anti-robots que se envía sola: un verdadero positivo. Un
  script externo (SimpleSAMLphp) no se ve.

**El seguimiento dentro del fragmento** (`specs/018-fragment-tracking`) está **publicada** desde el
2026-12-20 (`production` en `f16be9a`; contrato 1.23.0) y es la feature activa de Spec Kit. Se hizo en
local el mismo día, con las puertas de calidad en verde. Es la candidata T4 del
compendio de seguimiento, la última sin hacer. Enmienda la 001 (Smart Cleaner FR-010 y FR-014,
Explain URL FR-051, URL Diff FR-041) y precisa la 011 (FR-012), sin herramientas, endpoints, reglas ni
peticiones nuevas; **el catálogo no cambia de versión** (1.14.0), el contrato pasa a la **1.23.0**:

- **Forma estricta** (FR-001, `packages/core/src/url/fragment.ts`): un fragmento se lee como consulta
  solo si no está vacío, no empieza por `/` ni `!`, no contiene `:~:` y **cada** parte separada por `&`
  es `nombre=valor` con nombre. Si no, se conserva entero: las rutas de aplicación
  (`#/carrito?utm_source=x`) conservan su seguimiento a propósito. `fragmentParams` parte con el mismo
  `parseQuery` de la consulta.
- **Smart Cleaner** filtra el fragmento en el mismo `cleanParams`, con las mismas reglas, modos y
  `keep` (por nombre, en los dos sitios). Cada parámetro quitado lleva `location` (`query` o
  `fragment`; `RemovedItem.location`, opcional, para que valgan las respuestas guardadas antes). Las
  reglas por sitio de `max` (forma canónica, `query: "drop"`) **no miran el fragmento**. Lo que queda
  conserva su texto original; si no queda nada, la salida va sin `#`.
- **Explain URL** añade una parte `fragment-param` por parámetro (`explain.part.param.tracking` o el
  código nuevo `explain.part.fragment.param`); **URL Diff** con `ignoreTracking` los ignora. Smart
  Check lo hereda sin cambios y su nivel no cambia.
- Medido con el catálogo real (`apps/api/tests/unit/clean-fragment.test.ts`): el 100 % de 32 casos con
  seguimiento en el fragmento, 0 cambios en 103 fragmentos legítimos y en las 224 URLs de
  `explain/legit.json`, comparadas con su salida de antes (`fixtures/clean/legit-baseline.json`).
  `ga-allow-anchor` es de legado (analytics.js) y `#xtor=` no tiene fuente del proveedor comprobada
  (`validation/fixtures-sources.md`).

**Catálogo 1.11.0**, hecho en local el 2026-12-15 y publicado el 2026-12-16: T1, T2, T3, T5 y T7 del compendio de
seguimiento, sin spec, porque son reglas nuevas (MINOR). `tracking.x-share` (`s` y `t`, solo en X;
regla nueva, porque ampliar `tracking.twitter-share` sería MAJOR), `tracking.adobe-mc` y
`tracking.xtor`, globales, y `tracking.affiliate-networks` en `max` (`awc`, `cjevent`, `sscid`, `tduid`,
`ranSiteID`, `ranEAID`; no `clickid` ni `aff_id`, genéricos). `packages/rules/tests/signatures.test.ts` garantiza que ninguna regla toca
los parámetros de una URL firmada (AWS, CloudFront, Google Cloud Storage, Azure) ni los nombres
genéricos de firma. Precisa la 012 (research R7): `secret-token` ignora un nombre del catálogo solo
donde su regla se aplica, así que `?t=…` con forma de token sigue avisando fuera de X.

**El alemán suizo en la web** (`specs/014-swiss-german-ui`) está **implementado en local** con las
puertas de calidad en verde (2026-12-13). Ya no es la feature activa de Spec Kit: lo es la 015.
Enmienda FR-007 de la 001: la web está en español, inglés y alemán estándar suizo (de-CH):

- `/de/` tiene las mismas páginas que `/es/` y `/en/`, con `lang="de-CH"`, «ss» y nunca «ß» (una prueba
  lo impide). La raíz lleva a `/de/` con cualquier alemán del navegador (también `gsw`), a `/es/` con
  español y a `/en/` con todo lo demás o sin JavaScript. La 404 es trilingüe.
- El selector son **tres banderas SVG propias** (`apps/web/public/flags/`: Suiza, Reino Unido y
  México), con el nombre de cada idioma en sí mismo en `alt` y `title`.
- **Solo la web.** La API (`?lang`), los correos y los informes siguen en español e inglés: `Lang`
  (`es | en | de`) es el de la web y `ApiLang` (`es | en`) el del contrato, y `toApiLang('de')` da
  `'en'`. Lo que llega de la API a `/de/` se ve en inglés. El contrato `/v1` no cambió.
- **Está publicada** desde el 2026-12-13 (`production` en `5c3f378`), y la persona decidió el
  2026-12-15 mantenerla así: las dos revisiones se hacen con la web en línea. Siguen pendientes la del
  alemán por una persona nativa o con dominio de de-CH (**T040**, preparada en
  `validation/translation-review.md`; la traducción inicial es de Claude) y la legal de la cruz suiza
  y del escudo mexicano simplificado (`validation/flags.md`). Las correcciones que salgan se publican
  como cualquier otro cambio.

Despliegue, lo que no se deduce del código:

- La web vive en el proyecto de **Cloudflare Pages** `urlkitplatform`, creado el 2026-12-07
  (alias `urlkitplatform.pages.dev`). El panel ya no nombra Pages: sale de «Create an application»
  rellenando preset `None`, comando de build y **directorio de salida**. Si en vez de eso se deja
  que Cloudflare detecte el proyecto, el build ejecuta `wrangler deploy` y falla en la raíz del
  monorepo. `apps/web/wrangler.jsonc` quedó de ese intento y **Pages no lo usa**.
- `PUBLIC_SITE_URL` es variable del proyecto de Pages, como `PUBLIC_API_URL` (001/T115, 2026-12-21, **sin
  publicar**): da el origen al sitemap y a las direcciones canónicas, y sin ella el build de Pages
  falla. Todo enlace interno termina en barra (`pagePath`, `toolHref`): sin ella, Pages responde un 308.
- `apps/web/src/pages/404.astro` existe porque sin `404.html` el alojamiento estático responde a
  cualquier ruta desconocida con el `index.html` de la raíz y estado 200 (T112a). Es trilingüe (014) y con
  `noindex` a propósito: la ruta que falla no dice el idioma. `apps/web/scripts/serve-dist.mjs`
  imita ese comportamiento para que los e2e lo comprueben.
- `infrastructure/check-selfhosted.sh` comprueba el perfil `selfhosted` igual en local, en el VPS
  y en CI (trabajo `egress-linux`, Docker Engine en Linux). Que las reglas de salida bloquean se
  demuestra con el contador de la regla `DROP`: una conexión fallida no prueba nada, porque
  también falla sin reglas. Si cambias Compose, Caddy o egress-guard, ejecútalo.
- Las copias de PostgreSQL las hace `infrastructure/backup.sh` (cron del servidor), cifradas para un
  certificado cuya clave privada **nunca** está en el servidor, y borra las vencidas aunque la copia
  falle. Si lo cambias, ejecuta `infrastructure/check-backup.sh`. No hay destino externo, por decisión (2026-12-08).
- Se publica desde la rama `production`, no desde `main`: la web y el VPS la siguen, y solo avanza
  a commits que ya pasaron CI (`infrastructure/README.md`, "Publicar una versión").
- La web envía HSTS sin `preload` a propósito; no lo añadas. Sentry y OTLP van vacíos en
  producción: apuntarlos a un **servicio de terceros** exige antes su fila en `docs/privacidad.md`.
  Apuntar OTLP al colector del propio servidor (perfil `monitoring`) no añade destino y no la pide.

`RedisStore` se prueba contra Valkey real con `REDIS_URL=redis://localhost:6379 pnpm test`
(sin `REDIS_URL`, esa prueba se salta en local; en CI hay un servicio Valkey y, si faltara, la
suite falla en lugar de saltarse: `apps/api/tests/requires.ts`). Igual con
PostgreSQL: `DATABASE_URL=postgres://urlkit:urlkit@localhost:5432/urlkit` (cada suite crea y borra
su propia base); la prueba de copias necesita además `PG_TOOLS="docker compose exec -T postgres"`
y `PG_TOOLS_HOST=localhost:5432`. Si el 5432 está ocupado, `POSTGRES_PORT` mueve el puerto de
desarrollo. En Node 26,
`astro check` no arranca (dependencia transitiva rota); `pnpm typecheck` usa `vue-tsc`. Para e2e
con el Chrome instalado: `PW_CHANNEL=chrome pnpm test:e2e`.

Antes de implementar cualquier cosa, lee la tarea correspondiente en `tasks.md`: dice qué fichero
crear, qué debe cumplir y qué prueba la cubre.

## Documentos que gobiernan, por orden de precedencia

1. `.specify/memory/constitution.md` — diez principios irrenunciables. Prevalece sobre todo lo
   demás, incluidas las instrucciones de un plan o de este archivo.
2. `docs/arquitectura.md` — qué tecnología materializa cada principio y en qué etapa entra
   (MVP, v2, v3). Añadir un lenguaje o un servicio se justifica aquí.
3. `specs/001-mvp-url-toolkit/` — `spec.md` (qué), `plan.md` (cómo y estructura del código),
   `research.md` (R1–R21: cada decisión técnica con su razón y sus alternativas),
   `data-model.md`, `contracts/openapi.yaml`, `tasks.md`.

Si algo que vas a escribir contradice uno de estos documentos, el documento gana: dilo y pregunta
antes de desviarte.

**Los compendios de `docs/` son referencia, no gobiernan**: si contradicen una spec, gana la spec.
Reúnen las técnicas de un tema, qué mitiga ya el ecosistema y qué cubre el producto, y son el origen
de las specs que salen de ellos:

| Compendio | Candidatas (anexo A) | Qué salió de él |
|---|---|---|
| `docs/compendio-ataques-url.md` | A1–A13 | La 012 |
| `docs/compendio-acortadores-redirecciones.md` | R1–R8 | La 013 (R1, R2 y el script calculado), la corrección R8 del fragmento en los `3xx`, la 015 (R7), la 016 (R4 y R6; R3 medida y descartada) y la 017 (R5) |
| `docs/compendio-seguimiento-enlaces.md` | T1–T7 | El catálogo 1.11.0, sin spec (T1, T2, T3, T5 y T7), la etapa C de la 012 (T6) y la 018 (T4) |

Los tres tienen la misma forma: técnicas con su tabla de cobertura, recomendaciones (§9), el anexo A
de candidatas, el anexo B de principios y el **anexo C de normas** (RFC, WHATWG, W3C, Unicode o la
documentación del proveedor que respalda cada técnica; si no hay norma, lo dice). Una feature que
cambia lo que el producto cubre actualiza la fila de cobertura y la candidata del compendio en la
misma entrega (013 FR-005). Llevar una candidata a spec es decisión de la persona.

## Comandos

```bash
pnpm install                 # Node >= 24, pnpm 10
pnpm dev                     # web (4321) y api (8787) en paralelo
pnpm dev:container           # api (8787) y Valkey en contenedor + web (4321) en local
pnpm test                    # Vitest en todos los proyectos
pnpm lint                    # ESLint + Prettier --check
pnpm typecheck               # tsc --noEmit en todos los paquetes
pnpm test:e2e                # Playwright + axe: compila la web y la sirve en el 4322 (E2E_PORT), nunca reutiliza un servidor
pnpm size                    # presupuesto de JS por página (tras pnpm build)
pnpm lhci                    # Lighthouse CI
docker compose up -d         # Valkey para desarrollo
```

Una sola prueba o un solo fichero:

```bash
pnpm vitest run packages/core/tests/unit/clean.test.ts
pnpm vitest run -t "unwraps nested wrappers"
pnpm --filter @urlkit/core exec vitest run
```

La integración continua ejecuta `lint`, `typecheck`, `boundaries`, `test`, `test:e2e`, `build`,
`size` y `lhci`.
Ningún cambio se integra con alguna de esas puertas en rojo.

## Arquitectura en una pantalla

La decisión de fondo es **TypeScript en el borde, Python cuando aparezca la red**. La lógica de
URLs es obligatoriamente de cliente (privacidad, 100 ms, coste marginal cero), así que vive en
`packages/core` y se ejecuta igual en el navegador y en el servidor, con **una sola
implementación**. El análisis de red nunca puede ocurrir en el navegador, así que podría estar en
otro lenguaje; la evaluación de la v2 concluyó que Node basta y las sondas viven en
`apps/api/src/probes/` (`docs/arquitectura.md` §11).

```text
Navegador                       Servidor
isla Vue ──► core (TS)          ruta /v1 (Hono)
                                  │ valida contrato
                                  │ autentica y aplica cuotas
                                  │ mide
                                  ├─► core (TS)
                                  ├─► cliente HTTP seguro (inspect)
                                  └─► sondas de red (v2: cabeceras, TLS, DNS)
```

Cuatro de las doce herramientas (Smart Cleaner, URL Parser, URL Diff y Explain URL), y la fase 1 de
Smart Check, se ejecutan en el navegador y **la web no llama a la API** para ellas (FR-006). Redirect
Inspector, las cinco herramientas de la v2, URL Reputation, la fase 2 de Smart Check y el envío de
métricas cruzan la red.

## Reglas que es fácil romper sin darse cuenta

Estas son las que la arquitectura necesita y el código no sugiere por sí mismo. Las de dependencia
las comprueba `pnpm boundaries`, que corre en CI; el resto se revisan a mano. El grafo completo
está en `plan.md`, sección "Grafo de dependencias".

1. **El núcleo es puro.** Sin DOM, sin red, sin reloj, sin almacenamiento y sin texto para
   personas. Devuelve `{ code, params }`; los textos viven en `packages/i18n`.
2. **`packages/core` no importa `packages/rules`.** El catálogo de reglas **se inyecta**
   (`clean(url, { catalog })`). Las pruebas del núcleo usan catálogos sintéticos.
3. **La API es un adaptador delgado.** Una ruta valida, autentica, aplica cuotas, invoca, mide y
   responde — en ese orden y nada más. Decidir qué parámetro se elimina, normalizar, comparar o
   interpretar una cadena de redirecciones es lógica del núcleo. Si una corrección de producto
   solo toca `apps/api/src/routes`, está mal ubicada.
4. **Solo `apps/api/src/presentation/` puede importar `packages/i18n`**, y solo para el parámetro
   opcional `?lang`. Los códigos están siempre presentes; el texto es un añadido, nunca un
   sustituto.
   En la web, **ningún módulo de cliente importa los JSON de `@urlkit/i18n`** (ni `catalogFor`):
   cada página incrusta su catálogo en el bloque `<script type="application/json" id="uk-texts">` de
   `Base.astro`, y `lib/i18n.ts` lo lee en el navegador (014 research R1). Importarlos mete los tres
   catálogos en el JS de cada página; `pnpm size` lo nota, `pnpm boundaries` no.
5. **Nunca registres URLs, consultas ni IPs**, ni en depuración. Las trazas llevan como máximo el
   dominio registrable. Sin cookies, sin scripts de terceros.
6. **Las respuestas que dependen del catálogo declaran su versión** (`catalogVersion`). Es lo que
   hace un resultado reproducible y auditable.
7. **Los códigos de mensaje son contrato público.** Un texto se puede reescribir cuando sea; un
   código publicado no cambia de significado ni desaparece sin deprecación. El núcleo posee los
   códigos de semántica de URLs; `packages/contracts` posee los de cuota y autenticación.
8. **El catálogo de reglas se versiona aparte del código.** Regla nueva es MINOR; cambiar el
   identificador, el modo `safe`/`max` o el significado de una existente es MAJOR. Cada regla
   nueva añade al menos un caso al corpus.
9. **La protección SSRF es completa y no se entrega por partes.** Resolver, validar todas las IPs,
   conectar a la IP validada, revalidar en cada salto, `maxRedirections: 0`, sin honrar proxies de
   entorno. Sus casos viven en `tests/ssrf-vectors/` como datos: hoy los ejecutan los dos
   conectores de `apps/api` (`safeFetch` y el de TLS), y un servicio en otro lenguaje tendría que
   pasar los mismos.
10. **Pruebas primero** en el núcleo: escribe la prueba, compruébala en rojo y luego implementa.
11. **El reintento TLS con curvas clásicas no es un adorno.** Node (OpenSSL 3.5 y posteriores,
    también la imagen de producción) ofrece por defecto una clave poscuántica; algunos servidores
    cortan ese `ClientHello` más grande. Los dos conectores (`safeFetch` y la sonda TLS)
    reintentan una vez, a la misma IP validada, con `CLASSIC_GROUPS`. No lo quites ni lo
    conviertas en el primer intento: el primero debe ser el de un navegador actual (001 research
    R6, 002 research R5). En `safeFetch` el reintento cabe en los 5 s del salto por decisión: darle
    más plazo exige cambiar antes la spec de la 001.

## Flujo de trabajo

El proyecto sigue Spec Kit: especificación → aclaración → plan → tareas → implementación, con las
skills `speckit-*`. No improvises funcionalidad que no esté en la spec; si falta algo, se añade a
la spec primero.

- Las tareas con sufijo de letra (`T005a`) se añadieron después de las enmiendas de la
  constitución. **No renumeres tareas**: otras se refieren a ellas ("makes T017 pass").
- **Tú no commiteas** (ver "Reglas de operación"). La persona agrupa los cambios en commits por
  tarea o grupo lógico; tú dejas el árbol de trabajo listo y enumeras lo que has tocado.
- Toda dependencia o capa de infraestructura nueva se justifica en el plan antes de añadirla
  (Principio VII).

## Lo que todavía no existe y no hay que crear

- **Equipos con varias cuentas, más de un plan de pago y avisos al terminar un lote**: llegan en partes
  posteriores de la v3. La base de datos ya existe (PostgreSQL, ver "Estado actual") y solo guarda
  organizaciones, resúmenes de claves, recuentos de uso, lotes, cuentas e historiales; URLs, solo las
  de los lotes, durante su plazo, y las que cada persona guarda en su historial; datos personales,
  solo la dirección de cada cuenta. Los informes no se guardan, y de los pagos solo se guarda el estado
  de cada suscripción, nunca datos de pago.
- **`services/probes/` (Python)**: no entró en la v2, porque Node resolvió su alcance
  (`docs/arquitectura.md` §11). Solo se crea si una necesidad futura reabre esa sección. No hay
  código Python de producción.
- **Suites en `tests/` de la raíz**: solo para lo que cruza dos despliegues o dos lenguajes. En el
  MVP, ese directorio contiene únicamente `ssrf-vectors/`, que son datos.
---

## 1. Think Before Coding
Don't assume. Don't hide confusion. Surface tradeoffs.

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them.
- If a simpler approach exists, say so.
- If something is unclear, stop. Name what's confusing.

## 2. Simplicity First
Minimum code that solves the problem. Nothing speculative.

- No features beyond what was asked.
- No abstractions for single-use code.
- No “flexibility” that wasn't requested.
- No error handling for impossible scenarios.
- If 200 lines could be 50, rewrite it.

## 3. Surgical Changes
Touch only what you must. Clean up only your own mess.

- Don't “improve” adjacent code or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice dead code, mention it — don't delete it.

## 4. Goal-Driven Execution
Define success criteria. Loop until verified.

Transform tasks into verifiable goals:
- “Add validation” → “Write tests, then make them pass”
- “Fix the bug” → “Reproduce it in a test, then fix”
- “Refactor X” → “Ensure tests pass before and after”
