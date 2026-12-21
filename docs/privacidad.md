# Privacidad: qué se guarda, qué no y por qué

**Estado**: vigente | **Fecha**: 2026-12-20

Este documento describe los compromisos de privacidad del producto y cómo se materializan. No es
un texto legal: es la descripción técnica que cualquier persona puede verificar y que el equipo
está obligado a cumplir (Principio V de la [constitución](../.specify/memory/constitution.md)).

## El compromiso, en una frase

Las URLs que escribes no se almacenan en ningún sitio, y en las cuatro herramientas locales no
llegan siquiera a salir de tu navegador. Solo se guarda lo que tú pides guardar: un análisis en tu
historial, o un lote de tu organización mientras se analiza.

## Dónde se procesa cada herramienta

| Herramienta | Tu URL sale del navegador | Por qué |
|---|---|---|
| Smart Cleaner | **No** | La limpieza es cálculo local; el catálogo de reglas se descarga una vez |
| URL Parser | **No** | Análisis local con el analizador del propio navegador |
| URL Diff | **No** | Comparación local |
| Explain URL | **No** | Reglas fijas, sin IA, ejecutadas localmente |
| Smart Check | **No**, salvo que pulses «Comprobar el enlace» | La comprobación del propio enlace usa las reglas locales de Explain URL y Smart Cleaner; el botón sigue el enlace desde nuestro servidor, como Redirect Inspector, y lo busca en las listas de URL Reputation |
| Redirect Inspector | **Sí** | Alguien tiene que seguir los saltos; si lo hiciera tu navegador, visitarías cada destino |
| HTTP Headers | **Sí** | Hay que pedir la página para ver qué responde el servidor |
| Metadata | **Sí** | Hay que leer el documento para extraer sus metadatos |
| TLS | **Sí** | Hay que conectarse al servidor para ver su certificado |
| DNS | **Sí** (solo el nombre) | Hay que preguntar a un resolutor; de una URL solo se usa el host |
| URL Reputation | **Sí** | Hay que seguir los saltos; las listas se consultan en nuestro servidor, sin enviarles nada |
| Security Analysis | **Sí** | Reúne HTTP Headers, Metadata, TLS, DNS, las listas de URL Reputation y Explain URL |

Que las cinco primeras sean locales (Smart Check, mientras no pulses el botón) no es una optimización: es el motivo por el que el producto
puede ser gratuito, instantáneo y privado a la vez.

### Qué gana Redirect Inspector siendo remoto

Al seguir la cadena desde nuestro servidor, el sitio de destino **no ve tu dirección IP, tu
navegador ni tus cookies**: ve nuestra petición. Es una ventaja de privacidad, no una concesión.
A cambio, esa URL sí llega a nuestro servidor, y sobre eso aplica todo lo que sigue.

### Las herramientas de análisis técnico

HTTP Headers, Metadata, TLS, DNS y Security Analysis funcionan igual: la petición la hace nuestro
servidor, nunca tu navegador, y se aplican las mismas reglas que a Redirect Inspector. En
concreto:

- **HTTP Headers** pide la página y te devuelve sus cabeceras. Los **valores de las cookies no se
  devuelven nunca**: ves el nombre de cada cookie y sus atributos, y su valor aparece como
  `<omitido>`.
- **Metadata** lee como máximo 1 MiB del documento y no ejecuta nada de él. La imagen de vista
  previa y los iconos se te muestran como direcciones de texto: **tu navegador no los descarga**,
  así que su servidor no recibe tu IP.
- **TLS** se conecta al servidor, completa la negociación del cifrado y cierra sin pedir nada más.
- **DNS** pregunta por el nombre a dos resolutores públicos que validan DNSSEC: **Cloudflare**
  (`1.1.1.1`) y, si no responde, **Quad9** (`9.9.9.9`). El resolutor ve el nombre consultado, pero
  llega desde la IP de nuestro servidor, **nunca desde la tuya**. No puedes elegir otro resolutor.
- **Security Analysis** hace todo lo anterior sobre el destino final del enlace, con una sola
  petición tuya y un solo uso de su límite.

Ninguna de ellas guarda el resultado: ni en una base de datos, ni en una caché, ni en los
registros.

### URL Reputation: listas consultadas sin enviar tu enlace

URL Reputation sigue el enlace desde nuestro servidor, igual que Redirect Inspector, y busca cada
salto en listas públicas de phishing y malware. **Tu enlace no se envía a esas listas ni a nadie**:

- Nuestro servidor **descarga las listas enteras** cada cierto tiempo (hoy, TweetFeed cada 30 minutos)
  y las consulta **en su propia memoria**. Buscar un enlace no hace ninguna petición a la lista.
- **Cuándo y qué se descarga no depende de lo que compruebas**: cada descarga es el fichero completo,
  a la misma dirección, en un calendario fijo. Lo único que ve la lista es que una IP de nuestro
  servidor descarga su fichero, como haría cualquiera.
- De cada lista solo se guarda en memoria una **huella corta de cada entrada**, no el texto, y nada
  de lo que comprueban las personas.
- **Security Analysis** usa las mismas listas, con la misma consulta local, sobre la cadena que ya ha
  seguido.
- Que un enlace no aparezca en las listas **no significa que sea seguro**, y la herramienta lo dice
  siempre junto al resultado.
- Mientras no se active ninguna lista (`REPUTATION_SOURCES`), la herramienta está desactivada y no se
  descarga nada.

### Smart Check: primero sin red, y la red solo si la pides

Smart Check está en la página de inicio y en su propia página. Explica en lenguaje llano qué dice un
enlace que te han enviado:

- **La comprobación del propio enlace se hace en tu navegador** y no envía nada: ni el enlace ni el
  texto que pegues. Usa las mismas reglas que Explain URL y Smart Cleaner.
- **Seguir el enlace desde nuestro servidor** para ver a dónde lleva y consultarlo en las listas de
  URL Reputation solo ocurre al pulsar «Comprobar el enlace». Antes de pulsarlo, la página avisa
  de lo que implica: un enlace de un solo uso podría gastarse, y quien lo envió podría saber que se
  visitó. Se aplica entonces todo lo dicho para Redirect Inspector y URL Reputation: las listas no
  reciben nada.
- Al pulsarlo, **solo sale el enlace elegido**, tal como llegó: nunca el resto del texto que pegaste,
  ni la versión limpia, ni la sesión de tu cuenta.
- **No se guarda ni se registra** ni el enlace ni el resultado. Smart Check no entra en los lotes, el
  historial ni los informes.

No añade ningún proveedor.

## Qué no se guarda nunca

- **Las URLs enviadas a las herramientas.** La base de datos guarda organizaciones con clave de API
  y sus recuentos de uso (ver "Claves de API para organizaciones"), sin ninguna columna en la que
  quepa una URL. La única excepción son los lotes, que una organización crea a propósito para que
  se analicen después: sus URLs se guardan como mucho 24 horas desde que el lote termina (ver
  "Análisis por lotes"). La otra es tu historial, si tienes cuenta: un análisis se guarda solo
  cuando pulsas «Guardar en el historial» y lo confirmas, y se queda hasta que lo borres (ver
  "Historial").
- **Las URLs en los registros.** Los registros estructurados del servidor excluyen por
  construcción los campos de URL, consulta y dirección IP. No es una política: es un filtro en el
  propio registrador, con una prueba que lo verifica.
- **Las trazas con contenido.** Las trazas de operación llevan como máximo el dominio registrable
  del destino, nunca la ruta, la consulta ni el fragmento.
- **Nada en el servicio de errores.** Una prueba comprueba que ningún campo de entrada llega al
  servicio de errores.
- **Tus datos de pago.** Si pagas un plan, la tarjeta, el NIF, la dirección y las facturas los
  recoge y guarda Stripe en sus propias páginas. URL Pocket Knife no los recibe nunca, y una prueba comprueba
  que ninguna columna de la base de datos podría guardarlos (ver "Pagos").

## Cookies e identificadores

**No se usan cookies.** Ninguna, tampoco técnicas. No hay banner de consentimiento porque no hay
nada que consentir.

**No hay identificadores de visitante.** No se asigna ni se almacena ningún identificador
persistente, ni en el navegador ni en el servidor. Usar las herramientas no te identifica, tengas
cuenta o no.

En tu navegador se guardan, en `localStorage`, como mucho dos cosas:

- La preferencia de "limpieza máxima", para que no tengas que volver a activarla. No se envía a
  ningún sitio.
- **Solo si entras en una cuenta**, el token de tu sesión. Lo usan las páginas de la cuenta y del
  historial (`/es/account`), y solo para hablar con la API de la cuenta. Las páginas de las
  herramientas no lo leen ni lo envían, con una sola excepción: cuando confirmas «Guardar en el
  historial», esa petición, y solo esa, lo lleva a la cuenta. Hasta que confirmas, la página ni
  siquiera carga el código que lo lee. Unas pruebas automáticas lo comprueban en cada cambio. Al
  salir, se borra.

En la página del historial, los filtros que escribes se guardan en `sessionStorage` para que sigan
ahí al volver de una entrada, y desaparecen al cerrar la pestaña. Se envían a la API de tu cuenta
para buscar en tu historial, pero no se guardan ni se registran.

Todo eso vive solo en tu dispositivo, y el producto funciona igual si lo bloqueas (sin la sesión,
simplemente no puedes entrar en una cuenta).

## Los límites de uso y la seudonimización

Redirect Inspector y cada herramienta de análisis técnico tienen su propio límite gratuito (10 usos
por hora y 50 al día cada una), que hay que poder contar sin identificar a nadie. Agotar una no
bloquea las demás. Se resuelve así:

1. De tu dirección IP se calcula un **hash con clave** (HMAC-SHA256). En IPv6 se reduce primero al
   prefijo `/64`.
2. **La clave rota cada día.** El seudónimo de hoy no se puede relacionar con el de ayer.
3. El contador vive **solo durante su ventana** (la hora o el día en curso) y caduca solo.
4. La dirección IP original no se almacena en ningún momento.

Consecuencia honesta: si compartes red con mucha gente —una oficina, una universidad, una VPN—
compartís el contador. El mensaje de límite lo explica, y las cuatro herramientas locales siguen
funcionando sin límite porque no pasan por el servidor. Si los resolutores DNS no responden, esa
consulta no cuenta para tu límite.

## Claves de API para organizaciones

Desde la v3, una organización puede usar la API con una clave que le da el equipo de URL Pocket Knife, para
tener límites mayores que los anónimos. Sin clave, todo funciona como siempre y no se guarda nada.
La web no usa claves.

De una organización con clave se guarda **solo** esto:

| Dato | Para qué | Cuánto tiempo |
|---|---|---|
| Nombre y una nota interna del equipo | Saber de quién es cada clave | Mientras exista la organización |
| Plan asignado y estado (activa o desactivada) | Aplicar sus límites | Mientras exista la organización |
| Resumen SHA-256 de cada clave, su identificador corto y sus fechas | Comprobar la clave en cada petición, sin poder reconstruirla | Mientras exista la organización; una clave revocada queda como revocada |
| Recuento diario de usos por clave y herramienta | Ver el consumo y decidir el plan | **13 meses**; después se borra solo |

No se guarda la clave completa (se muestra una sola vez, al crearla), ni datos personales de
contacto, ni ninguna URL, consulta, resultado o dirección IP de las peticiones: el recuento es un
número por día. Las claves nunca aparecen en los registros, las trazas ni el servicio de errores.

Solo el equipo de URL Pocket Knife puede ver estos datos, con una herramienta de administración que se
ejecuta en el propio servidor; no hay ninguna página ni endpoint público que los muestre. A la base
de datos solo se puede conectar desde el propio servidor.

## Cuentas

Desde la v3 puedes crear una cuenta en la web para gestionar tú mismo tus claves de la API y ver tu
consumo. **No hace falta para nada más**: las doce herramientas funcionan igual sin cuenta, y tener
una no cambia lo que se guarda al usarlas.

Se entra con un código o un enlace que llega a tu correo, sin contraseñas. De una cuenta se guarda
**solo** esto:

| Dato | Para qué | Cuánto tiempo |
|---|---|---|
| Tu dirección de correo | Enviarte el código para entrar y los avisos de la cuenta | Hasta que borres la cuenta o la cambies; la anterior no se guarda |
| Fechas de alta y de última actividad | Borrar las cuentas que nadie usa | Mientras exista la cuenta |
| Tus sesiones abiertas: un resumen SHA-256 de cada token y su último uso | Comprobar que la petición es tuya, sin poder reconstruir el token | Hasta que salgas, o 30 días sin usarla |
| Cada código o enlace pedido, con la dirección a la que se envió, como resumen | Comprobar el código o el enlace | **15 minutos** como mucho; después se borra solo |
| Tu organización, sus claves y su consumo | Lo mismo que en "Claves de API para organizaciones" | Lo mismo |

No se guardan contraseñas (no las hay), ni nombre, empresa ni ningún otro dato de perfil. Las
direcciones, los códigos y los tokens nunca aparecen en los registros, las trazas ni el servicio de
errores.

- **Quién lo ve**: tú, en la página de tu cuenta. El equipo de URL Pocket Knife ve las cuentas con la
  herramienta de administración del servidor, que solo muestra una dirección si se le pide
  expresamente.
- **Borrar la cuenta**: desde la propia cuenta, escribiendo tu dirección para confirmarlo. Se borran
  tu dirección, tus sesiones y tus códigos pendientes al momento, y tus claves dejan de funcionar en
  menos de un minuto. Tu organización queda desactivada, con sus recuentos de consumo, que ya no
  están ligados a ninguna persona y se borran a los 13 meses como el resto.
- **Cuentas sin uso**: una cuenta que pasa **24 meses** sin que nadie entre en ella ni use una de sus
  claves se borra sola, igual que si la borraras tú. Treinta días antes te avisamos por correo;
  entrar o usar una clave lo cancela.
- **Los correos** son solo los imprescindibles: el código para entrar, el código para confirmar una
  dirección nueva, el aviso a la dirección anterior cuando la cambias y el aviso de inactividad. Sin
  boletines, sin publicidad, sin imágenes remotas ni enlaces de seguimiento.
- **Las copias de seguridad** del servidor incluyen las direcciones de las cuentas que existían al
  hacerlas, y se guardan **30 días** como mucho: la dirección de una cuenta borrada desaparece
  también de ellas en ese plazo.

## Historial

Con una cuenta puedes guardar en tu historial el resultado de cualquiera de las once herramientas,
para volver a consultarlo. **No se guarda nada que no pidas**: bajo cada resultado hay un botón
«Guardar en el historial», y solo al confirmarlo se envía. En las cuatro herramientas locales es la
única vez que su URL sale de tu navegador, y el aviso te lo dice antes de confirmar.

De cada análisis guardado se guarda **solo** esto:

| Dato | Para qué | Cuánto tiempo |
|---|---|---|
| La herramienta, la URL completa y las opciones que usaste | Mostrarlo y poder volver a analizarlo | Hasta que lo borres, borres tu historial o tu cuenta |
| El resultado que viste, con las versiones de reglas y comprobaciones aplicadas | Mostrarlo como era el día que lo guardaste, sin volver a analizar | Lo mismo |
| El dominio registrable de la URL y la fecha | Buscar en tu historial | Lo mismo |

No se guarda tu dirección IP, tu navegador ni nada de la petición con la que guardas. La URL se
guarda **entera**: si llevaba un token o un dato personal, también. Por eso el aviso lo recuerda
antes de confirmar.

- **Quién lo ve**: solo tú, desde tu cuenta. El equipo de URL Pocket Knife no puede ver el contenido con la
  herramienta de administración, que solo muestra cuántas entradas tiene cada cuenta. Quien
  administra el servidor tiene, técnicamente, acceso a la base de datos, como con los lotes.
- **Cuánto tiempo**: no caduca solo. Se queda hasta que lo borras, borras la cuenta o la cuenta se
  borra por **24 meses** sin uso. Cada plan tiene un máximo de entradas (1 000 en el de prueba);
  al llegar a él se te pide que borres alguna, y nunca se borra nada por ti.
- **Descargarlo**: desde la página del historial, en un fichero JSON con todas tus entradas, cada
  una con su resultado y sus versiones. También puedes descargar un **informe** de lo que muestran
  los filtros (ver "Informes").
- **Borrarlo**: una entrada, o todo el historial, desde la página del historial. Desaparece al
  momento de la base de datos.
- **Lo que no cambia**: las URLs del historial no aparecen en los registros, las trazas ni el
  servicio de errores, igual que el resto.
- **Las copias de seguridad** sí incluyen el historial, porque es lo que pediste conservar, y se
  guardan **30 días** como mucho: lo que borras desaparece también de ellas en ese plazo.

## Análisis por lotes

Una organización con clave puede enviar a la API una lista de URLs para analizarlas con una
herramienta en segundo plano y recoger los resultados después (`/v1/batches`). La web no ofrece
lotes, y sin clave no se pueden crear.

Es, con el historial, uno de los dos casos en que se guardan URLs, y ocurre porque quien crea el
lote lo pide: para analizarlas más tarde hay que tenerlas. Se guarda **solo** esto:

| Dato | Para qué | Cuánto tiempo |
|---|---|---|
| Las entradas del lote, con sus URLs, y las opciones comunes | Analizarlas en segundo plano | **24 horas desde que el lote termina o se cancela**, y nunca más de 48 desde que se creó; después se borran solas |
| El resultado de cada entrada, que puede contener URLs (por ejemplo, la cadena de redirecciones) | Que la organización lo recoja | Lo mismo: se borra con su lote |
| Estado, herramienta, recuentos y fechas del lote | Seguir su avance | Lo mismo |
| Recuento diario de entradas analizadas por herramienta y de lotes creados | Ver el consumo y decidir el plan | **13 meses**, como el resto del consumo; es un número, sin URLs |

- **Quién puede verlo**: solo la organización, con cualquiera de sus claves activas. Para cualquier
  otra, el lote no existe. Ninguna herramienta ni pantalla muestra las entradas ni los resultados
  al equipo de URL Pocket Knife: la herramienta de administración solo enseña recuentos y fechas. Quien
  administra el servidor tiene, técnicamente, acceso a la base de datos mientras el lote existe,
  igual que a la memoria del proceso que analiza.
- **Cómo borrarlo antes**: `DELETE /v1/batches/{id}` borra el lote, sus entradas y sus resultados
  al momento, en cualquier estado. No se pueden recuperar.
- **Lo que no cambia**: las entradas de un lote no aparecen en los registros, las trazas ni el
  servicio de errores, igual que el resto de URLs. Cada entrada se analiza con la misma protección
  que su herramienta, desde nuestro servidor; el sitio analizado ve nuestra petición, no la de la
  organización.
- **Informe del lote**: mientras el lote existe, la organización puede descargar su informe (ver
  "Informes"). Generarlo no alarga el plazo del lote.

## Informes

Desde la página del historial puedes descargar un informe de las entradas que muestran los filtros,
y una organización puede pedir por la API el informe de un lote terminado (`/v1/account/history/report`
y `/v1/batches/{id}/report`). Hay dos formatos: un documento que se lee en el navegador y se
imprime o guarda como PDF desde él, y un CSV para una hoja de cálculo.

- **No se guarda**: el informe se genera en la misma petición que lo pide, con los resultados que
  ya están en tu historial o en el lote, y se entrega como fichero. No queda ninguna copia en la
  base de datos, en la caché ni en el disco, y no hay enlaces para verlo: compartirlo es enviar tú
  el fichero. Tampoco vuelve a analizar nada.
- **Qué contiene**: la fuente y los filtros, la fecha, un resumen y una fila por análisis, con la
  **URL completa**, la fecha, el resultado resumido y las versiones aplicadas. Nada más: ni tu
  dirección, ni tu IP, ni nada de la petición. Antes de descargarlo, la página te recuerda que quien
  reciba el fichero verá esas URLs.
- **Quién puede pedirlo**: el del historial, solo tu cuenta, con tu sesión; el de un lote, solo la
  organización, con una de sus claves.
- **Una vez descargado**, el fichero es tuyo y queda fuera de nuestro control: lo que pase con él
  depende de dónde lo guardes y a quién lo envíes.
- **Lo que no cambia**: el contenido de un informe no aparece en los registros, las trazas ni el
  servicio de errores. El registro solo anota que se generó un informe, de qué fuente, en qué
  formato y con cuántas entradas. El documento no ejecuta scripts ni carga nada de fuera al
  abrirlo.

## Pagos

Quien tiene cuenta puede pasar su organización al plan de pago desde la página de su cuenta. **Se
paga en las páginas de Stripe**, el proveedor de pagos: la página de pago y la de gestión de la
suscripción (facturas, tarjeta, datos de facturación y cancelación) son de Stripe, y la web de URL Pocket Knife
no carga ningún script suyo. Solo navega a ellas cuando pulsas el botón.

| Qué | Quién lo tiene | Para qué |
|---|---|---|
| Tu dirección de correo y el identificador de tu organización | URL Pocket Knife los envía a Stripe al empezar el pago | Que Stripe sepa a quién cobra y a qué organización aplicar el plan |
| Tarjeta, nombre, dirección, NIF, facturas e importes | **Solo Stripe**, que los recoge en sus páginas | Cobrar, calcular los impuestos de tu país y emitir las facturas |
| El identificador de cliente y de suscripción en Stripe, su estado (activa, cancelada, cobro fallido…), el plan y las fechas del periodo | URL Pocket Knife, en la base de datos | Aplicar los límites del plan y mostrarte el estado en tu cuenta |

- **Nada más va a Stripe**: ni URLs, ni tu historial, ni tus lotes, ni tu consumo.
- **Las condiciones del servicio** se aceptan en la página de pago de Stripe, que guarda que las
  aceptaste con el resto del pago. URL Pocket Knife no guarda nada más por eso.
- **Cuánto tiempo**: los datos de la suscripción en URL Pocket Knife se borran con tu cuenta. Borrar la cuenta
  cancela antes la suscripción, al momento y sin más cobros. Lo que la ley obliga a conservar de las
  facturas lo guarda Stripe, no URL Pocket Knife.
- **Correos de Stripe**: Stripe te escribe, a la dirección con la que pagas, 7 días antes de cada
  renovación (la ley mexicana exige avisar al menos 5 días antes), cuando falla el cobro con tu
  tarjeta y cuando está a punto de caducar. Los envía Stripe, no URL Pocket Knife, y no llevan más
  datos que los que Stripe ya tiene.
- **Cancelar**: desde «Gestionar la suscripción». Conservas el plan hasta el final del mes pagado y
  después vuelves al plan de prueba; no se borra nada de lo tuyo.
- **Lo que no cambia**: las herramientas siguen siendo gratuitas y sin cuenta. Los identificadores de
  Stripe, los importes y el contenido de sus avisos no aparecen en los registros, que solo anotan el
  tipo de aviso y el cambio de plan.
- **Mientras no se configure Stripe**, los pagos están desactivados y no se comparte nada.

## Qué se mide

Solo contadores agregados, sin etiquetas que permitan distinguir visitantes:

- Usos por herramienta y resultado: `éxito`, `error`, resultado copiado o resultado enviado a
  otra herramienta.
- Errores por herramienta y código.
- Duración de las inspecciones.

La web envía un único evento mínimo `{herramienta, resultado}` con una petición `fetch` que sigue
adelante aunque cierres la página (`keepalive`). No lleva la URL, ni identificador, ni cookie, ni
referente. No hay analítica de terceros de ningún tipo.

## Enlaces compartibles

Cuando compartes el enlace a un resultado, la URL viaja en el **fragmento** de la dirección
(`/es/clean#u=...`). Los fragmentos no se envían al servidor por diseño del protocolo, así que ese
enlace no deja rastro en nuestros registros ni en los del CDN.

Lo que sí ocurre: **quien reciba el enlace verá la URL**. La interfaz te lo advierte antes de
copiarlo.

## Lo que no podemos evitar, dicho claramente

- **Las conexiones tienen una IP de origen.** El CDN que sirve la web y el servidor de la API ven
  tu dirección IP en el momento de la conexión, porque sin ella no hay respuesta posible. No se
  almacena ni se registra; para los contadores se usa el seudónimo descrito arriba.
- **El proveedor de infraestructura existe.** La web se sirve desde un CDN y la API desde un
  servidor alquilado. El CDN puede mantener sus propios registros operativos, sobre los que aplica
  sus políticas y no las nuestras. En el servidor, el cifrado termina en nuestro propio proxy, así
  que su proveedor ve el tráfico pero no su contenido. Cuáles son y qué registran está en
  [Proveedores y qué registran](#proveedores-y-qué-registran).
- **El sitio que inspeccionas o analizas sabe que alguien lo hizo.** Verá una petición o una
  conexión de nuestro servicio, con un `User-Agent` identificable cuando es una petición web. No
  sabrá quién la pidió.
- **Los resolutores DNS ven el nombre que consultas.** Lo reciben de nuestro servidor, no de ti, y
  sin nada que te identifique.

## Proveedores y qué registran

> Tabla completa desde el 2026-12-18 (T114), con todos los proveedores del despliegue. Lo que dicen
> los proveedores se consultó el 2026-11-12, Porkbun el 2026-12-08, Scaleway el 2026-12-17 y Hetzner
> respondió por escrito el 2026-12-18 (ver [Fuentes](#fuentes-de-los-proveedores)).

| Pieza | Quién | Qué recibe de tu visita | Qué registra |
|---|---|---|---|
| Web: páginas, código y catálogo de reglas | Cloudflare Pages | Tu IP, tu navegador y la página que abres (`/es/clean`). Nunca la URL que escribes: no sale del navegador, y en un enlace compartido va en el fragmento | Cloudflare trata tu IP y los datos de la conexión para servir la página y proteger su red. Para los registros que pone a nuestra disposición actúa como encargado del tratamiento, con su acuerdo de tratamiento de datos (DPA). No publica cuánto tiempo los guarda. El dominio de la web está en Cloudflare, así que su panel muestra al menos 31 días de analítica de tráfico en el plan gratuito; no la exportamos ni la usamos. No usamos Bot Fight Mode ni Zaraz. **Web Analytics**: Cloudflare inyecta su script de analítica por defecto en los dominios que pasan por su proxy; el 2026-12-08 se desactivó esa inyección, y se comprobó que la página no la lleva y que el navegador no contacta con `static.cloudflareinsights.com`. El sitio figura dado de alta en Web Analytics porque **desactivarla exige darlo de alta**; sin script no recibe nada |
| Servidor de la API | Hetzner Cloud, un CPX22 en **Helsinki (Finlandia)**, es decir, en la Unión Europea | Tráfico cifrado: IPs, puertos y volumen. No ve rutas, consultas ni la URL que inspeccionas, porque el cifrado termina en nuestro Caddy | Actúa como encargado del tratamiento con un DPA. Su documentación dice que, con una ubicación de producto dentro de la UE, «los datos de tu servidor y los relacionados se guardan y procesan exclusivamente dentro de la UE», que las copias y las instantáneas se quedan también en la UE, y que «en general, no tenemos acceso a los datos procesados y almacenados en tu servidor». Del **tráfico de red**, según su respuesta por escrito del 2026-12-18: analiza los datos generales de los flujos de red (no el contenido, que va cifrado) y los evalúa de forma automática para detectar ataques y abusos, comparándolos con su experiencia y con patrones de referencia de bases de datos externas. Guarda esos datos de flujo **7 días como máximo**. Si detecta un abuso y nos envía un aviso, guarda esa comunicación con los datos de flujo relacionados **3 años** (§§ 195 y 199 del Código Civil alemán). Base jurídica: el contrato y su interés legítimo en la seguridad de su red (art. 6.1.b y 6.1.f del RGPD). Solo accede el personal de seguridad y de gestión de abusos. Vale igual para Helsinki que para Alemania. No detalla sus métodos de análisis, por seguridad, ni dijo si cede esos datos a terceros fuera de un requerimiento legal |
| Proxy TLS | Caddy, en nuestro servidor | La petición completa | Nada de la petición. El sitio de la API no tiene registro de accesos, y los errores llevan solo mensaje, estado y duración. Tampoco lo tiene el servidor que redirige de HTTP a HTTPS, que es otro servidor: hasta el 2026-12-02 su registro incluía la ruta y la consulta dentro de la cabecera `Location` de la respuesta, y ese día se corrigió. Comprobado el 2026-12-02 contra el servidor desplegado, y vigilado en cada ejecución de `infrastructure/check-selfhosted.sh`, cuya prueba de redirección lleva ruta y consulta a propósito |
| Contadores de cuota | Valkey, en nuestro servidor | El seudónimo del día | El contador, que caduca con su ventana |
| DNS del dominio | **Cloudflare**, DNS autoritativo de `urlpocketknife.com` desde el 2026-12-07. El nombre de la API está en modo «solo DNS»: Cloudflare resuelve el nombre y no ve ni una de tus peticiones a la API. El de la web sí pasa por su proxy, porque lo exige el alojamiento, y ya figura en la fila de arriba | Las consultas por el nombre de la API, que normalmente hace tu resolvedor y no tu dispositivo | Cloudflare **no publica** cuánto tiempo guarda las consultas a su DNS autoritativo, y se le ha preguntado sin respuesta publicada: esta tabla lo declara así en vez de prometer un plazo |
| Registro del dominio | **Porkbun**, registrador de `urlpocketknife.com`. Ya no sirve su DNS ni su aparcamiento | Nada de tu visita: no interviene cuando abres la web ni cuando usas la API | Lo que establezca su [política de privacidad](https://porkbun.com/policy/privacy). Lo que sigue pasando por él es el **reenvío del correo** del dominio (`MX` de `fwd1`/`fwd2.porkbun.com`), que no es el correo de las cuentas |
| Resolutores de la herramienta DNS | Cloudflare (`1.1.1.1`) y Quad9 (`9.9.9.9`), por DNS sobre HTTPS | El nombre que consultas, desde la IP de nuestro servidor. Nunca tu IP ni la URL completa | Cloudflare se compromete a borrar los registros de `1.1.1.1` en 25 horas y a no guardar la IP de origen salvo en un muestreo de paquetes para diagnóstico; esa IP es la de nuestro servidor. Quad9: lo que establezca su política de privacidad |
| Certificado TLS | La autoridad que usa Caddy (Let's Encrypt por defecto) | Nada de tus visitas: solo el nombre de la API al emitir el certificado | — |
| Pagos (si contratas el plan de pago) | **Stripe**, con una cuenta registrada en **México**, que es la que emitirá los cobros | De nuestro servidor, solo tu correo y el identificador de tu organización. En **sus propias páginas** (Checkout y el portal de cliente, que no son nuestras): tu tarjeta, tu nombre, tu dirección, tu identificador fiscal y, mientras las usas, tu IP y tu navegador. Nosotros no vemos ni guardamos ningún dato de pago: de la suscripción solo conservamos identificadores, estado y fechas, y una prueba recorre todas las columnas de esa tabla para que siga siendo verdad | Lo que establecen su [política de privacidad](https://stripe.com/mx/privacy) y su acuerdo de tratamiento de datos. Stripe **no publica un plazo concreto**: dice que conserva los datos «de conformidad con los períodos de limitación y la obligación de retención de registros impuestas por la legislación aplicable», que para registros de pago son años. Y **el tratamiento no ocurre en la UE**: la cuenta es mexicana y Stripe dice que la mayoría de sus proveedores están en la Unión Europea, Estados Unidos e India, así que si pagas desde la UE tus datos de pago salen de ella. Sin pagar, nada de esto ocurre |
| Listas de URL Reputation | TweetFeed (`api.tweetfeed.live`, servido por Cloudflare), con licencia CC0 | Nada de tus visitas: nuestro servidor descarga la lista entera cada 30 minutos, con su `User-Agent` y el `ETag` de la descarga anterior. Nunca tu enlace, tu IP ni nada que dependa de lo que compruebas | Sus condiciones (§5) dicen que el tráfico pasa por un Cloudflare Worker y que el abusivo se puede limitar. **No publica** qué registra de las descargas ni durante cuánto tiempo; esta tabla lo declara así. Lo único que puede ver es la IP de nuestro servidor, nunca nada tuyo |
| Envío de correo de las cuentas | **Scaleway Transactional Email**, en su región `fr-par` (Francia), que es la única del servicio. Se envía desde un subdominio propio, para no tocar el correo del dominio | Si tienes cuenta: tu dirección y el contenido de cada correo, que es un código de seis cifras o un enlace de acceso. Nada más: no hay boletines ni seguimiento de aperturas | Según la política de privacidad del servicio, el **contenido** del correo se borra en cuanto el servidor del destinatario lo acepta (o al primer rechazo definitivo, o tras 36 horas de reintentos), y sus copias cifradas duran 7 días. Los **datos de cada envío** —remitente, tu dirección, el asunto, la IP que lo envió, que es la de nuestro servidor, el estado y los intentos— se guardan **mientras nuestro dominio de envío siga activo**: hoy no tienen un plazo fijo, y Scaleway anuncia que lo acortará en 2027. Se le puede pedir que borre registros o direcciones concretas. No añade píxeles de seguimiento ni reescribe enlaces. Todo se guarda y procesa en Francia, sin copias fuera de la UE. Sin cuenta, nada |

El repositorio y el build de la web están en GitHub y Cloudflare; ninguno de los dos recibe datos
de quien visita la web.

No hay servicio externo de errores ni de trazas: en producción, `SENTRY_DSN` y
`OTEL_EXPORTER_OTLP_ENDPOINT` van vacíos, así que los errores y las trazas no salen del servidor.

Lo que esta tabla exige es la fila de **cada destino ajeno**: apuntar cualquiera de las dos variables
a un servicio de terceros obliga a añadir su fila antes de activarlo. Apuntar
`OTEL_EXPORTER_OTLP_ENDPOINT` al colector que corre en nuestro propio servidor no añade ningún
destino, así que no necesita fila: las trazas siguen sin salir del servidor. Ese colector además
borra, como segunda barrera, cualquier atributo de URL o de IP que llegara por error; la API ya
limita los atributos a dominio registrable, estado y duración.

### Fuentes de los proveedores

Consultadas el 2026-11-12:

- Cloudflare: [política de privacidad](https://www.cloudflare.com/privacypolicy/) y
  [acuerdo de tratamiento de datos](https://www.cloudflare.com/cloudflare-customer-dpa/). Tratan los
  datos de quien visita los sitios de sus clientes («End Users») y fijan su conservación por
  criterios, sin un plazo concreto.
- Cloudflare, analítica: [30 días de analítica en todos los planes](https://developers.cloudflare.com/changelog/post/2026-10-02-30-days-analytics-on-every-plan/)
  y [Security Analytics](https://developers.cloudflare.com/waf/analytics/security-analytics/).
- Cloudflare, `1.1.1.1`: [compromisos de privacidad del resolutor](https://developers.cloudflare.com/1.1.1.1/privacy/public-dns-resolver/).
- TweetFeed: [condiciones de uso](https://tweetfeed.live/tos/) y
  [README del repositorio](https://github.com/0xDanielLopez/TweetFeed) (licencia CC0 y forma de
  descarga), consultados el 2026-11-27 (`specs/010-url-reputation/validation/sources.md`).
- Hetzner: [protección de datos en Hetzner](https://docs.hetzner.com/general/company-and-policy/data-protection-at-hetzner/)
  (DPA, ubicación de los datos, tratamiento exclusivo en la UE y falta de acceso a los datos del
  servidor; revisada el 2026-12-08) y
  [política de privacidad](https://www.hetzner.com/legal/privacy-policy/). Ninguna de las dos trata
  el tráfico de red de los servidores cloud, así que se preguntó a su equipo de protección de datos;
  su respuesta por escrito, del 2026-12-18, está resumida en
  `specs/001-mvp-url-toolkit/validation/hetzner-question.md`.

No se encontró documentación oficial sobre cuánto guarda Cloudflare las visitas a Pages ni las
consultas a su DNS autoritativo, ni TweetFeed sobre las descargas de sus listas. La tabla lo dice
así, que es lo honesto: declarar que el proveedor no lo publica, en vez de prometer un plazo que
nadie sostiene o dejar la promesa en suspenso.

- Porkbun: [política de privacidad](https://porkbun.com/policy/privacy), consultada el 2026-12-08.
- Scaleway: [política de privacidad](https://www.scaleway.com/en/privacy-policy/),
  [capacidades y límites de Transactional Email](https://www.scaleway.com/en/docs/transactional-email/reference-content/tem-capabilities-and-limits/)
  (solo región `fr-par`, relé SMTP) y
  [actividad de los envíos](https://www.scaleway.com/en/docs/transactional-email/how-to/manage-email-activity/)
  (la consola filtra hasta «el último año»), consultadas el 2026-12-08, y la
  [política de privacidad de Transactional Email](https://www.scaleway.com/en/docs/transactional-email/reference-content/data-privacy/)
  (revisada por Scaleway el 2026-10-19), consultada el 2026-12-17: plazos del contenido y de los
  datos de cada envío.
- Stripe: [política de privacidad](https://stripe.com/mx/privacy), consultada el 2026-12-08. No fija
  un plazo de conservación; lo liga a las obligaciones legales de retención de registros. Dice que
  la mayoría de sus proveedores están en la Unión Europea, Estados Unidos e India.

### Lo que se cerró y lo que queda por decidir

Cerrado el 2026-12-08: la fila de Porkbun, con su política enlazada y qué recibe ahora que su DNS ya
no sirve la zona; la del DNS, sin el nombre provisional; la ubicación del servidor (Helsinki); la de
la web, con lo que ocurrió con la analítica de Cloudflare; la del correo, con el proveedor elegido;
la de Stripe, con la cuenta, el plazo que no publica y el hecho de que el tratamiento no ocurre en
la UE; y los plazos que Cloudflare y TweetFeed no publican, declarados como tales en vez de dejarlos
en _por confirmar_. Cerrado el 2026-12-17: la fila de Scaleway, con los plazos de su política de
Transactional Email, y el subdominio de envío, dado de alta el 2026-12-16. Cerrado el 2026-12-18: la
fila de Hetzner, con su respuesta por escrito sobre el tráfico de red. Con ella la tabla deja de ser un
borrador.

Decidido el 2026-12-08: **no hay copias fuera del servidor**. La copia diaria vive en la misma
máquina que protege, y por eso no aparece ningún destino externo en la tabla. Es una decisión
consciente, no un descuido. Si algún día se cambia, ese destino necesita su fila aquí antes de
recibir la primera copia, aunque la reciba cifrada: dentro van direcciones de cuentas y URLs de
historiales.

Lo que sigue son **decisiones** pendientes o repasos, no redacción:

- **Decidir qué hacer con las direcciones que Scaleway conserva** de las cuentas borradas. Sus datos
  de envío guardan la dirección mientras el dominio siga activo, aunque la cuenta ya no exista,
  mientras que la tabla de la cuenta dice «hasta que borres la cuenta». Las opciones son decirlo
  también allí o pedir a Scaleway por soporte que borre esas direcciones. Pendiente por decisión
  del 2026-12-17: se decide cuando haya más cuentas.
- Repasar las fuentes, porque las políticas cambian, y actualizar la fecha de la cabecera.

## Cómo verificarlo

- Abre las herramientas de red de tu navegador y usa el limpiador, el analizador, el comparador o
  la explicación: **no verás ninguna petición** con tu URL.
- Usa una herramienta de análisis técnico: verás **una sola petición**, un `POST` a la API con la
  URL en el cuerpo. Ninguna va a terceros, tampoco a la imagen de vista previa. URL Reputation
  tampoco: las listas se consultan en nuestro servidor, que las descargó antes.
- Revisa el almacenamiento: no hay cookies. Con una sesión abierta, en las páginas de las
  herramientas no verás ninguna cabecera `Authorization`, salvo al confirmar «Guardar en el
  historial», y entonces solo en esa petición, hacia `/v1/account/history`.
- El código es el que está en este repositorio, y las garantías anteriores tienen pruebas
  automáticas que bloquean la integración si fallan.

## Qué cambiará en las próximas versiones

- **v2** (HTTP Headers, Metadata, TLS, DNS y Security Analysis): ya disponible. Lo que llega al
  servidor con cada una está descrito arriba, en "Las herramientas de análisis técnico".
- **v3, primera parte** (claves de API para organizaciones): ya disponible. Qué se guarda está
  arriba, en "Claves de API para organizaciones".
- **v3, tercera parte** (análisis por lotes): ya disponible para organizaciones con clave. Qué se
  guarda y cuánto tiempo está arriba, en "Análisis por lotes".
- **v3, cuarta parte** (cuentas): ya disponible. Qué se guarda y cuánto tiempo está arriba, en
  "Cuentas".
- **v3, quinta parte** (historial): ya disponible para cuentas. Qué se guarda y cuánto tiempo está
  arriba, en "Historial".
- **v3, sexta parte** (informes): ya disponible para cuentas y organizaciones con clave. Qué
  contienen y por qué no se guardan está arriba, en "Informes".
- **v3, séptima parte** (planes de pago): implementada, con los pagos desactivados hasta configurar
  Stripe. Qué se comparte y qué se guarda está arriba, en "Pagos".
- **v3, octava parte** (URL Reputation): ya disponible, con TweetFeed como única lista activa. Qué
  sale de nuestro servidor y qué ve cada lista está arriba, en "URL Reputation".
- **v3, siguientes partes**: guardar algo seguirá siendo **opcional y
  explícito**. Tener cuenta no cambiará el funcionamiento de las herramientas gratuitas, y seguirán
  usándose sin cuenta.

Cualquier cambio en este documento se hace junto al cambio de código que lo motiva, nunca después.
