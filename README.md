# URL Pocket Knife

Herramientas de URLs rápidas, privadas y sin cuenta. Pega un enlace y obtén al instante una
versión limpia, su estructura, su explicación, su cadena de redirecciones o un análisis técnico
de su destino.

El nombre viene de «navaja de bolsillo»: una multiherramienta para trabajar con URLs. El proyecto se
llamaba **URLkit**; los identificadores del código, los paquetes (`@urlkit/*`) y las especificaciones
conservan por ahora ese nombre.

> **Estado** (2026-12-08): **en línea**. La web está en
> [urlpocketknife.com](https://urlpocketknife.com) y la API en `api.urlpocketknife.com`, en un
> servidor propio, y los escenarios de validación ya se han ejecutado contra ese despliegue. Las
> doce herramientas y la API `/v1` anónima funcionan para cualquiera, sin cuenta.
>
> Las **cuentas** funcionan desde el 2026-12-16, con el código de entrada enviado por Scaleway
> Transactional Email, y con ellas el historial y los informes personales.
>
> Lo que **todavía no está abierto**: los pagos, que están validados contra
> Stripe en modo de prueba pero desactivados en producción. Las claves de API, las cuotas por plan,
> los lotes y el SDK de TypeScript están implementados y desplegados, y con una cuenta cada persona
> ya puede crear sus propias claves. Quedan también las pruebas de usabilidad con
> personas.

## Qué resuelve

Se usan sin cuenta, gratis y con límites razonables:

| Herramienta            | Qué hace                                                                                               | Dónde se ejecuta |
| ---------------------- | ------------------------------------------------------------------------------------------------------ | ---------------- |
| **Smart Check**        | Dice en lenguaje llano qué señales de alarma tiene un enlace recibido y, si lo pides, a dónde lleva    | Ambos            |
| **Smart Cleaner**      | Quita parámetros de seguimiento y desenvuelve URLs de redirección, explicando qué se eliminó y por qué | Navegador        |
| **URL Parser**         | Descompone una URL en sus partes, permite editarlas y la reconstruye al momento                        | Navegador        |
| **URL Diff**           | Compara dos URLs por componente y parámetro                                                            | Navegador        |
| **Explain URL**        | Explica cada parte de una URL y señala avisos, con reglas fijas y sin IA                               | Navegador        |
| **Redirect Inspector** | Sigue la cadena de redirecciones desde el servidor y muestra cada salto                                | Servidor         |
| **HTTP Headers**       | Muestra las cabeceras que responde el servidor, sin devolver nunca el valor de las cookies             | Servidor         |
| **Metadata**           | Extrae el título, Open Graph y demás metadatos de la página                                            | Servidor         |
| **TLS**                | Muestra el certificado y la negociación del cifrado                                                    | Servidor         |
| **DNS**                | Consulta los registros del nombre con resolutores que validan DNSSEC                                   | Servidor         |
| **URL Reputation**     | Busca el enlace, sus saltos y su dominio en listas públicas de phishing y malware                      | Servidor         |
| **Security Analysis**  | Reúne las anteriores sobre el destino final y señala los problemas, sin dar un veredicto de «seguro»   | Servidor         |

Con una cuenta, que es opcional y se abre con un código por correo, sin contraseña:

- **Historial**: guarda el resultado de cualquier herramienta, y lo consulta, filtra, descarga o
  borra cuando quieras.
- **Informes** en HTML o CSV del historial o de un lote, generados al pedirlos y sin guardarse.
- **Claves de API** para tu organización y consumo a la vista.
- **Análisis por lotes** por la API, con su cola y su plazo de borrado.
- **Plan de pago** con más cuota, cobrado por Stripe en sus propias páginas.

## Principios de producto

- **Gratis y sin cuenta** para limpiar, analizar e inspeccionar. Sin publicidad y sin muro de
  registro: la cuenta solo añade historial, claves y más cuota.
- **Las URLs no salen de tu navegador** en las cuatro herramientas locales. Las demás necesitan
  servidor porque alguien tiene que conectarse al destino por ti, y así el destino ve nuestra
  petición, no tu IP.
- **Sin cookies, sin seguimiento, sin banner de consentimiento.** La medición es agregada y
  anónima.
- **Solo se guarda lo que pides guardar**: un análisis en tu historial, o un lote de tu
  organización mientras se analiza. Los registros del servidor nunca contienen URLs, consultas ni
  IPs. El único dato personal es el correo de cada cuenta, y URL Pocket Knife no recibe datos de pago.
- **API pública documentada** para las doce herramientas, anónima con límites o con clave y
  cuota por plan.

Los compromisos de privacidad, en detalle y con lo que implican, están en
[docs/privacidad.md](docs/privacidad.md).

## Arquitectura

Un núcleo TypeScript puro implementa la lógica de URLs y se ejecuta igual en el navegador y en el
servidor, con una sola implementación. La web es estática (Astro con islas Vue 3) y se sirve desde
CDN. La API es un servicio Node (Hono) que expone las herramientas en `/v1`, hace las sondas de red
con su protección SSRF y guarda en PostgreSQL las organizaciones, las claves, las cuentas, los lotes
y el historial; los contadores de cuota van en Valkey. Los lotes los analiza `batch-worker`, otro
proceso de la misma imagen.

El documento completo, con la pila por etapas y las decisiones de frontera, está en
[docs/arquitectura.md](docs/arquitectura.md).

```text
packages/core        Lógica pura de URLs (navegador + servidor)
packages/rules       Catálogo de reglas de limpieza y fuentes de reputación, versionado aparte
packages/contracts   Esquemas de /v1 y OpenAPI generado
packages/i18n        Textos es/en por código de mensaje
packages/ui          Tokens de diseño y componentes Vue
packages/sdk         Cliente TypeScript de la API, generado desde el contrato (Apache 2.0)
apps/web             Astro estático + islas Vue
apps/api             Node + Hono: API /v1, sondas de red, batch-worker y CLI de administración
```

## Desarrollo

Requisitos: Node >= 24 y pnpm 10. Docker es opcional en desarrollo: sin `REDIS_URL` la API
guarda los contadores de cuota en memoria, y sin `DATABASE_URL` ni `SMTP_URL` las claves, los
lotes y las cuentas quedan desactivados (en producción son obligatorios).

```bash
pnpm install
docker compose up -d   # opcional: Valkey (6379), PostgreSQL (5432) y Mailpit (8025); ver .env.example
pnpm dev
```

La web queda en `http://localhost:4321` y la API en `http://localhost:8787`. Los códigos de acceso
a la cuenta llegan a la bandeja de Mailpit, en `http://localhost:8025`.

Para probar la API como en producción (contenedor con Valkey) y la web en local, usa
`pnpm dev:container` en lugar de `pnpm dev`. Construye la imagen si hace falta, arranca la API y
Valkey con `docker compose --profile full`, y después la web. Si no defines `QUOTA_SECRET`, genera
uno aleatorio. La web se cierra con Ctrl+C (o `pnpm --filter @urlkit/web exec astro dev stop` si
Astro la dejó en segundo plano) y los contenedores siguen en marcha:
`docker compose stop api` libera el puerto 8787 para volver a `pnpm dev`.

Las pruebas de extremo a extremo usan el Chromium de Playwright; para usar el Chrome instalado:
`PW_CHANNEL=chrome pnpm test:e2e`.

Guía de contribución y puertas de calidad: [CONTRIBUTING.md](CONTRIBUTING.md).

## Documentación

| Documento                                                                                  | Para qué                                                               |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| [.specify/memory/constitution.md](.specify/memory/constitution.md)                         | Los principios irrenunciables del proyecto                             |
| [docs/arquitectura.md](docs/arquitectura.md)                                               | Arquitectura, pila por etapas y fronteras                              |
| [docs/privacidad.md](docs/privacidad.md)                                                   | Qué se mide, qué se guarda, qué no y por qué                           |
| [docs/compendio-ataques-url.md](docs/compendio-ataques-url.md)                             | Técnicas de ataque por URL, qué mitiga el ecosistema y qué el producto |
| [docs/compendio-acortadores-redirecciones.md](docs/compendio-acortadores-redirecciones.md) | Acortadores y redirecciones: abusos, mitigaciones y cobertura          |
| [docs/compendio-seguimiento-enlaces.md](docs/compendio-seguimiento-enlaces.md)             | Seguimiento en enlaces: qué cuenta cada parámetro y qué se limpia      |
| [infrastructure/README.md](infrastructure/README.md)                                       | Despliegue autogestionado y publicación de versiones                   |
| [specs/](specs/)                                                                           | Especificación, plan, decisiones y tareas de cada parte (001–018)      |
| [SECURITY.md](SECURITY.md)                                                                 | Cómo reportar una vulnerabilidad                                       |

## Hoja de ruta

Las tres etapas están implementadas, y desde el 2026-12-07 la web y la API están **desplegadas en
su dominio definitivo**.

- **MVP** ([001](specs/001-mvp-url-toolkit/)) — las cinco herramientas, gratis y sin cuenta, con
  API anónima documentada.
- **v2** ([002](specs/002-v2-network-analysis/)) — análisis técnico avanzado: DNS, TLS,
  cabeceras HTTP, metadatos y seguridad.
- **v3** — plataforma: claves de API y cuotas por plan ([003](specs/003-api-keys/)), SDK de
  TypeScript ([004](specs/004-typescript-sdk/)), análisis por lotes
  ([005](specs/005-batch-analysis/)), cuentas ([006](specs/006-user-accounts/)), historial
  ([007](specs/007-analysis-history/)), informes ([008](specs/008-analysis-reports/)), API de pago
  ([009](specs/009-paid-plans/)) y reputación ([010](specs/010-url-reputation/)).
- **Smart Check** ([011](specs/011-smart-check/)) — la duodécima herramienta: comprobación en
  lenguaje llano de un enlace recibido por un mensaje, en la página de inicio.
- **El final de una cadena de redirecciones** ([013](specs/013-chain-endings/)): la cabecera `Refresh` es un salto, y una página de verificación anti-robots o una
  redirección por script calculado dejan la cadena incompleta en lugar de tomarse por el destino
  ([docs/compendio-acortadores-redirecciones.md](docs/compendio-acortadores-redirecciones.md),
  candidatas R1 y R2). Con ella se corrigió también R8: una redirección `3xx` sin fragmento
  conserva el del enlace, como manda RFC 9110.
- **Alemán suizo en la web** ([014](specs/014-swiss-german-ui/)): `/de/` con las mismas páginas que
  `/es/` y `/en/`. Publicado desde el 2026-12-13; la revisión del alemán por una persona nativa
  (T040) y la revisión legal de las banderas se hacen con la web en línea.
- **Desenvolver Proofpoint URL Defense** ([015](specs/015-proofpoint-unwrap/)): Smart Cleaner,
  Explain URL y Smart Check leen sin red el destino de las versiones 1, 2 y 3 de `urldefense`
  ([docs/compendio-acortadores-redirecciones.md](docs/compendio-acortadores-redirecciones.md),
  candidata R7). Publicado el 2026-12-16 (catálogo 1.12.0).
- **Lo que dice el recorrido de una cadena** ([016](specs/016-chain-behavior/)): Redirect Inspector
  y Smart Check dicen cuántos dominios distintos recorre un enlace (R4) y distinguen el bucle de
  redirecciones en el que el sitio exige cookies (R6), que Smart Check da por incompleto. Publicado
  el 2026-12-18 (catálogo 1.13.0, contrato 1.21.0). Reconocer un acortador por su
  comportamiento (R3) se midió con enlaces reales y se descartó: marcaba también dos de cada tres
  cambios de dominio legítimos.
- **El formulario que se envía al cargar** ([017](specs/017-auto-submit-form/)): Redirect Inspector
  detecta la página que envía sola un formulario, lo informa sin enviarlo y da la cadena por
  incompleta; Smart Check dice a qué sitio lo enviaría y URL Reputation busca esa dirección (R5).
  Publicado el 2026-12-19 (catálogo 1.14.0, contrato 1.22.0). El orden entre el envío y las demás
  redirecciones se midió en Chrome; en Safari y Firefox está sin probar.
- **El seguimiento dentro del fragmento** ([018](specs/018-fragment-tracking/)): Smart Cleaner quita
  también los parámetros del catálogo que van detrás de `#` cuando el fragmento tiene forma de
  consulta (`#utm_source=x&…`, `#xtor=…`), y dice que estaban «en el fragmento»; Explain URL los
  describe y URL Diff los ignora con «ignorar parámetros de seguimiento». Las rutas de aplicación
  (`#/…`, `#!/…`) y los fragmentos de texto (`#:~:text=`) no se tocan. Publicado el 2026-12-20
  (contrato 1.23.0; el catálogo no cambia).

Pendiente:

- Abrir los pagos: el precio está decidido (29 USD al mes, impuestos incluidos) y la cuenta real de
  Stripe está configurada desde el 2026-12-20; las condiciones del servicio están en vigor desde el
  2026-12-21, aprobadas sin revisión jurídica previa. Faltan su URL en los datos públicos de Stripe,
  lo que exige vender como persona física en México ([seller.md](specs/009-paid-plans/validation/seller.md)), el
  registro fiscal en Stripe (su tipo lo decide el contador; sin él no se calcula el IVA) y, al final,
  las tres variables de Stripe en el `.env` del servidor.
- Las pruebas de usabilidad con personas. Los tiempos en producción ya están todos medidos: la v2 el
  2026-12-02, URL Reputation el 2026-12-05, la fase 2 de Smart Check el 2026-12-17 y la fase 1
  el 2026-12-18, todas por debajo del objetivo.

Señales nuevas de URL ([012](specs/012-url-signals/)), con las **tres etapas publicadas** (2026-12-15): los huecos del catálogo que salieron de cruzar las señales actuales con las técnicas de ataque conocidas
([docs/compendio-ataques-url.md](docs/compendio-ataques-url.md)): nueve señales en tres etapas,
según lo que necesita cada una (candidatas A2, A3, A5, A7–A12; A1 y A6 se descartaron). La etapa A
(caracteres invisibles, barra invertida y URL en el fragmento: A2, A5 y A12) y la B (separadores
Unicode, esquemas de aplicación y plataforma compartida: A3, A8 y A11) están hechas, y también la C
(destino codificado, formas de carga y token o dato personal aparente: A7, A9 y A10), que cubre
además el identificador por destinatario sin nombre conocido (T6 del compendio de seguimiento),
como aviso y no como limpieza. El umbral de entropía del token aparente se decidió con los falsos
positivos medidos sobre 219 URLs legítimas.

Candidatas de los compendios **sin spec**, que entran solo si la persona lo decide:

- Del de seguimiento ([docs/compendio-seguimiento-enlaces.md](docs/compendio-seguimiento-enlaces.md)):
  ninguna. T4, los parámetros dentro del fragmento, es la [018](specs/018-fragment-tracking/). T1,
  T2, T3, T5 y T7 están hechas en el catálogo 1.11.0, publicado el 2026-12-16: `s` y `t` del botón de
  compartir de X, Adobe `adobe_mc`, AT Internet `xtor`, las redes de afiliación en modo `max` y una
  prueba de que ninguna regla toca parámetros de firma.
- Del de ataques ([docs/compendio-ataques-url.md](docs/compendio-ataques-url.md)): ninguna. Nueve
  son las señales de la [012](specs/012-url-signals/), A13 estaba hecha desde la 001, y A1 y A6 se
  descartaron (un subdominio con el nombre de otro sitio y el combosquatting). A4 nunca se asignó.
- Del de acortadores ([docs/compendio-acortadores-redirecciones.md](docs/compendio-acortadores-redirecciones.md)):
  ninguna. R4 y R6 están hechas con la [016](specs/016-chain-behavior/), R3 se descartó en ella, R5 es
  la [017](specs/017-auto-submit-form/) y R7 la [015](specs/015-proofpoint-unwrap/).

Lo siguiente de la v3, que **aún no está especificado** y por tanto no existe en el código:
equipos con varias cuentas por organización, más de un plan de pago y avisos al terminar un lote.

## Licencia

[Functional Source License 1.1, con Apache 2.0 como licencia futura](LICENSE.md)
(`FSL-1.1-ALv2`).

- Puedes usar, copiar, modificar, autoalojar y auditar el código con cualquier fin **excepto
  ofrecer un producto o servicio que compita** con URL Pocket Knife.
- Cada versión pasa automáticamente a **Apache 2.0** dos años después de publicarse.
- No es una licencia de código abierto según la OSI: el código es público, pero con esa
  restricción temporal.

El cliente TypeScript `packages/sdk/` es la excepción: va con [Apache 2.0](packages/sdk/LICENSE),
para que quien integra URL Pocket Knife pueda usarlo en cualquier proyecto.

El catálogo de reglas es propio. Las listas públicas de parámetros de seguimiento (ClearURLs,
AdGuard) se usan solo como referencia de contraste, y cualquier dato importado requiere revisión
de licencia previa. Los vectores de Web Platform Tests se usan bajo licencia BSD-3, indicada junto
a ellos.
