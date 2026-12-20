# Compendio de acortadores y redirecciones

Documento de referencia, compañero de [`compendio-ataques-url.md`](compendio-ataques-url.md). No es
normativo: no manda sobre `.specify/memory/constitution.md`, sobre `docs/arquitectura.md` ni sobre
ninguna spec. Sirve para lo mismo que aquel, aplicado a un solo terreno, el de los enlaces que no
dicen a dónde llevan:

1. Tener en un sitio cómo funcionan los acortadores y las redirecciones, y las formas en que se
   abusan, con sus variantes y ejemplos.
2. Saber qué mitiga ya el ecosistema, para no reimplementarlo ni prometer lo que nadie puede dar.
3. Saber qué mitiga hoy URL Pocket Knife, con qué herramienta, y hasta dónde llega.

El compendio de ataques trata este terreno en una sola técnica, la 2 («Ocultar a dónde lleva»), y
de pasada en la 5.4 y la 8. Este lo abre en **ocho técnicas** con la misma estructura de aquel:
variantes y ejemplos, descripción e impacto, mitigación en el ecosistema, cobertura en URL Pocket
Knife. Al final, las recomendaciones para la persona (§9), las candidatas a señal nueva o a cambio
(anexo A, numeradas **R1…** para no confundirlas con las A1–A13 del otro compendio) y las normas
que respaldan cada técnica (anexo C). Donde los dos
se solapan, este remite a aquel en vez de repetirlo. El seguimiento que viaja en los parámetros, sin
redirección, está en [`compendio-seguimiento-enlaces.md`](compendio-seguimiento-enlaces.md).

Los ejemplos usan dominios y rangos reservados (`example.com`, `example.net`, `192.0.2.0/24`,
RFC 2606 y RFC 5737) salvo cuando el truco necesita un servicio reconocible para entenderse.
Ninguno es una URL viva, y los códigos cortos son inventados.

> **Dos advertencias sobre este documento.**
> La sección «Mitigación en el ecosistema» describe el comportamiento público de productos de
> terceros a fecha de **2026-12-12**: cambia sin avisar y debe contrastarse antes de citarlo fuera
> de aquí. La sección «Cobertura en URL Pocket Knife» está verificada contra el código en esa misma
> fecha y repasada el 2026-12-13, tras la 013 (catálogo de reglas 1.8.1), y el 2026-12-16, tras la
> 015 (catálogo 1.12.0, publicado el mismo día), el 2026-12-17, tras la 016 (catálogo 1.13.0,
> contrato 1.21.0, publicada el 2026-12-18), y el 2026-12-18, tras la 017 (catálogo 1.14.0, contrato
> 1.22.0, publicada el 2026-12-19); si cambia el comportamiento, cambia aquí.

---

## 0. Cómo sigue un enlace URL Pocket Knife

Lo que hace cada técnica depende de estos datos, así que van primero. Todo lo que sigue un enlace
pasa por la lógica pura de `packages/core/src/tools/inspect/logic.ts` y por el adaptador de red de
`apps/api/src/inspect/` (`fetch-hop.ts`, `safe-fetch.ts`):

| Aspecto | Comportamiento |
|---|---|
| Quién lo usa | **Redirect Inspector**; la sonda de cadena de las herramientas de la v2 (HTTP Headers, Metadata, TLS, Security Analysis), que reutiliza la misma lógica (`apps/api/src/probes/chain.ts`); **URL Reputation**; la fase 2 de **Smart Check** (`POST /v1/check` con `follow: true`); y `batch-worker` para los lotes |
| Petición | Una `GET` por salto, desde el servidor, nunca desde el navegador de la persona. **Sin cookies** (ni se envían ni se guardan). `User-Agent` propio y declarado: `URLkit-RedirectInspector/1.0 (+https://urlpocketknife.com/en/about)`, no uno de navegador |
| Límite de saltos | 20 redirecciones, es decir, hasta 21 peticiones con la de origen (`MAX_HOPS`, 001 FR-031). Al pasarlo, la cadena termina en `max-hops` |
| Plazos | 5 s por salto y 15 s para la cadena entera. Al vencer, `inspect.timeout` |
| Bucles | Se detectan comparando cada destino con los ya visitados, normalizados (`loopKey`). Fin `loop` |
| Qué cuenta como salto | `301` y `308` (permanente); `302`, `303` y `307` (temporal); la cabecera `Refresh` con dirección en cualquier respuesta que no sea un `3xx` con `Location`, un `204` ni un `205` (013); en un `2xx` HTML, `<meta http-equiv="refresh">` (fuera de `<noscript>`), una asignación literal a `location` que se ejecuta al cargar (fuera de manejadores de eventos), la página intermedia con un enlace de salida a la URL que nombra uno de sus parámetros, y las reglas de enlaces encubiertos del catálogo (hoy Brave Search) |
| Qué se lee del cuerpo | Solo de respuestas `2xx` con `Content-Type` HTML, y como mucho 256 KB. **Nada se ejecuta**: el JavaScript se lee como texto |
| Redirección por script calculada | Se **detecta y se informa**, pero no se sigue: solo una cadena literal es un destino. La cadena termina como **incompleta** (`computed-redirect`, 013), no como destino |
| Página de verificación | Una respuesta con la marca que su proveedor documenta (hoy `cf-mitigated: challenge`, de Cloudflare) termina la cadena como **incompleta** (`challenge`, 013), sin intentar superarla. Las marcas son datos del catálogo (`inspect/challenges.json`) |
| Fragmento al redirigir | **Se hereda en los `3xx`**, como en un navegador (RFC 9110 §10.2.2, WHATWG Fetch): si la `Location` no trae `#fragmento`, se conserva el de la URL pedida; si trae uno, aunque sea vacío, manda el suyo. `meta refresh` y los scripts no lo heredan. El fragmento nunca viaja al servidor. Corregido el 2026-12-12 (R8) |
| Marcas por salto | `https-downgrade` (de `https` a `http`) y `domain-change` (cambia el dominio registrable) |
| Protección SSRF | Completa en cada salto (Principio V): resolver, validar todas las IPs, conectar a la IP validada, `maxRedirections: 0`. Se niega con `inspect.blocked.private-address`, `.unresolvable`, `.scheme`, `.port` y `.credentials` |
| Qué no se registra | Ni la URL ni la IP (regla 5 del proyecto). Las trazas llevan como mucho el dominio registrable |

Y una consecuencia que conviene tener presente en todo el documento: **la visita la hace nuestro
servidor**, no la persona. La IP que ve el acortador es la del VPS, no la suya, lo que protege su
privacidad; pero la visita existe, cuenta como clic en las estadísticas del dueño del enlace y
puede gastar un enlace de un solo uso. Smart Check lo dice junto al botón que la lanza
(`ui.check.followWarning`): «Nuestro servidor visitará el enlace. Si es de un solo uso, podría
gastarse, y quien lo envió podría saber que se visitó».

---

## Técnica 1 — El acortador como disfraz

### Variantes y ejemplos

**1.1 Acortador público genérico.** Cualquiera crea un enlace en segundos, a menudo sin cuenta.

```text
https://bit.ly/3xAmPlE      https://tinyurl.com/2p8k4zfx      https://is.gd/Ab12Cd
https://cutt.ly/aBcDeF      https://rb.gy/x1y2z3              https://shorturl.at/abCD1
```

**1.2 Enlace corto de plataforma.** Lo genera la propia plataforma, y su dominio inspira la
confianza de la plataforma, no la del destino.

```text
https://t.co/aBcDeFgHiJ      ← todo enlace publicado en X pasa por aquí
https://lnkd.in/eAbCdEf      https://youtu.be/…      https://amzn.to/3AbCdEf
https://wa.me/5215512345678?text=…                   ← abre un chat, con el texto ya escrito
```

`amzn.to` o `youtu.be` solo llevan al sitio de su plataforma; `t.co` y `lnkd.in`, a cualquier
parte.

**1.3 Acortador de marca o con dominio propio.** El mismo servicio de 1.1 detrás de un dominio
corto que el cliente registra (`go.example.com`, `exm.pl`). No hay forma de saber por el nombre que
es un acortador.

```text
https://go.example.com/oferta       https://exm.pl/r/abc       https://link.example.net/x7
```

**1.4 Acortador autoalojado.** YOURLS, Kutt, Shlink y similares, instalados en minutos en cualquier
dominio. El atacante controla el servicio entero, incluido lo que responde a cada visitante.

**1.5 Acortador con página intermedia.** Muestra un anuncio, una cuenta atrás o un «pulsa para
continuar» antes de redirigir, a veces con el destino en el HTML y a veces solo tras ejecutar
JavaScript o resolver un desafío.

**1.6 Código QR dinámico.** El QR no contiene el destino: contiene un enlace corto del servicio de
QR, cuyo destino se edita después.

```text
https://qrco.de/bfAbCd        ← lo que de verdad hay dentro del código impreso
```

**1.7 Acortador sobre acortador.** Un enlace corto que lleva a otro enlace corto, sin otro fin que
alejar el destino real (se desarrolla en la técnica 3).

### Descripción e impacto

Un acortador sustituye el nombre del destino por el del servicio: es, por diseño, la técnica 2.1 del
compendio de ataques. El daño no está en el acortador, que casi siempre es un servicio legítimo,
sino en que **el único dato que la persona podía juzgar —el dominio— ha desaparecido**. Y lo
sustituye uno con buena reputación: `bit.ly` y `t.co` aparecen en millones de mensajes legítimos,
así que bloquearlos no es una opción para nadie.

1.3 y 1.4 son las variantes que más importan para una herramienta: un acortador que **no está en
ninguna lista** no se reconoce como tal, y se juzga como si fuera el destino. 1.6 añade la
técnica 7.1 del otro compendio: nadie lee un QR antes de abrirlo.

### Mitigación en el ecosistema

- **Los propios acortadores** ofrecen vista previa del destino (en Bitly, añadiendo `+` al final; en
  TinyURL, con su página de vista previa), y la mayoría bloquea los destinos que ya figuran en
  listas como Safe Browsing. Casi nadie usa la vista previa, y el bloqueo llega después de las
  primeras víctimas.
- **X reescribe con `t.co`** todos los enlaces publicados y los comprueba contra sus listas al
  pulsar; **LinkedIn** hace lo mismo con `lnkd.in`. Es una ventaja para la plataforma y un coste para
  la persona, que ve siempre el dominio corto.
- **Los navegadores** no expanden nada: siguen la redirección y aplican Safe Browsing al destino,
  igual que a cualquier página.
- **WhatsApp, Telegram y Signal** muestran el enlace corto tal cual. Su vista previa la genera quien
  envía, así que puede no corresponder al destino (compendio de ataques, 2.1).
- **Nadie reconoce 1.3 ni 1.4 por el nombre.** Solo los delata su comportamiento: una respuesta
  `301` inmediata a otro dominio, sin contenido propio.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y señal |
|---|---|---|
| 1.1 Acortador público | **Sí** | Lista en `packages/rules/data/inspect/shorteners.json` (37 hosts, catálogo 1.7.0; llegó al catálogo con la 011 research R12). **Smart Check** lo reconoce en la fase 1, sin red (`check.reason.shortener`, efecto `info` en el apartado «destino oculto»), y da el nivel «Falta comprobar a dónde lleva» con el botón de la fase 2. **Redirect Inspector** sigue la cadena salto a salto |
| 1.2 Enlace corto de plataforma | **Sí** | Los principales están en la misma lista (`t.co`, `lnkd.in`, `youtu.be`, `amzn.to`, `a.co`, `fb.me`, `wa.me`, `spoti.fi`). Hasta dónde llega: la lista no distingue los que solo llevan a su propia plataforma de los que llevan a cualquier parte; todos cuentan igual |
| 1.3 Dominio propio | **Parcial** | El reconocimiento local es por nombre exacto (`isShortener`, `packages/core/src/tools/suggest.ts`), así que `go.example.com` **no** se reconoce como acortador en la fase 1: Smart Check lo juzga por su propio nombre. Siguiéndolo, **Redirect Inspector** muestra el salto con la marca `domain-change`, y la fase 2 juzga el destino real. La candidata R3, reconocerlo por su comportamiento, se midió y se descartó (016, etapa C): su forma es la misma que la de un cambio de dominio legítimo |
| 1.4 Autoalojado | **Parcial** | Como 1.3. Además el atacante controla qué responde a quién: técnica 4 |
| 1.5 Página intermedia | **Parcial** | Se sigue si el destino está en el HTML como `meta refresh`, asignación literal a `location` o enlace de salida a una URL que nombra un parámetro de la página. Si solo aparece tras ejecutar JavaScript calculado, se informa del salto `javascript` sin destino, y la cadena termina como incompleta (5.4); si hay que resolver un desafío con la marca de un proveedor del catálogo, también (4.4). Un formulario que la página envía sola al cargar se informa y termina la cadena como incompleta (5.5). Un botón sin enlace legible, o un desafío sin marca conocida, sigue terminando ahí como si fuera el destino |
| 1.6 QR dinámico | **Sí, una vez leído** | `qrco.de` está en la lista. El QR en sí queda fuera, como en el otro compendio (7.1) |
| 1.7 Acortador sobre acortador | **Sí** | Técnica 3 |

---

## Técnica 2 — El destino que cambia después

### Variantes y ejemplos

**2.1 Destino editable.** El servicio permite cambiar el destino de un enlace ya publicado, y la
mayoría de los de pago lo venden como función.

```text
día 1   https://bit.ly/3xAmPlE → https://example.com/informe.pdf      ← pasa todos los filtros
día 2   https://bit.ly/3xAmPlE → https://example.net/acceso           ← mismo enlace, otro destino
```

**2.2 Enlace que se activa más tarde.** El destino responde con una página inocua, o con un `404`,
hasta una hora concreta; después redirige. Es el patrón de la técnica 8.3 del compendio de ataques.

**2.3 Dominio de destino que cambia de dueño.** El enlace corto sigue igual y el dominio al que
apunta caduca y lo registra otro. Nadie ha tocado el acortador.

**2.4 Acortador que cierra o cambia de dueño.** Un servicio que cierra deja millones de enlaces
rotos; uno cuyo **dominio** caduca y se vuelve a registrar los deja en manos ajenas. Google cerró
`goo.gl` a enlaces nuevos en 2019 y anunció el fin de los existentes, para luego conservar los que
seguían en uso: un ejemplo de lo frágil que es depender de que el servicio siga ahí.

**2.5 QR dinámico reprogramado.** El cartel impreso no cambia; el destino sí (1.6).

### Descripción e impacto

Es la variante temporal de todo lo anterior, y la que más daño hace a cualquier análisis: **lo que
se analizó no es lo que se abrirá**. Un filtro de correo que comprueba en el envío y una persona que
pulsa al día siguiente ven enlaces distintos con la misma URL. 2.3 y 2.4 añaden que el cambio puede
ocurrir sin mala fe de nadie, años después, en enlaces de documentación, artículos y códigos
impresos.

### Mitigación en el ecosistema

- **Comprobar en el momento del clic**, que es lo que hacen Safe Links de Microsoft 365, la
  protección de enlaces de Proofpoint o Mimecast y la reescritura de `t.co`: reescriben el enlace
  para pasar por su servicio cada vez que alguien lo pulsa. Es la única defensa estructural contra
  2.1 y 2.2.
- **Algunos acortadores** bloquean la edición del destino en las cuentas gratuitas, o conservan el
  historial de cambios, pero nada de eso es visible para quien recibe el enlace.
- **Nadie mitiga 2.3 ni 2.4** desde el lado de quien pulsa: el enlace es el mismo y el destino,
  técnicamente válido.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y señal |
|---|---|---|
| 2.1 – 2.5 | **No, y no es alcanzable** | Un análisis describe el enlace en el momento en que se hizo. Hasta dónde llega: el producto no promete lo contrario. Cada análisis se hace **cuando la persona lo pide**, no cuando llegó el mensaje, que es lo más cerca del clic que se puede estar sin reescribir enlaces. Lo guardado en el historial o en un informe es lo que se midió aquel día, sin reanálisis, y así debe leerse (compendio de ataques, 8.3). Con la reputación, `reputation.stale` avisa cuando una lista lleva más de un día sin actualizarse |
| 2.3 Dominio que cambia de dueño | **Parcial, por otra vía** | **DNS** y **TLS** muestran datos del destino de hoy (registros y certificado, con su emisión), que pueden delatar un cambio reciente si la persona los compara con lo que esperaba. Ninguna señal lo dice por sí misma |

---

## Técnica 3 — Cadenas largas, bucles y agotamiento

### Variantes y ejemplos

**3.1 Encadenar para agotar el límite.** Cada analizador sigue un número máximo de saltos; uno más y
el destino queda fuera de su vista.

```text
https://bit.ly/a → https://tinyurl.com/b → https://is.gd/c → … → (salto 21) → destino
```

**3.2 Mezclar tipos de salto.** Un `301`, luego un `200` con `meta refresh`, luego un script, luego
otro `302`: cada analizador que solo entiende uno de los tipos se detiene en el primero que no
entiende.

**3.3 Ralentizar (*tarpit*).** Cada salto tarda cuatro segundos en responder. Al navegador de la
víctima no le importa; al analizador, que tiene un plazo, sí.

**3.4 Bucle.** `A → B → A`, para que el analizador lo dé por roto. Una variante legítima y frecuente:
el sitio fija una cookie y redirige a sí mismo, y **un cliente sin cookies entra en bucle** donde el
navegador no.

**3.5 Rebote por dominios intermedios.** Cada salto cambia de dominio registrable, para que ninguna
lista tenga el conjunto completo y para que el `Referer` del último no diga de dónde se vino.

### Descripción e impacto

No engaña a la persona, sino al analizador: es evasión. El límite de saltos, el plazo y los tipos de
salto que se entienden son públicos o fáciles de averiguar, y la cadena se diseña justo por encima.
El caso de 3.4 con cookies merece atención aparte porque es **un falso positivo honrado**: el sitio
no hace nada malo y la herramienta no llega al destino.

### Mitigación en el ecosistema

- **Los navegadores** limitan las redirecciones HTTP a unas 20 (Chrome y Firefox) y muestran un
  error de demasiadas redirecciones al pasarlas, así que una cadena más larga tampoco llega en la
  víctima. El límite de un analizador por debajo del del navegador es el hueco que se explota.
- **Los sistemas de reescritura de enlaces** siguen la cadena al pulsar, en un navegador
  instrumentado que ejecuta JavaScript y guarda cookies, lo que cubre 3.2 y 3.4 mejor que una
  sucesión de peticiones.
- **Nadie mitiga 3.3** más allá de dar más plazo, que tiene coste.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y señal |
|---|---|---|
| 3.1 Agotar el límite | **Sí** | El límite es el del navegador: 20 redirecciones. Al pasarlo, fin `max-hops`, que en **Smart Check** es amarillo (`check.reason.chain-max-hops`) y nunca «sin señales». **Redirect Inspector** muestra todos los saltos recorridos |
| 3.2 Tipos mezclados | **Sí, salvo el script calculado** | Cada tipo es un salto con su etiqueta (`permanent`, `temporary`, `meta-refresh`, `refresh-header`, `javascript`, `interstitial`), y la cadena sigue tras cualquiera de ellos. El script que calcula el destino se informa y detiene la cadena (técnica 5) |
| 3.3 Ralentizar | **Sí, con honestidad** | 5 s por salto y 15 s en total. Al vencer, `inspect.timeout`; en **Smart Check**, nivel **«incompleto»** (`check.reason.chain-timeout`), nunca «sin señales». El reintento TLS con curvas clásicas cabe dentro de esos 5 s por decisión (regla 11 del proyecto) |
| 3.4 Bucle | **Sí, y distingue el bucle por cookie** | Fin `loop`, amarillo en **Smart Check** (`check.reason.chain-loop`). Un bucle de redirecciones HTTP (`3xx` o la cabecera `Refresh`) en el que alguna respuesta fijó una cookie termina en `cookie-loop` (016, etapa B): **Redirect Inspector** dice que el sitio exige cookies y que no se vio el destino, y **Smart Check** da «incompleto» (`check.reason.chain-cookie-loop`). Solo se mira que se fijó una cookie, nunca su nombre ni su valor, y no se sigue. Hasta dónde llega: un bucle con algún salto por script o `meta refresh` sigue siendo `loop`, y quien controla el sitio puede fijar una cookie para que su bucle dé «incompleto» en lugar de amarillo |
| 3.5 Rebote por dominios | **Parcial** | Cada cambio de dominio registrable lleva la marca `domain-change` en **Redirect Inspector** y **Security Analysis** lo nombra (`security.hop.domain-change`). **URL Reputation** busca **todos** los saltos, no solo el último (`reputationOfChain`). **Redirect Inspector** y **Smart Check** dicen cuántos dominios distintos atraviesa la cadena (`domains`, 016, etapa A), a partir de dos, sin cambiar el nivel |

---

## Técnica 4 — Redirección condicional (*cloaking* en la cadena)

### Variantes y ejemplos

La misma URL, destinos distintos según quién pregunta. Es la técnica 2.6 del compendio de ataques
vista desde la redirección.

**4.1 Por dispositivo o navegador.** Por `User-Agent`: el móvil va a la trampa y el escritorio a un
sitio inocuo; un `User-Agent` de robot o de herramienta, a una página en blanco.

**4.2 Por red o país.** Por IP, ASN o geolocalización: las IPs de proveedores de nube y de empresas
de seguridad reciben el destino limpio. Los acortadores comerciales venden la variante legítima
(redirigir por país o por sistema operativo a la tienda de aplicaciones correspondiente).

**4.3 Por `Referer` o idioma.** Solo quien llega desde el correo, o con `Accept-Language` del país
objetivo, recibe la trampa.

**4.4 Por desafío.** Antes del destino, una página de verificación (un CAPTCHA, un desafío de
Cloudflare Turnstile o de un servicio equivalente) que una persona supera y un analizador no. Para
el analizador, el destino *es* el desafío.

**4.5 Por primer uso.** El enlace funciona una sola vez, o una vez por IP: el primer visitante
recibe la trampa y los siguientes un error. Si el primero es un escáner, la víctima no ve nada; si
es la víctima, el escáner que llega después tampoco.

**4.6 Por hora.** Técnica 2.2.

### Descripción e impacto

Es el límite estructural de cualquier herramienta que siga enlaces: **lo que ve el analizador no es
necesariamente lo que verá la persona**. No es un defecto de implementación, y no hay forma de
cerrarlo del todo sin ser indistinguible de la víctima, que es justo lo que el atacante intenta
evitar. 4.4 es la variante más común en 2026 porque los desafíos son gratuitos y legítimos, y hace
que una cadena aparentemente terminada en «página normal» no diga nada.

### Mitigación en el ecosistema

- **Los sistemas de reescritura de enlaces** (Safe Links, Proofpoint, Mimecast) usan navegadores
  instrumentados, rotan IPs y `User-Agent` y simulan interacción. Reducen 4.1 a 4.3; no los
  eliminan, y el histórico de evasiones de esos sistemas es largo.
- **Safe Browsing** recibe denuncias de usuarios que sí vieron la trampa, lo que cubre el cloaking
  después de las primeras víctimas.
- **Contra 4.4 y 4.5 no hay mitigación técnica general.** El gestor de contraseñas sigue siendo la
  defensa más sólida, porque actúa en el dispositivo de la persona, después de cualquier cloaking.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y señal |
|---|---|---|
| 4.1 – 4.3, 4.6 | **No, y no es alcanzable** | El analizador **se identifica a propósito** (`User-Agent` propio que enlaza a la página del servicio, 001/T110a), pide desde una sola IP de un proveedor de nube conocido y no envía cookies ni `Referer`. Es la elección correcta para un servicio honesto y hace trivial el cloaking contra él. El producto no lo esconde: `security.not-checked.content` declara que no se analiza el contenido, y ningún texto de Smart Check dice «seguro» |
| 4.4 Desafío | **Sí, para los proveedores del catálogo** (013) | Una respuesta con la marca de verificación de un proveedor del catálogo termina la cadena con `stopReason: "challenge"`; Redirect Inspector dice que se detuvo en una verificación y nombra al proveedor, y **Smart Check** da «incompleto», no «sin señales». Hoy solo Cloudflare (`cf-mitigated: challenge`), pendiente de comprobar contra una respuesta real antes de publicar. Hasta dónde llega: un desafío sin marca documentada, o puesto por el atacante con su propio widget, sigue pareciendo un destino, salvo que termine en un script calculado (5.4) |
| 4.5 Primer uso | **No, y se avisa del coste** | Seguir el enlace puede gastarlo: lo dice `ui.check.followWarning` antes de la fase 2. Por eso la fase 2 no se lanza sola nunca: solo al pulsar «Comprobar a dónde lleva» |

---

## Técnica 5 — Redirecciones del lado del cliente

### Variantes y ejemplos

La cadena HTTP termina en un `200` y el movimiento lo hace el documento. Amplía la 2.7 del
compendio de ataques.

**5.1 `meta refresh`, inmediato o con retardo.**

```html
<meta http-equiv="refresh" content="0;url=https://example.net/acceso">
<meta http-equiv="refresh" content="8; URL='https://example.net/acceso'">   ← tras 8 s de «cargando…»
```

**5.2 Cabecera HTTP `Refresh`.** El equivalente del anterior, pero en la respuesta, no en el HTML.
Los navegadores la obedecen aunque no sea un `3xx` y no tenga `Location`.

```http
HTTP/1.1 200 OK
Refresh: 0; url=https://example.net/acceso
```

**5.3 Script con destino literal.**

```html
<script>location.replace("https://example.net/acceso")</script>
<script>window.location.href = 'https://example.net/acceso';</script>
```

**5.4 Script con destino calculado.** El destino se ensambla, se decodifica o se pide a un servidor.

```html
<script>location = atob("aHR0cHM6Ly9leGFtcGxlLm5ldC8=")</script>
<script>location = ["https://exa", "mple.net/"].join("")</script>
<script>fetch("/cfg").then(r => r.json()).then(c => location = c.u)</script>
```

**5.5 Formulario que se envía solo.**

```html
<form id="f" method="post" action="https://example.net/recoger"><input name="t" value="…"></form>
<script>document.getElementById("f").submit()</script>
```

**5.6 Destino en el fragmento, leído por el script** (compendio de ataques, 2.8).

```text
https://example.com/redir.html#https://example.net/acceso
```

**5.7 Marco a pantalla completa.** No hay redirección: el sitio legítimo, o uno vacío, enmarca la
trampa con un `<iframe>` que ocupa toda la ventana. La barra de direcciones sigue diciendo el
primero.

### Descripción e impacto

Sirve para dos cosas. Una, **evadir** a los analizadores que solo siguen `Location`: el `200` parece
el final. Dos, **ganar tiempo**: 5.1 con retardo enseña antes una página inocua, y quien hace una
captura de pantalla del primer instante ve eso. 5.4 es la evolución natural en cuanto los
analizadores aprenden a leer 5.3, y 5.7 traslada el problema de «a dónde lleva» a «qué hay dentro».

### Mitigación en el ecosistema

- **Los navegadores** permiten desactivar la actualización automática (`meta refresh`) como opción
  de accesibilidad en algunos casos, pero por defecto la obedecen, igual que la cabecera `Refresh`.
- **`frame-ancestors` de CSP y `X-Frame-Options`** impiden que un sitio legítimo sea enmarcado
  contra su voluntad, que es el caso de 5.7 cuando se enmarca a la víctima; no impiden que el
  atacante enmarque su propia trampa.
- **Los sistemas de reescritura de enlaces** ejecutan el JavaScript en un navegador instrumentado:
  cubren 5.3 a 5.5, con el coste y los riesgos de ejecutar código ajeno.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y señal |
|---|---|---|
| 5.1 `meta refresh` | **Sí** | Salto `meta-refresh` en **Redirect Inspector**, con cualquier retardo y con las entidades HTML decodificadas. Se ignora dentro de `<noscript>`, porque un navegador con scripts, como el de la persona, nunca lo aplica |
| 5.2 Cabecera `Refresh` | **Sí** (013) | Salto propio, `refresh-header` («Redirección por cabecera Refresh»), con la sintaxis de `meta refresh`. Frente al `meta` de la misma respuesta va la de retraso menor, y con el mismo retraso el `meta`, como Chrome y Safari; pierde ante `Location` y ante una regla de enlace encubierto; vale también en páginas de error, no en `204` ni `205`. Se valida como cualquier salto (protección SSRF, bucles, máximo de 20). El orden frente al `meta` se comprobó en navegadores el 2026-12-12 (013, `validation/refresh.md`) |
| 5.3 Script literal | **Sí** | Salto `javascript`, seguido, con la etiqueta «Redirección JavaScript (detectada, no ejecutada)». Solo cuenta el código de `<script>` ejecutables y fuera de manejadores de eventos: un atributo `data-location` o un `onclick` no son una redirección al cargar. Frente a un `meta refresh` o una cabecera `Refresh` en la misma página, gana el script, salvo si va en un temporizador más largo, como en Chrome (corregido el 2026-12-18 con la 017; antes ganaba el `meta`) |
| 5.4 Script calculado | **Parcial** | Se detecta la asignación a `location` y se informa del salto `javascript` **sin destino**. Hasta dónde llega: no se ejecuta nada, por diseño (001 FR-033), así que el destino no se conoce, y **la cadena termina como incompleta** (`computed-redirect`, 013 FR-030): Redirect Inspector dice que se detuvo porque el script no se ejecuta, y Smart Check da «incompleto». Hasta dónde llega: un sitio legítimo que redirige así, por idioma por ejemplo, también da «incompleto» (6 de 117 páginas legítimas el 2026-12-12); y la asignación dentro de una función que solo se define, sin llamarla al cargar, no cuenta (FR-030, precisado el 2026-12-12), así que una redirección que el script llama después no se detecta |
| 5.5 Formulario automático | **Sí, sin enviarlo** (017) | **Redirect Inspector** muestra el salto `form-submit` («Envío de formulario (detectado, no enviado)») con su método y la dirección del formulario, resuelta como la resolvería el navegador, y la cadena termina como incompleta: nunca se envía ni se pide esa dirección (001 FR-033). **Smart Check** da «incompleto» (`check.reason.chain-form-submit`) y muestra el dominio al que lo enviaría; **URL Reputation** busca también esa dirección, sin red. De los campos no se lee nada. Cuenta el envío al cargar (en el script, en `window.onload`, en `DOMContentLoaded`, en `<body onload>` o con un temporizador), y gana a `meta refresh` y a la cabecera `Refresh` como en Chrome (017 `validation/browser-order.md`). Hasta dónde llega: un formulario que solo se identifica ejecutando código se informa sin dirección; un envío dentro de una flecha sin llaves registrada como manejador de clic no se distingue de uno al cargar; y los formularios autoenviados legítimos, como los de SAML y las pasarelas de pago, también dan «incompleto» |
| 5.6 Destino en el fragmento | **Parcial** | Como en el compendio de ataques, 2.8 y su candidata A12 (012, etapa A) |
| 5.7 Marco a pantalla completa | **No, y es otra cosa** | No hay redirección que seguir. **Metadata** y **HTTP Headers** muestran lo que el destino declara (y `headers.framing.*` si él puede ser enmarcado), pero el contenido del marco no se analiza |

---

## Técnica 6 — Redirección abierta

### Variantes y ejemplos

Un sitio legítimo que redirige a donde diga un parámetro, por un fallo. El compendio de ataques la
presenta en 2.3; aquí, sus formas.

**6.1 Los parámetros habituales.**

```text
?next=   ?url=   ?u=   ?redirect=   ?redirect_uri=   ?return=   ?returnTo=   ?return_url=
?continue=   ?goto=   ?dest=   ?destination=   ?target=   ?r=   ?out=   ?to=   ?link=   ?checkout_url=
```

**6.2 Las formas que esquivan la validación.** Cada una explota una comprobación ingenua distinta.

```text
?next=//example.net/                     relativa al esquema: ya es una URL absoluta
?next=/\example.net/                     el navegador convierte «\» en «/»
?next=https:example.net                  sin barras: WHATWG la completa
?next=https://banco.es@example.net/      la comprobación «contiene banco.es»
?next=https://banco.es.example.net/      la comprobación «empieza por https://banco.es»
?next=https://example.net/?banco.es      la comprobación «termina en / contiene»
?next=%2F%2Fexample.net%2F               codificada una vez
?next=%252F%252Fexample.net%252F         codificada dos veces (compendio de ataques, 3.2)
?next=%09//example.net/                  tabulador inicial: WHATWG lo elimina
?next=aHR0cHM6Ly9leGFtcGxlLm5ldC8=       en base64
?next=javascript:alert(document.domain)  ya no es una redirección: es XSS
```

**6.3 En flujos de identidad.** Un `redirect_uri` de OAuth o un `post_logout_redirect_uri` mal
validados: además de redirigir, **entregan el código o el token** al destino.

```text
https://login.example.com/authorize?client_id=…&redirect_uri=https://example.com.example.net/cb
```

**6.4 En redes de anuncios y analítica.** Los redirectores de clic de las redes publicitarias
(`…/aclk?…&adurl=https://example.net/`) se abren a cualquier destino por diseño.

**6.5 En servicios de confianza.** Redirectores de buscadores, cachés AMP
(`https://www.google.com/amp/s/example.net/`) y plataformas de alojamiento que sirven redirecciones
desde su propio dominio. Su abuso para phishing está documentado de forma continuada, precisamente
porque su dominio pasa las listas de permitidos.

### Descripción e impacto

El enlace hereda la reputación del dominio legítimo, que es lo que lo hace valioso: pasa las listas
de permitidos, los filtros por dominio y la inspección visual de la persona. En 6.3 el impacto sube
de engaño a robo de sesión. Y 6.2 explica por qué el fallo persiste: validar un destino de
redirección bien es difícil, y la forma correcta (una lista cerrada de destinos o de rutas
relativas, comprobada tras normalizar) choca con la comodidad.

### Mitigación en el ecosistema

- **La mitigación de raíz es del sitio**: no aceptar destinos absolutos, o compararlos contra una
  lista cerrada tras normalizar como lo hace el navegador. **OAuth 2.1** y la BCP de seguridad de
  OAuth exigen comparación exacta del `redirect_uri` registrado, que cierra 6.3 en los proveedores
  que la aplican.
- **Algunos sitios** muestran una página de aviso («Estás saliendo de…») antes de redirigir fuera,
  que convierte la redirección abierta en una intermedia visible.
- **Los navegadores** no la distinguen de una redirección legítima, y no pueden.
- **Safe Browsing** marca el destino final, no el redirector: el enlace se bloquea si el destino ya
  está denunciado.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y señal |
|---|---|---|
| 6.1 Parámetro con URL en claro | **Sí, como información** | **Explain URL**: `nested-url` detecta una URL completa en la ruta o en un parámetro (efecto `info` en **Smart Check**, apartado «destino oculto»). **Redirect Inspector** sigue la cadena real y marca el cambio de dominio |
| 6.2 Formas evasivas | **Parcial** | `//host`, base64 y relativas no se reconocen como URL anidada: candidata **A7** del compendio de ataques, ya especificada en la **012, etapa C (FR-031)**. La doble codificación sí salta (`double-encoding`). El `javascript:` dentro de un parámetro no se señala: no es el esquema de la URL analizada |
| 6.3 Flujos de identidad | **Parcial** | `nested-url` salta por el `redirect_uri`, y **Explain URL** y **URL Parser** muestran `client_id`, `scope` y `redirect_uri` decodificados (compendio de ataques, 6.1). Que el `redirect_uri` caiga en otro dominio registrable que el proveedor no se señala |
| 6.4 – 6.5 Redirectores de servicios | **Parcial** | Los que llevan el destino en un parámetro conocido están en `wrappers.json` y se resuelven sin red (técnica 7). Los demás, como 6.1. Que un redirector sea un fallo o un servicio legítimo no se distingue, y no se pretende |

---

## Técnica 7 — Envoltorios y reescritura de enlaces

### Variantes y ejemplos

Un servicio que **reescribe** todos los enlaces que pasan por él, para medir el clic o para
comprobarlo. El destino puede ir en claro, codificado u opaco.

**7.1 Redirectores de plataforma y de búsqueda, destino en claro.**

```text
https://www.google.com/url?q=https%3A%2F%2Fexample.net%2F
https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.net%2F&h=AT0…
https://out.reddit.com/t3_abc?url=https%3A%2F%2Fexample.net%2F
https://www.youtube.com/redirect?q=https%3A%2F%2Fexample.net%2F
```

**7.2 Seguridad del correo, destino en claro o codificado.**

```text
https://eur01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fexample.net%2F&data=…
https://urldefense.com/v3/__https://example.net/acceso__;!!AbCd!…$     ← Proofpoint, codificación propia
https://protect-eu.mimecast.com/s/AbCdEfGh?domain=example.net           ← Mimecast, destino opaco
```

**7.3 Seguimiento de clics de plataformas de envío masivo, destino opaco.**

```text
https://example.us1.list-manage.com/track/click?u=…&id=…&e=…      ← «e» identifica al destinatario
https://u1234567.ct.sendgrid.net/ls/click?upn=…                    ← destino dentro de un token
```

**7.4 Envoltorio sobre envoltorio.** Un correo reenviado entre dos organizaciones acumula Safe Links
sobre Proofpoint sobre el seguimiento de la plataforma de envío.

**7.5 Abuso del envoltorio como blanqueo.** El atacante envía primero el enlace malicioso **a una
cuenta propia o comprometida protegida por el servicio** para obtenerlo ya reescrito, y reparte
después la versión reescrita: ahora el dominio es el del proveedor de seguridad.

### Descripción e impacto

Para la persona, un envoltorio sustituye el dominio del destino por el del servicio, igual que un
acortador, aunque con buena intención. Para el atacante, 7.5 convierte la reputación de un
proveedor de seguridad en camuflaje: el enlace dice `protection.outlook.com` o `urldefense.com`, y
eso tranquiliza a quien sabe lo que es. 7.3 es además la técnica 5.2 del compendio de ataques: el
token identifica a quien abre.

### Mitigación en el ecosistema

- **Los propios servicios de reescritura** comprueban el destino al pulsar, lo que limita el daño de
  7.5 al tiempo que tarde el destino en estar en sus listas.
- **Brave** reconoce los redirectores de 7.1 y va directo al destino sin pasar por ellos
  (*debouncing*). **Firefox** y **Safari** quitan algunos parámetros de seguimiento, no los
  redirectores.
- **Extensiones** como ClearURLs o uBlock Origin con sus listas de redirectores resuelven 7.1 en el
  navegador. **Ningún cliente desenvuelve 7.2 ni 7.3**: no hay forma de leer un destino opaco sin
  preguntar al servicio. Proofpoint no es opaco: su destino va codificado en el propio enlace, y
  URL Pocket Knife lo lee sin red desde la 015.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y señal |
|---|---|---|
| 7.1 Destino en claro | **Sí** | `packages/rules/data/wrappers.json`: 15 reglas (Google, YouTube, Facebook, Messenger, Instagram, Threads, LinkedIn, Reddit, DuckDuckGo, VK, Slack, Steam, Disqus, Tumblr y Safe Links de Outlook). **Smart Cleaner** extrae el destino sin red (`clean.reason.wrapper`); **Explain URL** nombra el parámetro que lo lleva (`explain.part.param.wrapper-destination`); **Smart Check** juzga el destino real en la fase 1 (`check.item.real-domain.wrapped`) |
| 7.2 Seguridad del correo | **Parcial** | Safe Links, **sí** (está en la lista). Proofpoint `urldefense`, versiones 1, 2 y 3 en `urldefense.com` y `urldefense.proofpoint.com`, **sí, en local** desde la 015 (R7): Smart Cleaner, Explain URL y la fase 1 de Smart Check leen el destino sin red, y uno ilegible se queda como llegó, sin presentar `urldefense.com` como sitio real. Mimecast, con destino opaco, **no** en local: lo sigue **Redirect Inspector**, salvo que exija interacción |
| 7.3 Plataformas de envío masivo | **Parcial** | Destino opaco: solo **Redirect Inspector** lo descubre, y seguirlo registra un clic del destinatario identificado en el token. **Smart Cleaner** quita el seguimiento que esté en el catálogo (`tracking-params.json`), pero el token que **es** el enlace no se puede quitar |
| 7.4 Envoltorio sobre envoltorio | **Sí** | **Smart Cleaner** desenvuelve hasta 10 niveles (`MAX_WRAPPER_DEPTH`, `packages/core/src/tools/clean/clean.ts`), siempre que cada nivel sea de la lista |
| 7.5 Blanqueo | **Sí, por construcción** | Un envoltorio conocido no se juzga por su dominio sino por el destino que lleva: Smart Check pone delante «el sitio real» del destino. Con destino opaco, hay que seguirlo (fase 2) |

---

## Técnica 8 — La redirección contra quien la sigue

### Variantes y ejemplos

El blanco no es la persona: es el servicio que sigue enlaces por ella. Es el modelo de amenaza de la
propia API, junto con la técnica 4.3 del compendio de ataques.

**8.1 Redirigir a la red interna.** El primer salto es público y pasa la validación; el segundo
apunta adentro.

```text
https://example.net/r  →  302 Location: http://169.254.169.254/latest/meta-data/
https://example.net/r  →  302 Location: http://127.0.0.1:6379/
https://example.net/r  →  302 Location: http://[::ffff:10.0.0.1]/
```

**8.2 Redirigir a otro esquema.**

```text
302 Location: file:///etc/passwd
302 Location: gopher://127.0.0.1:6379/_FLUSHALL
302 Location: javascript:alert(1)
```

**8.3 *DNS rebinding* entre saltos.** El nombre resuelve a una IP pública al validar y a una privada
al conectar, o en el salto siguiente.

**8.4 `Location` que cada parser lee distinto.** Relativa, con barras invertidas, con espacios o
caracteres de control, con credenciales (`https://user@host/`), con un puerto inesperado, o con
`CRLF` para inyectar cabeceras en la respuesta de quien la reenvía.

**8.5 Agotar recursos.** Respuestas enormes, cuerpos que nunca terminan, conexiones que se abren y
no responden, bucles: técnica 3 aplicada al coste del servidor, no a la evasión.

### Descripción e impacto

Un servicio que sigue enlaces de desconocidos es, por oficio, un cliente HTTP al servicio de
cualquiera. Si sigue la redirección con el cliente estándar, **8.1 es SSRF con un salto de
distancia**: la validación del primer destino no protege nada. 8.3 hace lo mismo sin redirección.
En la nube, el resultado son credenciales de IAM.

### Mitigación en el ecosistema

- **IMDSv2** en AWS, y la cabecera obligatoria en GCP y Azure, cierran el vector más explotado de
  8.1 en la nube.
- **Los clientes HTTP** siguen redirecciones por defecto y **no** revalidan el destino, que es
  exactamente el fallo. La defensa es desactivar el seguimiento automático y validar cada salto a
  mano.
- **Las reglas de salida del cortafuegos** (*egress*) limitan el daño de cualquier fallo que pase.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y señal |
|---|---|---|
| 8.1 – 8.3 | **Sí, y es completa** | Principio V y regla 9 del proyecto: resolver, validar **todas** las IPs, conectar a la IP validada, revalidar en cada salto, `maxRedirections: 0` (la lógica pura decide cada salto, nunca el cliente HTTP), sin proxies de entorno. Los vectores viven como datos en `tests/ssrf-vectors/`. Visible en **Redirect Inspector** y **Smart Check** como `inspect.blocked.private-address`, `.scheme`, `.unresolvable` y `check.reason.chain-blocked`. Debajo, las reglas de salida de `egress-guard` en el perfil `selfhosted`, comprobadas por `infrastructure/check-selfhosted.sh` con el contador de la regla `DROP` |
| 8.4 `Location` ambigua | **Sí** | La `Location` se resuelve con el parser WHATWG contra la URL del salto, como el navegador; si no se puede, `inspect.invalid-location`. Credenciales y puertos fuera de lo permitido se rechazan en cada salto (`inspect.blocked.credentials`, `.port`). Las cabeceras del destino solo vuelven como datos del resultado (en **HTTP Headers**), nunca como cabeceras de la respuesta de la API |
| 8.5 Agotar recursos | **Sí** | 256 KB de cuerpo como mucho y solo de HTML `2xx`, 5 s por salto, 15 s por cadena, 20 redirecciones, detección de bucles, y las cuotas por plan y por grupo (`inspect`, `check`) delante de todo |

---

## 9. Recomendaciones para la persona

En orden de utilidad. Las del compendio de ataques (§9) siguen valiendo; estas son las propias de
los enlaces que no dicen a dónde llevan.

1. **Un enlace corto no se juzga: se comprueba antes de abrirlo.** No dice nada del destino, y eso es
   todo lo que se sabe de él. Compruébalo con una herramienta, no con el navegador.
2. **El destino que comprobaste es el de ahora.** Un enlace corto puede cambiar de destino mañana.
   Si lo vas a abrir otro día, vuelve a comprobarlo.
3. **Un dominio corto que no conoces puede ser un acortador.** `go.`, `link.`, `lnk.`, `r.` o un
   dominio de cuatro letras delante de una ruta aleatoria son pistas, no pruebas.
4. **Ver `bit.ly`, `t.co` o `protection.outlook.com` no tranquiliza.** Son servicios legítimos
   que llevan a cualquier parte, incluido a lo que no lo es.
5. **Mira dónde termina, no por dónde pasa.** Lo que cuenta es el último dominio de la cadena, y
   antes de escribir nada, el que muestra la barra de direcciones cuando la página ya ha cargado.
6. **Desconfía de la página que te hace esperar o pulsar para continuar.** Una cuenta atrás o un
   «verifica que eres humano» antes de ver nada es exactamente lo que se pone delante para que no
   lo vea un analizador.
7. **Un enlace que solo funciona una vez no es para comprobarlo.** Si alguien insiste en que lo abras
   rápido y en que «caduca», la prisa es la señal.
8. **Si un enlace de tu banco lleva a otro dominio tras un salto, para.** Que el primer dominio sea
   el bueno no dice nada del último (redirección abierta).
9. **Desenvuelve antes de reenviar.** El enlace de seguimiento de un boletín lleva tu identificador;
   el destino limpio, no.
10. **«Sin señales de alarma» no es «seguro»**, y aquí menos todavía: lo que respondió el destino a
    nuestro servidor puede no ser lo que te responda a ti.

---

## Anexo A. Candidatas

Lo que hoy no se cubre y podría cubrirse, por lo que aporta frente a lo que cuesta. **R1 y R2 están
hechas y publicadas** (2026-12-12) por la [013](../specs/013-chain-endings/), que enmienda la 001 y
precisa la 011, y que también cubre el script calculado (5.4); sus comprobaciones contra sitios
reales también están hechas (013 T030 y T039). **R8 está hecha** como corrección. **R7 está hecha**
con la [015](../specs/015-proofpoint-unwrap/), publicada el 2026-12-16. **R4 y R6 están hechas**
con la [016](../specs/016-chain-behavior/), publicada el 2026-12-18, y **R3 se midió y se descartó** en esa misma spec; **R5 está
hecha** con la [017](../specs/017-auto-submit-form/), publicada el 2026-12-19. Ya no queda ninguna candidata sin
spec en este anexo.
Llevarlas a una spec es decisión de la persona; el flujo es el de Spec Kit
(especificación → aclaración → plan → tareas), y las que tocan Redirect Inspector enmiendan la 001,
que lo define.

| # | Candidata | Técnica | Dónde iría | Coste | Notas |
|---|---|---|---|---|---|
| R1 | Cabecera HTTP `Refresh` como salto | 5.2 | `fetch-hop.ts` entrega las cabeceras; `logic.ts` decide el salto con la sintaxis de `meta refresh` | muy bajo | **Hecha** (013, FR-010–FR-013; comparada con Chrome y Safari en T039), con su propio tipo de salto, `refresh-header`, y no como `meta-refresh` |
| R2 | Página de desafío como fin **incompleto**, no como destino | 4.4 | Lógica pura: un fin de cadena reconocible como desafío (p. ej., `cf-mitigated: challenge` o el patrón de los servicios conocidos) da un `stopReason` propio | bajo-medio | La de más valor: evita un «sin señales» falso en **Smart Check**. Los patrones serían datos del catálogo, como los enlaces encubiertos. Nuevo código público y nueva fila en `levels.json` con efecto `incomplete`. **Hecha** (013, FR-020–FR-027), solo por cabeceras documentadas, sin patrones de HTML; la marca de Cloudflare, comprobada contra una respuesta real (T030) |
| R3 | Acortador reconocido por su comportamiento en la fase 2 | 1.3, 1.4 | Lógica pura sobre la cadena: primer salto `301`/`302` inmediato a otro dominio registrable, con ruta corta y sin contenido | medio | **Medida y descartada** (016, etapa C, 2026-12-17): la marca salía en 30 de 35 acortadores no listados (86 %), pero también en 19 de 29 redirecciones legítimas a otro dominio (66 %, el límite era el 5 %), casi todas cambios de dominio que conservan la ruta (`twitter.com/nasa` → `x.com/nasa`). Ningún umbral de la ruta los separa (`specs/016-chain-behavior/validation/shortener-like.md`). Volver a ella exige otra señal |
| R4 | Número de dominios distintos de la cadena | 3.5 | Lógica pura, informativo | muy bajo | **Hecha** (016, etapa A; contrato 1.20.0; publicada el 2026-12-18): `domains` en la cadena y en el destino de Smart Check. No sube nivel |
| R5 | Formulario que se envía al cargar, como salto detectado y no seguido | 5.5 | `logic.ts`, como el script calculado | medio | Se detecta y se informa, nunca se envía: enviar un formulario es una acción, no una lectura. **Hecha** (017; catálogo 1.14.0, contrato 1.22.0; publicada el 2026-12-19), con el salto y el motivo de fin `form-submit`, la dirección buscada en las listas y sin leer los campos. La precedencia se midió en Chrome 159: el envío gana a `meta refresh` y a `Refresh` (017 `validation/browser-order.md`) |
| R6 | Distinguir el bucle por cookie | 3.4 | Lógica pura: el salto que vuelve a sí mismo tras un `Set-Cookie` | bajo | No para seguirlo con cookies, que el proyecto no guarda, sino para decir «este sitio exige cookies» en lugar de «bucle». Requiere que el adaptador entregue si hubo `Set-Cookie`, sin su valor. **Hecha** (016, etapa B; catálogo 1.13.0, contrato 1.21.0; publicada el 2026-12-18), solo para bucles de redirecciones HTTP: en 85 sitios reales el único bucle con cookie era de scripts (`validation/cookie-loops.md`) |
| R7 | Proofpoint `urldefense` (v1, v2 y v3) en el catálogo de envoltorios | 7.2 | `packages/rules` y un decodificador en `core` | medio | **Hecha** con la [015](../specs/015-proofpoint-unwrap/), publicada el 2026-12-16; catálogo 1.12.0 (`wrapper.proofpoint-v1`, `-v2` y `-v3`), contrato 1.18.0: Smart Cleaner, Explain URL y la fase 1 de Smart Check, sin red, las tres versiones; URL Diff, fuera. Formato propio, sin norma: el del decodificador que publica Proofpoint, comprobado con 30 enlaces reales (015 `validation/real-links.md`), que corrigen al script en dos puntos: `**X` cuenta bytes, no caracteres, y el `$` final de la v3 no se exige. Mimecast y las plataformas de envío no son candidatas: su destino es opaco |
| R8 | Heredar el fragmento en las redirecciones `3xx` cuya `Location` no trae uno | 0, 2.8 del compendio de ataques | `logic.ts`, al resolver `Location` | muy bajo | **Hecha el 2026-12-12**, con sus pruebas en `inspect.test.ts`. Era un fallo frente a la norma, no una mejora: RFC 9110 §10.2.2 y WHATWG Fetch. Afecta a lo que se muestra y a las cadenas que llevan la ruta de una aplicación en el fragmento. Solo para `3xx`: `meta refresh`, `Refresh` y scripts no heredan |

Ninguna toca el modelo de amenaza: todas leen lo que el servidor ya recibe o deciden en la lógica
pura, y ninguna ejecuta código ni envía datos al destino.

---

## Anexo B. Lo que este compendio no cambia

- **Seguir un enlace es siempre una acción de la persona.** La fase 2 de Smart Check no se lanza
  sola, y el aviso de que gasta los enlaces de un solo uso va siempre al lado del botón.
- **No se ejecuta código del destino.** Ni JavaScript, ni formularios, ni desafíos (001 FR-033).
- **Una cadena que no llega no es «sin señales».** Da «incompleto», o amarillo si terminó en bucle,
  en el límite de saltos o bloqueada. La 013 cerró las tres excepciones que tenía: la página de
  verificación, la cabecera `Refresh` y la redirección por script calculada ya no se toman por el
  destino.
- **La protección SSRF no se relaja** para seguir más lejos, y no se entrega por partes.
- **El analizador se identifica.** Ocultarse para evitar el cloaking contradiría la página del
  servicio que enlaza su `User-Agent`, y no lo resolvería.
- **Sin veredicto fuera de Smart Check**, y ningún nivel significa «seguro».

---

## Anexo C. Normas que respaldan cada técnica

Como en el compendio de ataques: las normas dicen cómo debe comportarse el protocolo, y las técnicas
explotan la distancia entre eso y lo que hace cada programa. Los RFC son de la IETF; «WHATWG» son los
estándares vivos que siguen los navegadores (Principio II). Donde no hay norma, se dice.

| Técnica | Normas | Qué aportan aquí |
|---|---|---|
| 0. Cómo se sigue un enlace | **RFC 9110** §15.4 (redirecciones), §10.2.2 (`Location`, relativa y con herencia del fragmento) y §10.1.5 (`User-Agent`); **WHATWG Fetch** (algoritmo de redirección del navegador: límite de 20, herencia del fragmento, esquemas permitidos) | De aquí salen el límite de 20 saltos de la 001 y la candidata R8. RFC 9110 pide detectar los bucles; Fetch fija el número |
| 1. El acortador como disfraz | RFC 9110 §15.4.2 y §15.4.9 (`301` y `308`, permanentes) frente a §15.4.3 y §15.4.8 (`302` y `307`, temporales) | Ninguna norma regula los acortadores; solo la semántica de la redirección que emiten |
| 2. El destino que cambia después | **RFC 9111** (caché HTTP): un `301` es cacheable por defecto, un `302` no; RFC 9110 §15.4 | Por qué un acortador que quiere poder cambiar el destino responde `302` y no `301`, y por qué un navegador que ya guardó un `301` puede no ver el cambio |
| 3. Cadenas largas y bucles | RFC 9110 §15.4 (el cliente debe detectar redirecciones cíclicas); WHATWG Fetch (más de 20 redirecciones es un error de red); RFC 6265 (las cookies que explican el «bucle falso» de 3.4) | El límite del navegador es el techo que conviene igualar, no superar |
| 4. Redirección condicional | RFC 9110 §12.5.5 (`Vary`), §12.5.4 (`Accept-Language`) y §10.1.5 (`User-Agent`); documentación de Cloudflare (`cf-mitigated`) y de AWS WAF (`x-amzn-waf-action`), que no son normas sino contratos de cada proveedor | `Vary` es la forma honrada de servir distinto según quién pregunta; el cloaking no la declara. Las marcas de verificación son la base de la 013 |
| 5. Redirecciones del lado del cliente | **WHATWG HTML** (`meta refresh`, cabecera `Refresh`, navegación por script y el algoritmo de envío de formularios: `action` vacío como la URL del documento, `GET` por defecto, `dialog` y `target`, que la 017 sigue); W3C CSP Level 3 (`frame-ancestors`); RFC 7034 (`X-Frame-Options`); RFC 6266 (`Content-Disposition`: una respuesta que se descarga no crea documento y no aplica `Refresh`) | La cabecera `Refresh` no está en ningún RFC: la define el estándar HTML |
| 6. Redirección abierta | **RFC 6749** §10.15 (redirectores abiertos) y §3.1.2 (`redirect_uri`); **RFC 9700** (comparación exacta de `redirect_uri`); RFC 3986 §4.2 (referencia de red `//host`, que es la evasión más común); WHATWG URL Standard | RFC 3986 explica por qué `//example.net` es una URL absoluta; RFC 9700, cómo se cierra 6.3 |
| 7. Envoltorios y reescritura | — | No hay norma: cada servicio define su formato |
| 8. La redirección contra quien la sigue | **RFC 6890** (direcciones de propósito especial), RFC 1918, RFC 3927, RFC 4291, RFC 6598, RFC 5737; **RFC 9112** (análisis de cabeceras: `Location` con CRLF o repetida); WHATWG Fetch (lista de puertos prohibidos) | Son las listas que aplica la protección SSRF del Principio V en cada salto |
