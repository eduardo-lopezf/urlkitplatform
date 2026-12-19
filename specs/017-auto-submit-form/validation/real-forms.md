# Formularios reales (T040, SC-003, research R9)

Con la API local con salida a internet. Del formulario no se anota nada más que su tipo: ni campos, ni
valores, ni datos personales (FR-015, regla 5 del proyecto).

Medido el 2026-12-18 con `inspect()`, el cliente HTTP de la API (`createFetchHop` y `createSafeFetch`,
con su protección SSRF y su `User-Agent`) y el catálogo compilado (1.14.0), desde la máquina de
desarrollo. Las columnas de Smart Check no se rellenan: el nivel lo decide la misma cadena, y
`form-submit` siempre da «incompleto» o más (fila `chain-form-submit`).

## Formularios que envía la persona (objetivo: ninguno en `form-submit`)

| Fecha | URL | Tipo de formulario | `/v1/inspect` |
|---|---|---|---|
| 2026-12-18 | https://github.com/login | inicio de sesión | `final` |
| 2026-12-18 | https://gitlab.com/users/sign_in | inicio de sesión | `timeout` (inspect.timeout) |
| 2026-12-18 | https://news.ycombinator.com/login | inicio de sesión | `final` |
| 2026-12-18 | https://stackoverflow.com/users/login | inicio de sesión | `final` |
| 2026-12-18 | https://www.linkedin.com/login | inicio de sesión | `final` |
| 2026-12-18 | https://www.facebook.com/ | inicio de sesión | `final` |
| 2026-12-18 | https://www.instagram.com/accounts/login/ | inicio de sesión | `final` |
| 2026-12-18 | https://www.paypal.com/signin | inicio de sesión | `final` |
| 2026-12-18 | https://www.dropbox.com/login | inicio de sesión | `final` |
| 2026-12-18 | https://www.netflix.com/login | inicio de sesión | `final` |
| 2026-12-18 | https://www.etsy.com/signin | inicio de sesión | `final` |
| 2026-12-18 | https://bitbucket.org/account/signin/ | inicio de sesión | `final` |
| 2026-12-18 | https://login.yahoo.com/ | inicio de sesión | `final` |
| 2026-12-18 | https://www.wikipedia.org/ | búsqueda | `final` |
| 2026-12-18 | https://duckduckgo.com/html/ | búsqueda | `final` |
| 2026-12-18 | https://www.bing.com/ | búsqueda | `final` |
| 2026-12-18 | https://www.python.org/ | búsqueda | `final` |
| 2026-12-18 | https://www.php.net/ | búsqueda | `final` |
| 2026-12-18 | https://archive.org/ | búsqueda | `final` |
| 2026-12-18 | https://www.gov.uk/search | búsqueda | `final` |
| 2026-12-18 | https://www.craigslist.org/about/sites | búsqueda | `final` |
| 2026-12-18 | https://www.imdb.com/ | búsqueda | `final` |
| 2026-12-18 | https://www.amazon.com/ | búsqueda | `final` |
| 2026-12-18 | https://www.ebay.com/ | búsqueda | `final` |
| 2026-12-18 | https://www.booking.com/ | búsqueda | `computed-redirect` (inspect.computed-redirect) |
| 2026-12-18 | https://www.mozilla.org/en-US/newsletter/ | suscripción | `final` |
| 2026-12-18 | https://www.theguardian.com/email-newsletters | suscripción | `final` |
| 2026-12-18 | https://www.apple.com/ | búsqueda | `final` |
| 2026-12-18 | https://www.ikea.com/ | búsqueda | `final` |
| 2026-12-18 | https://developer.mozilla.org/en-US/ | búsqueda | `final` |
| 2026-12-18 | https://www.bbc.co.uk/search | búsqueda | `final` |
| 2026-12-18 | https://www.nytimes.com/ | suscripción | `final` |
| 2026-12-18 | https://www.spotify.com/ | inicio de sesión | `final` |
| 2026-12-18 | https://www.airbnb.com/ | búsqueda | `final` |

**34 de 34 sin `form-submit`.** `gitlab.com` dio `challenge` en la primera pasada (verificación de
Cloudflare) y `timeout` en la segunda, y `www.booking.com` da `computed-redirect`: los dos son finales de
la 013, no de esta spec.

**Una URL de la lista no era lo que se esperaba**, y se sacó de este conjunto:

| 2026-12-18 | https://www.reddit.com/login/ | inicio de sesión | `form-submit` (inspect.form-submit) |

`www.reddit.com/login/` no sirvió su formulario de inicio de sesión al analizador, sino una
**verificación anti-robots por script**: un manejador de `DOMContentLoaded` calcula una solución, la
pone en un formulario oculto (`GET` a `/login/`) y lo envía con `requestSubmit()`. Un navegador haría lo
mismo, así que es un **verdadero positivo** de la técnica 5.5, no un falso positivo: antes de la 017,
Redirect Inspector daba `final` y Smart Check juzgaba esa página de verificación como si fuera el
destino. Además destapó un hueco del detector: `var e = document.forms[0], n = …` no se identificaba,
porque el valor de la variable se leía hasta el `;`. Se corrigió (el valor termina en la primera coma
fuera de corchetes), con su prueba en `inspect-form.test.ts`, y en la segunda pasada la página se
identifica entera: `GET https://www.reddit.com/login/`.

## Formularios autoenviados legítimos (se registra el resultado)

Las páginas de SAML, de `form_post` de OpenID Connect y de 3-D Secure solo aparecen dentro de un flujo
con sesión, así que, como dice research R9, se sirvieron en local **réplicas escritas a partir de la
forma que publican esas plantillas** (no copias): el mecanismo de envío (`<body onload>`,
`setTimeout` con cadena, acceso por nombre, `getElementById`, jQuery, script externo, marco oculto) es
el de cada una; las direcciones y los valores son inventados.

| Fecha | Origen | Tipo | `/v1/inspect` |
|---|---|---|---|
| 2026-12-18 | réplica local | SAML POST binding, forma de Keycloak (`<body onload>`) | `form-submit` → POST https://sp.example/saml/acs |
| 2026-12-18 | réplica local | SAML POST binding, forma de Shibboleth IdP (`<body onload>`) | `form-submit` → POST https://sp.example/Shibboleth.sso/SAML2/POST |
| 2026-12-18 | réplica local | SAML POST binding, forma de AD FS (`setTimeout` con cadena) | `form-submit` → POST https://sp.example/acs |
| 2026-12-18 | réplica local | SAML POST binding, forma de SimpleSAMLphp (script externo) | `final` |
| 2026-12-18 | réplica local | OpenID Connect `response_mode=form_post`, ejemplo de la especificación | `form-submit` → POST https://client.example.org/callback |
| 2026-12-18 | réplica local | OpenID Connect `form_post` con `window.onload` | `form-submit` → POST https://client.example.org/callback |
| 2026-12-18 | réplica local | 3-D Secure 1.0, envío al ACS por acceso por nombre | `form-submit` → POST https://acs.example/pareq |
| 2026-12-18 | réplica local | Pasarela de pago, formulario de redirección por `getElementById` | `form-submit` → POST https://checkout.psp.example/pay |
| 2026-12-18 | réplica local | Pasarela de pago, acceso por nombre en un script | `form-submit` → POST https://payments.psp.example/hosted |
| 2026-12-18 | réplica local | Inicio de sesión único con jQuery (`$(...).submit()`) | `form-submit` → ? sin dirección |
| 2026-12-18 | réplica local | 3-D Secure 2, `threeDSMethod` en un marco oculto | `final` |

## Resultado

**SC-003 se cumple.** Ninguna de las 34 páginas con formularios que envía la persona pasa a
`form-submit`. De las 11 réplicas de formularios autoenviados legítimos, **9 pasan a «incompleto»**,
que es el coste aceptado en las Clarifications del 2026-12-18; una sin dirección (`$('#autoSubmit')`,
FR-013). Las otras dos llegan a su destino como hoy, por dos límites conocidos:

- **SimpleSAMLphp** envía el formulario desde un script externo (`post.js`), que el analizador no
  descarga (001 FR-033): no se ve el envío.
- **3-D Secure 2** envía `threeDSMethodData` a un marco oculto: la página no se va, así que no cuenta
  (FR-014). Es lo correcto.
