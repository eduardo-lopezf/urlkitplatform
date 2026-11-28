# Research: reputación de enlaces (010)

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Fecha**: 2026-11-27

Cada decisión con su razón y sus alternativas. Las condiciones que la spec fija y que este documento
no reabre son FR-020 (nada que identifique el enlace sale del servidor) y FR-030 (solo fuentes
gratuitas que permitan el uso comercial).

## R1 — Qué fuentes se consultan

**Decisión**: tres fuentes iniciales, las tres descargables y con licencia abierta. Ninguna se activa
hasta que la tarea de licencias (la primera de `tasks.md`) deje registrada la comprobación de su licencia y de su procedencia en
`validation/sources.md`:

| Fuente | Qué publica | Licencia declarada | Coincide por |
|---|---|---|---|
| Phishing.Database | URLs y dominios de phishing activos | MIT | URL y dominio |
| TweetFeed | URLs maliciosas que se comparten en redes, actualizadas cada 15 min | CC0 1.0 | URL |
| OverPhish | dominios de phishing, a diario | CC0 | dominio |

**Razón**: FR-020 y FR-030 juntas dejan fuera todo servicio que se consulta enviando la URL o el dominio,
y todo el que solo permite el uso no comercial. Una lista descargable con licencia MIT o CC0 cumple las
dos de forma trivial, porque la consulta es local.

**Descartadas**, con la causa que se registra en `validation/sources.md`:

- **Google Safe Browsing**: sus condiciones la limitan al uso no comercial. La alternativa comercial
  (Web Risk) es de pago, y FR-030 la excluye.
- **URLhaus, ThreatFox y MalwareBazaar** (abuse.ch): según sus condiciones de uso, el acceso gratuito
  es solo sin ánimo de lucro, y el uso comercial necesita una suscripción de Spamhaus.
- **OpenPhish Community**: no hay condiciones publicadas que permitan el uso comercial del feed
  gratuito; los planes de pago son la vía comercial.
- **Spamhaus DBL**: se consulta por DNS con el dominio (incumple FR-020) y es gratis solo para un uso
  no comercial de poco volumen.
- **Lista de CERT Polska**: no publica una licencia abierta. Se puede reconsiderar si CERT Polska la
  confirma por escrito.
- **PhishTank**: el registro de aplicaciones está cerrado, y sus condiciones de redistribución son
  propias.
- **Listas con licencia CC BY-NC** (por ejemplo, Phishing Army): no comerciales.

**Resultado de la comprobación (T001, 2026-11-27)**: solo TweetFeed es activable, con su JSON
`/v1/month/url`, que trae la categoría. Phishing.Database no declara la procedencia y no está al día.
OverPhish agrega fuentes descartadas. La persona decidió seguir solo con TweetFeed
([validation/sources.md](./validation/sources.md)).

**Riesgo conocido**: una lista con licencia MIT o CC0 puede incorporar datos de otras fuentes que tengan
sus propias condiciones. La tarea de licencias comprueba de dónde salen los datos de cada fuente y no la activa si
alguno procede de una fuente descartada. La cobertura de las tres juntas es menor que la de un servicio
comercial; la spec (Assumptions) dice que ampliarla es una decisión de producto que la reabre.

**Alternativas**: consultar un servicio con prefijos de huellas (el modelo de Safe Browsing v4 o v5).
Cumpliría FR-020, pero los servicios que lo ofrecen son de pago o no comerciales (FR-030).

## R2 — Dónde viven los datos de las listas

**Decisión**: en la memoria de cada proceso que ejecuta herramientas (la API y `batch-worker`). Un
refresco de cada fuente descarga su fichero cada `refreshMinutes` (catálogo, R4) con una variación
aleatoria del ±20 %, y lo convierte en una **instantánea**. La instantánea guarda las claves de la
lista como huellas SHA-256 truncadas a 8 bytes, ordenadas en un único `Buffer`, y se consulta por
búsqueda binaria. Cada fuente conserva su última instantánea buena; si una descarga falla, se queda
con la anterior y la marca con la fecha de sus datos.

**Razón**:

- El Principio IV exige servicios sin estado: una instantánea se reconstruye sola desde la fuente, no
  es un estado del producto.
- En memoria la consulta tarda microsegundos, sin red, así que no toca los presupuestos de SC-001 ni
  los de Security Analysis.
- Con 8 bytes por entrada, un millón de entradas ocupan 8 MiB. La probabilidad de que una URL no
  listada coincida por azar con una de un millón es de unos 5·10⁻¹⁴ por consulta.
- No se guarda ninguna URL de las personas (FR-022, FR-023): solo las de las listas, que no son datos
  de las personas.

**Alternativas**:

- **Valkey compartido**: un solo refresco para todos los procesos, pero cada consulta cruzaría la red.
  Valkey es una caché de cuotas que se puede vaciar, y volver a cargar desde las fuentes no es más
  barato que tenerlas en memoria.
- **Tabla en PostgreSQL**: sin `DATABASE_URL`, las herramientas anónimas tienen que seguir
  funcionando (003), y la reputación es una herramienta anónima.
- **Un proceso aparte que escriba ficheros en un volumen**: es infraestructura nueva sin necesidad
  (Principio VII).
- **Un `Set` de cadenas**: es lo más simple de escribir, pero ocupa del orden de 10 veces más memoria
  con listas de cientos de miles de URLs.

## R3 — Protección de las personas en el refresco (FR-020, FR-025)

**Decisión**:

- El refresco lo programa un temporizador de cada proceso, sin relación con las peticiones: ni su
  momento ni su contenido dependen de lo que se ha comprobado.
- Cada descarga pide el fichero entero, sin parámetros, con el `User-Agent` del producto y sin cookies.
- Una consulta nunca provoca una descarga, ni siquiera si la instantánea falta o está desactualizada.

**Razón**: así lo único que una fuente puede ver es que una IP de URLkit descarga su lista cada cierto
tiempo. Es lo que `docs/privacidad.md` declarará en su fila.

**Alternativa**: refrescar bajo demanda cuando la instantánea caduca. Correlacionaría las descargas con
la actividad del servicio, y FR-025 lo prohíbe.

## R4 — Las fuentes como datos versionados (FR-010, FR-012)

**Decisión**: las fuentes se declaran en el catálogo de reglas, en
`packages/rules/data/reputation/sources.json`, con su JSON Schema, y el catálogo pasa a la versión
**1.4.0** (MINOR). Cada fuente declara:

- `id` estable, nombre, licencia y página de la fuente;
- las URLs de sus ficheros y el formato de cada uno: `url-lines`, `domain-lines` o `tweetfeed-json`, este último añadido el 2026-11-27 para leer la categoría de TweetFeed (`validation/sources.md`, decisión 2);
- cómo se traduce su categoría a la de URLkit (`categoryMap`, con `other` como valor por defecto);
- `refreshMinutes`, el procedimiento de retirada (`removal`, FR-052) y si admite direcciones IP.

Los criterios comunes van en `packages/rules/data/reputation/criteria.json`: la antigüedad máxima
(`staleAfterHours: 24`) y las gravedades de `reputation.listed.url` (alta) y
`reputation.listed.domain` (media).

Lo que se compila es la declaración de las fuentes, no su contenido. Cada resultado declara
`catalogVersion` y, para cada fuente, `dataAsOf`: la cabecera `Last-Modified` de la descarga. **Una
descarga sin `Last-Modified` se rechaza** (decisión del 2026-11-27, `validation/sources.md`, decisión 3):
usar la hora de la descarga haría parecer reciente una lista parada. Las descargas son condicionales
(`If-None-Match` con el `ETag` anterior), como pide TweetFeed; un `304` conserva la instantánea.

**Razón**: el Principio X ya trata así los criterios versionables, como los de la 002. Añadir una
fuente es MINOR; retirarla o cambiar su `categoryMap` es MAJOR (FR-012). Las URLs de los ficheros son
datos y no van en variables de entorno.

**Alternativa**: un fichero de configuración del despliegue. Sacaría las fuentes del versionado y de
la prueba de esquema.

## R5 — Formas canónicas y coincidencias (FR-001, FR-005)

**Decisión**: el núcleo calcula las claves de un objetivo con una función pura,
`reputationKeys(url)`, a partir del análisis WHATWG que ya existe:

- **Clave de URL**: host en ASCII y en minúsculas, puerto si no es el predeterminado, ruta y consulta.
  No lleva esquema, fragmento ni credenciales. Una ruta vacía se escribe `/`.
  - Se ignora el esquema porque una misma página de phishing se sirve con `http` y con `https`, y las
    listas no lo distinguen de forma fiable.
  - Se conserva la consulta porque en muchos kits de phishing es lo que identifica la página.
- **Claves de dominio**: el host y cada dominio padre hasta el dominio registrable (`a.b.example.com`
  → `a.b.example.com`, `b.example.com`, `example.com`), nunca el sufijo público.

Al cargar una lista, el adaptador pasa cada línea por la misma función del núcleo, así que las dos
formas coinciden por construcción. Una línea que no se puede analizar se descarta y se cuenta.

Una coincidencia **por URL** solo sale de las listas de URLs. Una coincidencia **por dominio** solo sale
de las listas de dominios. Nunca se deduce que un dominio está listado porque una de sus URLs lo esté:
en un alojamiento compartido, eso marcaría a todos sus clientes (spec, Assumptions, «Gravedad»).

Un host que es una IP literal produce la clave de URL y una clave de dominio con la IP, que solo se
consulta en las fuentes con `matchesIp: true`. En las demás, ese objetivo queda `not-applicable`.

**Razón**: SC-004 exige que las variantes equivalentes den el mismo resultado. Tener una sola
implementación del análisis de URLs es la consecuencia no negociable de `docs/arquitectura.md` §1.

**Alternativa**: guardar cada línea tal cual y probar varias variantes en cada consulta. Es frágil y
no cubre el IDN.

## R6 — Reparto entre núcleo y adaptador (Principio VIII)

**Decisión**:

- **Núcleo**, `packages/core/src/tools/reputation/`:
  - valida la entrada y calcula las claves (R5);
  - con la cadena de redirecciones y las observaciones de las fuentes, construye el resultado: por
    salto y por fuente, `listed`, `not-listed`, `not-consulted` (con motivo) o `not-applicable`;
  - marca como desactualizado lo que pasa de `staleAfterHours`, usando el `observedAt` que recibe,
    nunca el reloj;
  - gradúa los hallazgos con el catálogo.
- **Adaptador**, `apps/api/src/probes/reputation/`:
  - descarga las fuentes, mantiene sus instantáneas y responde a `lookupReputation(keys)` con lo que
    contiene cada una, sin interpretarlo.

`ToolContext` gana `lookupReputation`. La cadena de redirecciones es la `fetchChain` de la 002, sin
cuerpo y con los límites de Redirect Inspector (FR-006). En Security Analysis se aprovecha la cadena
que ya se obtiene, sin una segunda petición.

**Razón**: la misma división que en la 002 («las sondas observan, el núcleo interpreta»). Se prueba con
observaciones sintéticas y sin red.

## R7 — Security Analysis (FR-035 a FR-037)

**Decisión**:

- `ReviewParts` gana `reputation: Part<ReputationCheck>`.
- `FindingTool` gana `'reputation'` y `PartName` gana `'reputation'`.
- `scope.checked` incluye `'reputation'` si al menos una fuente se consultó, y entonces `notChecked`
  ya no la incluye. Si ninguna se consultó, o la función está desactivada, la parte queda `skipped`
  con su motivo y `notChecked` sigue diciendo `'reputation'`, con el mismo código de siempre
  (`security.not-checked.reputation`).
- La consulta en memoria no cambia los presupuestos de tiempo (6 s para la cadena y 4 s para TLS y
  DNS). Un análisis sigue contando como un solo uso.

**Razón**: en el contrato solo se añaden un valor de `enum` y una clave en `parts`, y la 002 ya
estableció que eso es una ampliación compatible. El código publicado conserva su significado
(Principio X).

**Alternativa**: un `scope.reputation` nuevo y aparte. Duplicaría lo que `checked`/`notChecked` ya
dicen.

## R8 — Activación y entornos (FR-032)

**Decisión**:

- `REPUTATION_SOURCES` es la lista, separada por comas, de los `id` de las fuentes que se activan.
  Vacía o ausente, la función está **desactivada también en producción**, igual que los pagos (009).
  Un `id` desconocido impide arrancar, para que un error de configuración no se convierta en «no
  listado».
- **Desactivada**, `POST /v1/reputation` responde `503` con el código `reputation.disabled`, y
  Security Analysis da la parte `skipped` con el mismo motivo.
- **Activada pero sin ninguna instantánea cargada todavía** (los primeros segundos tras arrancar):
  `200`, con cada fuente `not-consulted` por `reputation.source.not-loaded`. Nunca se da como «no
  listado» (FR-003).
- `REPUTATION_SNAPSHOT_DIR` (solo fuera de producción; en producción impide arrancar) lee las fuentes
  desde un directorio local en lugar de descargarlas: su propio `sources.json`, con el mismo esquema,
  declara las fuentes de prueba y sus ficheros. Lo usan e2e, el quickstart y la
  prueba de SC-005, con listas de prueba en `apps/api/tests/fixtures/reputation/`.

**Razón**: activar las fuentes es una decisión aparte del despliegue, que espera a la tarea de licencias (R1). Que no
haya ninguna activada tiene que verse, no hacerse pasar por un resultado.

## R9 — Descarga segura y defensas ante una lista rota

**Decisión**:

- La descarga usa `safeFetch` (la misma validación SSRF, la IP fijada y nada de proxies; Principio V),
  solo con `https`, a los hosts que declara el catálogo. El límite de cuerpo propio es de 64 MiB y el
  plazo, de 60 s.
- **Se rechaza una instantánea**, conservando la anterior, si:
  - está vacía;
  - tiene menos del 10 % de las entradas de la anterior;
  - más de la mitad de sus líneas no se pueden analizar.
- Las líneas de más de 8 KiB se descartan.
- El registro solo lleva el `id` de la fuente, el resultado, el número de entradas y la duración,
  nunca una URL (FR-022).

**Razón**: el contenido de una lista es un dato externo no fiable. Una descarga truncada o
envenenada no debe vaciar las coincidencias ni disparar la memoria. Aunque los hosts son fijos, el
Principio V exige la protección completa en todo lo que hace peticiones salientes.

**Alternativa**: un cliente HTTP aparte para las descargas. Sería una segunda implementación de la
salida segura.

## R10 — Cuotas, lotes, historial e informes

**Decisión**:

- **Cuotas**: un bucket nuevo, `reputation`, con los mismos valores que `inspect` en cada plan
  (`anonymous` 10/h y 50/día; `trial` 30/h y 150/día; `organization` 100/h y 1 000/día). Se refleja en
  `apps/web/src/lib/api-limits.ts`.
- **Lotes**: `bucketOf('reputation')`; `invokeTool` gana la entrada `reputation`.
- **Historial**: `TOOL_REQUESTS` y `TOOL_RESULTS` ganan `reputation`, y se guarda la respuesta 200 que
  la página ya tiene (007), sin volver a consultar.
- **Informes**: `ROW_COLUMNS.reputation = [v('final'), v('listed'), v('not_consulted'),
  c('matches')]`. Añadir una herramienta añade columnas con su prefijo propio, y eso es MINOR en
  `URLkit-Report-Format` (008).
- **SDK**: `reputation()`, generado desde el contrato. Su prueba falla si falta el método de una
  herramienta (004).
- **Métricas**: `track('reputation', …)` amplía el `enum` de herramientas de los eventos.

**Razón**: es la vía que la 005, la 007 y la 008 dejaron preparada para «una herramienta más».

## R11 — Interfaz

**Decisión**:

- Página `[lang]/reputation.astro`, con la isla `ReputationIsland.vue` y el resultado en
  `results/ReputationResult.vue` (patrón de la 007).
- El resultado muestra, por salto, una fila por fuente con el estado, la categoría y la fecha de los
  datos.
- El destino final va destacado.
- El texto de alcance se muestra siempre junto al resultado: qué fuentes se consultaron y «no estar en
  estas listas no significa que sea seguro». Va pegado al resultado, no al final de la página, por lo
  que enseñó la prueba de la 002 («Qué no se ha comprobado» quedaba lejos).
- Las URLs listadas se muestran con `InertLink`.
- El enlace de retirada de cada fuente es un enlace normal a la página de la fuente.
- `sendTo`: `inspect`, `security`, `explain` y `headers`; y `inspect`, `explain` y `security` envían a
  `reputation`.

**Razón**: Principios III y V, y FR-050 a FR-052.

## R12 — Pruebas y validación

**Decisión**:

- **Núcleo, pruebas primero**: claves canónicas con vectores de IDN, mayúsculas, puertos, fragmento,
  credenciales y consulta; interpretación con observaciones sintéticas; desactualización con
  `observedAt`; gravedades.
- **Adaptador**: un servidor HTTPS local sirve listas de prueba. Se prueban las instantáneas, el
  rechazo de una lista rota, que se conserva la última buena y que se consulta sin red.
- **SC-005**: una prueba de integración registra todas las conexiones salientes durante 200
  comprobaciones con las fuentes ya cargadas. Ninguna va a un host de las fuentes, y las descargas
  siguen su calendario fijo aunque cambie el número de comprobaciones.
- **Contrato**: el endpoint contra `openapi.json`, y Security Analysis con la parte nueva.
- **E2E con axe**: la página nueva y el hallazgo en Security Analysis, con `REPUTATION_SNAPSHOT_DIR`.
- **SC-002, fuera de CI**: un script toma 50 entradas de cada instantánea real y 50 URLs no listadas
  y comprueba que el resultado coincide con la lista. Se registra en `validation/reference-sets.md`.

**Razón**: el mismo esquema que la 002 (R13 de la 002).
