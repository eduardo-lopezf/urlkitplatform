# Compendio de seguimiento en enlaces

Documento de referencia, tercero de la serie después de
[`compendio-ataques-url.md`](compendio-ataques-url.md) y
[`compendio-acortadores-redirecciones.md`](compendio-acortadores-redirecciones.md). No es normativo:
no manda sobre `.specify/memory/constitution.md`, sobre `docs/arquitectura.md`, sobre
`docs/privacidad.md` ni sobre ninguna spec.

Los dos anteriores tratan de **seguridad**: enlaces que engañan o que esconden a dónde llevan. Este
trata de **privacidad**: enlaces que llevan a donde dicen, pero que **cuentan algo de quien los
abre, de quien los compartió o de dónde vienen**. Sirve para lo mismo que aquellos:

1. Tener en un sitio las formas en que un enlace transporta seguimiento, con sus variantes y
   ejemplos.
2. Saber qué mitiga ya el ecosistema, para no prometer lo que el navegador ya hace ni lo que nadie
   puede hacer.
3. Saber qué cubre hoy URL Pocket Knife, con qué herramienta y hasta dónde llega.

**Ocho técnicas**, con la misma estructura de los otros dos: variantes y ejemplos, descripción e
impacto, mitigación en el ecosistema, cobertura en URL Pocket Knife. Al final, las recomendaciones
para la persona (§9), las candidatas (anexo A, numeradas **T1…**) y las normas que respaldan
cada técnica (anexo C). Donde un compendio anterior ya
lo trata, este remite a él: la técnica 5 del de ataques («La URL contra la privacidad») queda aquí
desarrollada, y el seguimiento por redirección, en el de acortadores (técnicas 3.5 y 7).

Los valores de ejemplo son inventados y los dominios, reservados (`example.com`, RFC 2606), salvo
cuando el parámetro solo se entiende con el servicio que lo pone.

> **Dos advertencias sobre este documento.**
> La sección «Mitigación en el ecosistema» describe el comportamiento público de productos de
> terceros a fecha de **2026-12-12**: los navegadores cambian su protección contra el rastreo cada
> pocas versiones y las plataformas cambian sus parámetros sin avisar. Contrástese antes de citarlo
> fuera de aquí. La sección «Cobertura en URL Pocket Knife» está verificada contra el código en esa
> misma fecha (catálogo de reglas 1.7.0) y repasada el 2026-12-15 con el catálogo 1.11.0 (T1, T2, T3,
> T5 y T7, publicado el 2026-12-16) y el 2026-12-20 con la 018 (T4, publicada ese mismo día); si cambia
> una regla, cambia aquí.
>
> Y una tercera, propia de este tema: **nada de esto es asesoramiento legal.** Cuándo un
> identificador es dato personal lo deciden el RGPD, la directiva ePrivacy y quien las aplica, no
> este documento.

---

## 0. Cómo limpia un enlace URL Pocket Knife

| Aspecto | Comportamiento |
|---|---|
| Dónde se limpia | **En el navegador**. Smart Cleaner, Explain URL y la fase 1 de Smart Check no llaman a la API (001 FR-006): el enlace no sale del dispositivo. `/v1/clean` existe para quien lo quiera usar por programa, y tampoco guarda ni registra la URL (Principio V) |
| Qué se quita | Solo lo que está en el catálogo (001 FR-010, FR-013): lo que no se conoce, se conserva. Cada elemento quitado sale con su regla y su motivo, y se puede conservar uno a uno (FR-014) |
| Dos modos | **`safe`**, por defecto: parámetros de seguimiento catalogados y envoltorios de redirección. **`max`**, a elección de la persona: además, reglas por sitio (la forma canónica de un producto, parámetros que en ese sitio son de contexto) con vista previa de lo que añade (FR-012). La elección se recuerda solo en el navegador |
| El catálogo | `packages/rules/data/tracking-params.json`: **37 reglas globales o acotadas a dominios** (36 en `safe`, 1 en `max`). `packages/rules/data/domains/`: **19 reglas por sitio** (Facebook, Google, LinkedIn, TikTok, YouTube, cuatro tiendas y la excepción `ref`). Cada regla nueva es MINOR y añade un caso al corpus (Principio X) |
| Motivos | Seis, cada uno con su texto: `clean.reason.campaign`, `.ad-click`, `.email`, `.analytics`, `.social`, `.affiliate`. Y dos más que no son seguimiento: `.wrapper` (se extrajo el destino de un envoltorio) y `.canonical` (forma corta equivalente de un producto) |
| El fragmento | **Solo si tiene forma de consulta** (`#utm_source=x&…`, 018, publicada el 2026-12-20): sus parámetros del catálogo se quitan con las mismas reglas y modos que en la consulta, y cada uno dice que estaba «en el fragmento». Una ruta de aplicación (`#/`, `#!`), un fragmento de texto (`:~:`) o un fragmento con alguna parte sin `nombre=valor` se conserva entero. Las reglas por sitio de `max` no lo miran (técnica 7) |
| El enlace compartible del producto | Las páginas de las herramientas guardan la entrada en el **fragmento** (`#u=…`), que el navegador nunca envía al servidor (`packages/core/src/tools/share.ts`) |

---

## Técnica 1 — Parámetros de campaña

### Variantes y ejemplos

```text
https://example.com/oferta?utm_source=boletin&utm_medium=email&utm_campaign=navidad&utm_content=boton
https://example.com/?pk_campaign=otono&pk_kwd=zapatos        Matomo
https://example.com/?mtm_campaign=otono&mtm_source=x         Matomo, nombres nuevos
https://example.com/?s_cid=em_2026_12                         Adobe Analytics
https://example.com/?WT.mc_id=campana                         Webtrends
https://example.com/?xtor=EREC-123                            AT Internet / Piano
```

### Descripción e impacto

Dicen **de qué campaña vienes**: el boletín de diciembre, el botón de abajo, el anuncio de la red
social. Su valor es el mismo para todos los que llegan por el mismo sitio, así que por sí solos **no
identifican a nadie**: son el seguimiento menos invasivo de todos.

El daño es otro, y doble. Al **reenviar** el enlace, quien lo recibe hereda la campaña de quien se
lo mandó, y la analítica del sitio atribuye la visita a donde no fue. Y un `utm_content` o un
`utm_term` puede llevar más de lo que debería: hay envíos que meten ahí el identificador del
destinatario, y entonces es la técnica 3 con otro nombre.

### Mitigación en el ecosistema

- **Firefox**, **Safari** y **Brave** no quitan `utm_*` por defecto: se considera analítica de
  primera parte, que el sitio podría obtener de otra forma. Las listas de filtros de las extensiones
  (uBlock Origin, AdGuard, ClearURLs) sí los quitan.
- **Los sitios** que respetan la privacidad los quitan de la barra de direcciones tras leerlos, para
  que no se copien al compartir.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y regla |
|---|---|---|
| `utm_*` | **Sí** | `tracking.utm` (prefijo `utm_`, `safe`, global), motivo `clean.reason.campaign` |
| Matomo | **Sí** | `tracking.matomo`: `pk_*` y prefijo `mtm_` |
| Adobe, Webtrends | **Sí** | `tracking.adobe` (`s_cid`), `tracking.webtrends` (`wt.mc_id`) |
| AT Internet / Piano `xtor` | **En la consulta** (catálogo 1.11.0, publicado) | `tracking.xtor`, global, `safe`, motivo `campaign`. En el fragmento, donde también se usa, desde la 018 (T4, publicada el 2026-12-20) |
| Identificador dentro de `utm_content` | **No, y no se distingue** | Se quita con el resto de `utm_*`, así que el efecto práctico es el correcto; lo que no se dice es que ese valor identificaba a alguien |

---

## Técnica 2 — Identificadores de clic publicitario

### Variantes y ejemplos

```text
?gclid=Cj0KCQiA…     ?gbraid=…   ?wbraid=…   ?gad_source=1   ?gad_campaignid=…   ?dclid=…   Google
?srsltid=AfmBOo…                                                         Google, resultados de compra
?fbclid=IwAR…                                                            Meta
?msclkid=…    ?yclid=…    ?ttclid=…    ?twclid=…                         Microsoft, Yandex, TikTok, X
?li_fat_id=…  ?epik=…     ?sccid=…                                       LinkedIn, Pinterest, Snapchat
```

### Descripción e impacto

A diferencia de la campaña, el valor es **distinto en cada clic**. La plataforma publicitaria lo
genera al pulsar el anuncio y lo asocia a quien pulsó, y el sitio de destino lo devuelve (con su
píxel o desde su servidor) cuando hay una compra o un registro. Así la plataforma sabe que **esa
persona** convirtió: es el puente entre el perfil publicitario y lo que hace en un sitio ajeno.

Es el seguimiento de enlace con más impacto en la privacidad de quien lo abre, y **viaja con el
enlace**: si se copia y se reenvía, el clic de quien lo recibe se atribuye al perfil de quien lo
pulsó primero.

### Mitigación en el ecosistema

- **Firefox** quita una lista de estos parámetros en navegación privada y con la protección
  estricta contra el rastreo, y ofrece «Copiar enlace sin seguimiento del sitio» en el menú
  contextual.
- **Safari** quita identificadores de clic conocidos en navegación privada y en los enlaces que se
  abren desde Mail y Mensajes (*Link Tracking Protection*).
- **Brave** los quita siempre, con su propia lista.
- **Chrome** no quita ninguno.
- **Las plataformas** se adaptan: la conversión se mide cada vez más **desde el servidor** del
  anunciante (Conversions API de Meta, conversiones mejoradas de Google), con datos que no pasan por
  la URL. Quitar el parámetro corta una vía, no todas (técnica 8).

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y regla |
|---|---|---|
| Google | **Sí** | `tracking.gclid`, `.dclid`, `.gbraid`, `.gad`, `.srsltid`, motivo `clean.reason.ad-click` |
| Meta | **Sí** | `tracking.fbclid` |
| Microsoft, Yandex, TikTok, X | **Sí** | `tracking.msclkid`, `.yclid`, `.ttclid`, `.twclid` |
| LinkedIn, Pinterest, Snapchat | **Sí** | `tracking.linkedin` (`li_fat_id`), `.pinterest` (`epik`), `.snapchat` (`sccid`) |
| HubSpot Ads | **Sí** | `tracking.hubspot-ads` (prefijo `hsa_`) |
| Medición desde el servidor | **No, y no es alcanzable** | No pasa por la URL |

---

## Técnica 3 — Identificador por destinatario

### Variantes y ejemplos

El parámetro no mide una campaña ni un clic: **te nombra a ti**. Es la técnica 5.2 del compendio de
ataques.

```text
?mc_cid=a1b2c3&mc_eid=8f14e45fce                  Mailchimp: campaña y destinatario
?_hsenc=p2ANqtz-…&_hsmi=123                       HubSpot
?mkt_tok=MTIzLUFCQy0…                             Marketo
?ck_subscriber_id=123456                          ConvertKit (Kit)
?vero_id=…  ?_kx=…  ?oly_enc_id=…                 Vero, Klaviyo, Omeda
?u=8f14e45fceea167a5a36dedd4bea2543               genérico: hash de tu dirección
/r/8f14e45f   /c/AbCdEf…                          el identificador en la ruta
https://u123.ct.sendgrid.net/ls/click?upn=…       el identificador dentro del enlace de seguimiento
```

### Descripción e impacto

Abrir el enlace **confirma quién eres**, que la dirección existe y está activa, cuándo lo leíste y
desde qué IP. Si el sitio de destino deja que su analítica lo lea, une tu visita a tu ficha de
suscriptor. Un hash de correo no protege: el espacio de direcciones se puede recorrer, y el mismo
hash identifica a la misma persona en todos los envíos.

Lo peor es **al reenviar**: el boletín que le pasas a alguien lleva tu identificador, y su visita
queda en tu ficha. Es la razón más práctica de limpiar antes de compartir.

### Mitigación en el ecosistema

- **Safari** quita algunos de estos (los conocidos de plataformas de envío) en los enlaces abiertos
  desde Mail y Mensajes.
- **Los clientes de correo** que precargan imágenes en sus servidores (Apple Mail Privacy
  Protection, el proxy de imágenes de Gmail) cortan el píxel de apertura, **no** el enlace: el clic
  sigue identificando.
- **Nadie mitiga la ruta**: un identificador en `/r/<id>` o dentro de un enlace de seguimiento opaco
  no tiene nombre de parámetro que una lista pueda reconocer.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y regla |
|---|---|---|
| Parámetros de plataformas de envío | **Sí** | `tracking.mailchimp`, `.hubspot`, `.marketo`, `.convertkit`, `.vero`, `.klaviyo`, `.omeda`. Motivo `clean.reason.email`: «Identifica el correo y a la persona que lo abrió», que es exactamente el riesgo |
| Nombre genérico (`u`, `uid`, `sid`) | **Como información** (012, etapa C, publicada) | No hay forma de saber por el nombre que es un identificador, y quitarlo puede romper el enlace. Desde la etapa C de la 012 (publicada), `secret-token` lo detecta por su forma, como información. Candidata T6, hecha |
| En la ruta | **No** | Ninguna lista vale, porque no hay nombre |
| Dentro del enlace de seguimiento | **Parcial** | El enlace entero **es** el seguimiento y no se puede limpiar sin seguirlo. **Smart Cleaner** ofrece expandirlo (001 FR-015) por Redirect Inspector, desde nuestro servidor: la plataforma registra un clic, pero de nuestra IP, y el destino sale limpio. Compendio de acortadores, técnica 7.3 |

---

## Técnica 4 — Quién compartió el enlace

### Variantes y ejemplos

Los parámetros que añade el botón «Compartir» de una aplicación.

```text
https://open.spotify.com/track/…?si=1a2b3c4d5e6f                 Spotify
https://youtu.be/…?si=AbCdEfGhIjKl                               YouTube
https://www.instagram.com/p/…/?igsh=MWZ…                         Instagram
https://www.tiktok.com/@x/video/…?_r=1&_t=8abc&sender_device=pc  TikTok
https://x.com/x/status/…?s=46&t=AbCdEfGh                         X
https://www.facebook.com/share/…?mibextid=…                      Facebook
https://www.linkedin.com/posts/…?utm_source=share&rcm=…          LinkedIn
```

### Descripción e impacto

Aquí la privacidad que se pierde es **la de quien comparte**, no la de quien abre. El parámetro
identifica la cuenta o el dispositivo de quien pulsó «Compartir», y cuando el destinatario lo abre,
la plataforma **une a las dos personas**: sabe que se conocen, y a menudo se lo dice a quien abre
(«Te lo compartió…» o una sugerencia de contacto). Es un grafo social construido con los enlaces.

Y en grupos y redes públicas, el parámetro **expone quién lo compartió a la plataforma** aunque la
conversación donde se pegó sea privada y cifrada.

### Mitigación en el ecosistema

- **Brave** y las listas de extensiones quitan los más conocidos (`si`, `igsh`).
- **Firefox**, en su lista de parámetros, incluye algunos de redes sociales; **Safari**, menos.
- **Las aplicaciones de mensajería** no los quitan: WhatsApp, Telegram y Signal pegan el enlace tal
  cual llega del botón «Compartir».
- **Las plataformas** cambian estos parámetros con frecuencia (Instagram pasó de `igshid` a `igsh`),
  y cada cambio deja atrás a las listas hasta que alguien lo nota.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y regla |
|---|---|---|
| Spotify, YouTube `si` | **Sí** | `tracking.si`, acotado a `youtube.com`, `youtu.be` y `spotify.com`, porque `si` es un nombre corriente en otros sitios. Motivo `clean.reason.social`: «Indica quién compartió el enlace o desde dónde» |
| Instagram | **Sí** | `tracking.igshid` (`igshid`, `igsh`, global) |
| TikTok | **Sí** | `tracking.tiktok-share` (`_d`, `_r`, `_t`, `sender_device`, `sender_web_id`…, acotado a `tiktok.com`) |
| Facebook | **Sí** | `tracking.facebook-share` (`mibextid`, `rdid`, `share_url`…); `tracking.meta-share` (`fb_action_ids`, `fb_source`…) |
| LinkedIn | **Sí** | `tracking.linkedin-share` (`rcm`, `lipi`, `trkemail`…) y `tracking.linkedin-trk` |
| YouTube `feature`, `pp` | **Sí, en `max`** | `tracking.youtube-feature`: no identifican a nadie, pero tampoco cambian el vídeo |
| X `s` y `t` | **Sí** (catálogo 1.11.0, publicado) | `tracking.x-share`, acotada a `x.com` y `twitter.com`, `safe`. Es una regla nueva y no una ampliación de `tracking.twitter-share`, que solo cubre `ref_src` y `ref_url`: cambiar lo que hace una regla existente es MAJOR (`docs/arquitectura.md` §7) |

---

## Técnica 5 — Unir tu identidad entre dominios

### Variantes y ejemplos

La analítica de un sitio vive en sus cookies, que no pasan de un dominio a otro. Para seguirte cuando
saltas de `example.com` a `example-tienda.com`, el identificador viaja **en la URL**.

```text
?_gl=1*abc123*_ga*MTIzNDU2Nzg5LjE3…*_ga_XYZ*MTcz…        Google Analytics, enlazador entre dominios
?_ga=2.123456.789012.1733900000-1234567890.1733900000     versión antigua
?adobe_mc=MCMID%3D123…%7CMCORGID%3D…%7CTS%3D1733900000    Adobe Experience Cloud
?_branch_match_id=…                                       Branch, de la web a la aplicación
?_openstat=…  ?wickedid=…                                 Openstat, WickedReports
```

### Descripción e impacto

El parámetro **lleva tu identificador de visitante** del primer sitio al segundo, que lo escribe en
su propia cookie. Desde ese momento los dos sitios te ven como la misma persona. Es la técnica que
deshace el aislamiento de cookies por sitio que los navegadores han ido imponiendo, y por eso es
también el objetivo de sus mitigaciones más recientes.

Al reenviar, quien recibe el enlace **adopta tu identidad** en el segundo sitio: su visita se suma a
tu historial.

### Mitigación en el ecosistema

- **Safari** limita la vida de las cookies que el sitio escribe desde JavaScript cuando la visita
  llega con un identificador de clic o desde un dominio clasificado como rastreador.
- **Brave** y **Firefox** (estricto) quitan `_gl` y similares de su lista.
- **Chrome** no hace nada con la URL.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y regla |
|---|---|---|
| Google Analytics | **Sí** | `tracking.ga-linker` (`_ga`, `_gl`), motivo `clean.reason.analytics` |
| Branch, Openstat, WickedReports | **Sí** | `tracking.branch`, `.openstat`, `.wicked` |
| Adobe `adobe_mc` | **Sí** (catálogo 1.11.0, publicado) | `tracking.adobe-mc`, global, `safe`, motivo `analytics` |
| Alibaba `spm`, `scm` | **Sí** | `tracking.alibaba-spm`, acotado a AliExpress y Alibaba |

---

## Técnica 6 — Afiliación y referencia

### Variantes y ejemplos

```text
https://www.amazon.es/dp/B0ABCDEFGH?tag=blogdeana-21                 afiliado de Amazon
https://www.amazon.es/Nombre-largo/dp/B0ABCDEFGH/ref=sr_1_3?…&qid=…  ruta y consulta de búsqueda
https://example.com/producto?irclickid=…&irgwc=1                     Impact
https://example.com/?ref=github   ?ref_=nav_logo                     referencia genérica
https://example.com/?awc=…   ?clickid=…   ?aff_id=…                  redes de afiliación
```

### Descripción e impacto

Dicen **quién te recomendó** el producto, para que cobre una comisión si compras. El impacto en la
privacidad es real pero acotado: el comercio y la red de afiliación saben qué recomendador te trajo.

Es la técnica en que **quitar el parámetro no es neutro**: corta la comisión de alguien que hizo un
trabajo, a veces una persona y no una empresa. La herramienta no debe decidir eso por quien la usa.
Y `ref` es además un nombre que muchos sitios usan con función propia (la rama de un repositorio, la
página de origen de un formulario).

### Mitigación en el ecosistema

- **Brave** y las extensiones de limpieza **no** suelen quitar la afiliación por defecto, por la
  misma razón.
- **Algunas extensiones de cupones** sustituyen la afiliación por la suya, que es otro problema.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y regla |
|---|---|---|
| Impact | **Sí, en `safe`** | `tracking.impact` (`irclickid`, `irgwc`), motivo `clean.reason.affiliate`: «Marca de afiliación o de referencia; no cambia el contenido» |
| `ref`, `ref_` | **Sí, solo en `max`** | `tracking.ref`, en `domains/functional-exceptions.json`: global, pero solo en limpieza máxima, porque en muchos sitios es funcional |
| Amazon `tag`, `/ref=…`, `qid` | **Sí, en `max`**, por otra vía | `canonical.amazon-product` reduce la página de producto a `/dp/<ASIN>` y quita la consulta: desaparecen la afiliación, la ruta de búsqueda y los parámetros de sesión, con motivo `clean.reason.canonical`. Fuera de la página de producto, `tag` se conserva |
| eBay, AliExpress, Etsy | **Sí, en `max`** | `canonical.ebay-item`, `.aliexpress-item`, `.etsy-listing` |
| Otras redes (`awc`, `clickid`, `aff_id`) | **Sí, en `max`** (catálogo 1.11.0, publicado), salvo `clickid` y `aff_id` | `tracking.affiliate-networks`, global, motivo `clean.reason.affiliate`: `awc` (Awin), `cjevent` (CJ), `sscid` (ShareASale), `tduid` (Tradedoubler), `ranSiteID` y `ranEAID` (Rakuten), cada uno documentado como identificador de clic que la red añade a la página de destino. `clickid` y `aff_id` no son de una red concreta y quedan fuera |

---

## Técnica 7 — Seguimiento fuera de la consulta

### Variantes y ejemplos

Lo que una limpieza por nombre de parámetro no ve.

```text
https://example.com/articulo#xtor=RSS-1                  en el fragmento
https://example.com/#utm_source=x&utm_medium=y           utm en el fragmento, para que el servidor no lo vea
https://example.com/r/8f14e45f/articulo                  en la ruta
https://8f14e45f.click.example.com/articulo              en el subdominio, uno por destinatario
https://example.com/articulo#:~:text=frase%20exacta      fragmento de texto: no es seguimiento, pero
                                                         dice qué frase seleccionó quien compartió
```

### Descripción e impacto

Mover el identificador fuera de la consulta tiene dos ventajas para quien rastrea: **esquiva las
listas** de limpieza, que miran nombres de parámetros, y en el caso del fragmento **no llega al
servidor**, así que no queda en los registros ni en el `Referer`, solo lo lee el JavaScript de la
página. Es más privado en tránsito y más difícil de quitar en origen.

El fragmento de texto (`#:~:text=`) es un caso aparte: no es seguimiento, pero revela qué parte de
la página quería señalar quien compartió, lo que a veces dice más de lo previsto.

### Mitigación en el ecosistema

- **Ningún navegador limpia el fragmento ni la ruta.** Algunas extensiones tienen reglas para
  `utm` en el fragmento.
- **Contra el identificador en la ruta o en el subdominio no hay mitigación general**: sin nombre,
  no hay lista.

### Cobertura en URL Pocket Knife

| Variante | Cobertura | Herramienta y regla |
|---|---|---|
| Parámetros en el fragmento | **Sí, si el fragmento tiene forma de consulta** (018, publicada el 2026-12-20) | **Smart Cleaner** quita los del catálogo con `location: "fragment"`; **Explain URL** describe cada uno como parte `fragment-param`, y **URL Diff** los ignora con «ignorar parámetros de seguimiento». Las rutas de aplicación (`#/ruta?utm_source=x`) y los fragmentos de texto se conservan enteros, a propósito (018 FR-001). Candidata T4 |
| En la ruta | **Parcial, solo por sitio** | Las reglas canónicas de `max` (Amazon, eBay, AliExpress, Etsy, LinkedIn) reducen la ruta a su forma mínima en los sitios que conocen. En general, no |
| En el subdominio | **No** | Ninguna regla cambia el host, y no debe: el host es el sitio |
| Fragmento de texto | **No, y es correcto** | No es seguimiento. Se conserva |

---

## Técnica 8 — Lo que quitar parámetros no arregla, y lo que puede romper

### Variantes y ejemplos

**8.1 Seguimiento que no pasa por la URL.** Cookies de primera parte, huella del navegador,
medición desde el servidor del anunciante, píxeles en el correo. Ninguna limpieza de enlaces lo toca.

**8.2 Parámetros que parecen de seguimiento y son funcionales.**

```text
https://www.youtube.com/watch?v=…&t=95          t: el segundo del vídeo
https://github.com/org/repo/tree/main?ref=…     no; pero en la API, ?ref= es la rama
https://example.com/buscar?source=…             el filtro de una búsqueda
https://docs.google.com/document/d/…/edit?usp=sharing    usp: inocuo, pero informa del origen
```

**8.3 Enlaces que se rompen si se tocan.** Una URL firmada calcula su firma sobre la consulta
entera: quitar un parámetro la invalida.

```text
https://bucket.s3.amazonaws.com/f.pdf?X-Amz-Algorithm=…&X-Amz-Signature=…
https://example.com/descarga?expires=…&signature=…
https://example.com/acceso?token=…              enlace de un solo uso: el token ES el enlace
```

### Descripción e impacto

Es la técnica que pone límite al resto. Una herramienta de limpieza que **promete demasiado** hace
creer que el enlace limpio es anónimo, y no lo es (8.1). Una que **quita demasiado** rompe enlaces, y
la persona deja de usarla (8.2, 8.3). Las dos cosas le quitan valor a la limpieza que sí funciona.

### Mitigación en el ecosistema

- **Las listas de los navegadores** son conservadoras por eso mismo: Firefox y Safari quitan pocas
  decenas de parámetros, todos con nombre propio de una plataforma.
- **Las extensiones agresivas** tienen listas de excepciones largas, mantenidas a base de informes de
  enlaces rotos.

### Cobertura en URL Pocket Knife

| Aspecto | Cobertura | Cómo |
|---|---|---|
| No prometer anonimato (8.1) | **Sí** | Los textos dicen qué hace cada parámetro quitado, no que el enlace quede anónimo. `docs/privacidad.md` explica qué se mide y qué no |
| No romper lo funcional (8.2) | **Sí, por diseño** | Solo se quita lo catalogado (001 FR-013). Los nombres ambiguos se acotan por dominio (`si`, `trk`, `spm`, `ref_src`) o van a `max` (`ref`, `feature`, `usp`). `t` de YouTube no está en ninguna regla. **Explain URL** marca un parámetro desconocido como «que el sitio puede usar para mostrar el contenido» (`explain.part.param.functional`), no como seguimiento |
| No romper lo firmado (8.3) | **Sí, garantizado** (catálogo 1.11.0, publicado) | `packages/rules/tests/signatures.test.ts` limpia en los dos modos URLs firmadas de AWS S3, CloudFront, Google Cloud Storage y Azure, en su host y en un dominio propio, y los nombres genéricos (`signature`, `sig`, `token`, `expires`…) en todos los hosts de las reglas, y exige que salgan intactos. Una regla que tocara uno falla antes de publicarse. Las reglas acotadas sí pueden usar uno de esos nombres en su plataforma, que no sirve URLs firmadas de otros: `tracking.si` quita `si` en YouTube y Spotify, y el `si` de Azure no llega ahí |
| Dejar decidir a la persona | **Sí** | Cada elemento quitado puede conservarse (FR-014), y `max` enseña antes lo que añade (FR-012) |
| Smart Check | **Sí, sin alarmar** | El seguimiento cuenta en su apartado propio («Lleva datos de seguimiento ({count})») con efecto `info`: **no cambia el nivel**, porque es un asunto de privacidad, no de seguridad (011, decisión de la spec) |

---

## 9. Recomendaciones para la persona

1. **Limpia antes de reenviar.** El enlace que te llegó puede llevar tu nombre de suscriptor, tu
   clic publicitario o tu cuenta: al reenviarlo, se lo das a otro.
2. **Limpia antes de publicar** en un sitio público o en un grupo grande: el parámetro de compartir
   dice a la plataforma quién lo puso ahí.
3. **No confíes en el navegador para esto**: quita pocos parámetros, y Chrome ninguno.
4. **Lo que no conoces, déjalo.** Un parámetro raro puede ser el que hace funcionar el enlace. La
   limpieza segura no lo toca por eso.
5. **Si el enlace tiene un `token`, una `signature` o un `expires`, no lo toques y no lo compartas**:
   es la llave de algo, no seguimiento.
6. **Antes de quitar una afiliación, piensa en quién te lo recomendó.** Es su comisión, no un
   rastreador. Por eso la limpieza máxima es opcional.
7. **Un enlace de seguimiento de un boletín no se limpia: se expande.** El enlace entero es el
   identificador; ábrelo desde una herramienta que lo siga por ti y te dé el destino limpio.
8. **Un enlace limpio no es anónimo.** El sitio sigue teniendo tus cookies, tu IP y tu navegador.
   Limpiar quita lo que el enlace añadía, no más.

---

## Anexo A. Candidatas

Lo que no se cubría y podía cubrirse. **Solo T4 tiene spec propia** (la 018); las reglas nuevas del
catálogo son MINOR y llevan su caso en el corpus (Principio X), así que la mayoría no necesita spec
propia sino una revisión del catálogo, salvo T4 y T6, que cambian lo que hace Smart Cleaner. Hoy
están todas hechas.

| # | Candidata | Técnica | Dónde iría | Coste | Notas |
|---|---|---|---|---|---|
| T1 | X: `s` y `t` del botón de compartir | 4 | `tracking-params.json`, acotada a `x.com` y `twitter.com`, `safe` | muy bajo | **Hecha** (catálogo 1.11.0, 2026-12-15), publicada el 2026-12-16: `tracking.x-share`, regla nueva en vez de ampliar `tracking.twitter-share` (cambiarla sería MAJOR). Comprobado contra el proveedor `twitter` de ClearURLs, que quita `s` y `t`. Un `t` con forma de token fuera de X sigue dando `secret-token` (012 research R7) |
| T2 | Adobe `adobe_mc` | 5 | `tracking-params.json`, global, `safe`, motivo `analytics` | muy bajo | **Hecha** (catálogo 1.11.0, 2026-12-15), publicada el 2026-12-16: `tracking.adobe-mc`. Lleva el identificador de visitante entre dominios |
| T3 | AT Internet / Piano `xtor` | 1 | `tracking-params.json`, global, `safe`, motivo `campaign` | muy bajo | **Hecha** (catálogo 1.11.0, 2026-12-15), publicada el 2026-12-16: `tracking.xtor`, en la consulta. En el fragmento, con T4 (018) |
| T4 | Parámetros catalogados dentro del fragmento | 7 | `core` (Smart Cleaner) | medio | Solo con fragmentos de forma `clave=valor&…` y solo nombres del catálogo. Riesgo: las aplicaciones de una sola página usan el fragmento como ruta. Cambia 001 FR-010; necesita spec o enmienda. **Hecha** (2026-12-20, `specs/018-fragment-tracking`) y publicada el mismo día: forma estricta (FR-001), sin reglas nuevas en el catálogo, contrato 1.23.0 (`RemovedItem.location`). 0 cambios en 103 fragmentos legítimos y en las 224 URLs de la 012; el 100 % de 32 casos con seguimiento |
| T5 | Redes de afiliación (`awc`, `clickid`, `aff_id`…) | 6 | `domains/functional-exceptions.json`, `max` | bajo | **Hecha** (catálogo 1.11.0, 2026-12-15), publicada el 2026-12-16: `tracking.affiliate-networks` en `max`, con `awc`, `cjevent`, `sscid`, `tduid`, `ranSiteID` y `ranEAID`. Ninguno aparece en el corpus ni en las 219 URLs legítimas de la 012. `clickid` y `aff_id` quedan fuera: son nombres genéricos sin red propia. `ranMID` también, porque es un ajuste del comercio y no un parámetro de la página |
| T6 | Avisar del identificador por destinatario sin nombre conocido | 3 | Lo cubre la 012, etapa C (FR-033, token aparente) | — | **Hecha** (2026-12-14), publicada el 2026-12-15: `secret-token`, como información y no como limpieza, que rompería enlaces |
| T7 | Prueba de que ninguna regla toca parámetros de firma | 8.3 | `packages/rules/tests` | muy bajo | Una lista de nombres que nunca deben coincidir (`X-Amz-*`, `signature`, `sig`, `token`, `expires`…) comprobada contra todas las reglas del catálogo. Convierte «por construcción» en garantía. **Hecha** (2026-12-15), publicada el 2026-12-16: `packages/rules/tests/signatures.test.ts` |

---

## Anexo B. Lo que este compendio no cambia

- **La limpieza es local.** Ninguna candidata añade una petición de red; la expansión de un enlace
  de seguimiento sigue siendo una acción explícita (001 FR-015).
- **Lo no catalogado se conserva** (001 FR-013). Ninguna regla por patrón ni por entropía quita
  parámetros: la forma de un valor puede justificar un aviso (012), nunca un borrado.
- **El seguimiento no cambia el nivel de Smart Check.** Es privacidad, no seguridad.
- **Sin promesa de anonimato.** Ningún texto dice que un enlace limpio sea anónimo o privado.
- **El producto predica con el ejemplo**: sin cookies, sin analítica de terceros y sin registrar
  URLs (`docs/privacidad.md`).

---

## Anexo C. Normas que respaldan cada técnica

El seguimiento por parámetros **no está regulado por ninguna norma técnica**: cualquier sitio puede
poner en su consulta lo que quiera, y ningún RFC define `utm_*` ni `gclid`. Lo que sí hay son normas
que explican **por qué una URL es un mal sitio para un identificador** y por dónde se filtra, y
posiciones de la IETF sobre la privacidad que este compendio comparte. El marco legal (RGPD,
ePrivacy) se cita solo como contexto, con la advertencia del principio: no es asesoramiento legal.

| Técnica | Normas | Qué aportan aquí |
|---|---|---|
| 0. Cómo se limpia | **RFC 3986** §3.4 (consulta) y §3.5 (fragmento: no se envía al servidor); WHATWG URL Standard (`URLSearchParams`, cómo se separan y decodifican los parámetros) | Qué es un parámetro y por qué el fragmento queda fuera de la limpieza (técnica 7) y dentro del enlace compartible del producto |
| 1. Campaña | — | No hay norma. `utm_*` es una convención de Google Analytics adoptada por el sector; Matomo, Adobe y Piano tienen las suyas |
| 2. Clic publicitario | **RFC 6973** (consideraciones de privacidad: identificadores y correlación); RFC 9110 §10.1.3 (`Referer`, por donde el identificador viaja al siguiente sitio) | El identificador de clic es el caso de libro de correlación entre contextos que describe RFC 6973 |
| 3. Identificador por destinatario | RFC 6973; RFC 3986 §7.5 (información sensible en URIs) | Por qué un identificador personal no debería ir en una URL |
| 4. Quién compartió | RFC 6973 (correlación y divulgación a terceros) | La privacidad que se pierde es la de un tercero, quien compartió, que RFC 6973 trata como divulgación secundaria |
| 5. Identidad entre dominios | **RFC 6265** y su revisión en curso (6265bis: `SameSite` y el aislamiento por sitio); borrador de mitigaciones de rastreo por navegación del Privacy CG del W3C | El parámetro existe para saltarse el aislamiento de cookies que estas normas establecen |
| 6. Afiliación | — | Sin norma técnica; la regulan los contratos de cada red y, para la publicidad encubierta, la legislación de consumo |
| 7. Fuera de la consulta | RFC 3986 §3.5; especificación de fragmentos de texto (*URL Fragment Text Directives*, WICG) | Por qué el fragmento no llega al servidor y qué es `#:~:text=` |
| 8. Lo que no se arregla | **RFC 7258** (la vigilancia generalizada es un ataque); **RFC 8890** (Internet es para las personas usuarias); documentación de AWS Signature Version 4 y de cada servicio de URLs firmadas | Las dos primeras son la postura de fondo del compendio y del Principio V; la tercera, por qué una URL firmada no se toca (8.3) |
| Transversal | **RGPD** (Reglamento (UE) 2016/679) y **directiva ePrivacy** (2002/58/CE, art. 5.3) | Cuándo leer o escribir un identificador en el dispositivo exige consentimiento, y cuándo un identificador de clic es dato personal. Contexto, no criterio técnico |
