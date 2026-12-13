# Páginas de verificación (013, US1)

Registro de lo comprobado a mano para la US1. Solo se anota el **dominio** de cada página, nunca la
URL completa (regla 5 del proyecto).

## Cloudflare: respuesta real (T030)

**Fecha**: 2026-12-12 (04:17 UTC del 2026-12-13), contra producción (`production` en `77c130a`,
catálogo 1.8.0).

Regla temporal de WAF en la zona `urlpocketknife.com`: _Custom rule_ con acción _Managed Challenge_
sobre una ruta inexistente del ápex. El primer intento dio `404` sin la marca porque la regla no
llegó a desplegarse; con la regla desplegada, la ruta respondió así:

| Cabecera | Valor |
|---|---|
| Estado | `403` |
| `cf-mitigated` | `challenge` |
| `server` | `cloudflare` |
| `content-type` | `text/html; charset=UTF-8` |

| Comprobación, contra `api.urlpocketknife.com` | Resultado |
|---|---|
| `POST /v1/inspect` | ✅ un salto `403`, `error.code: "inspect.challenge"` con `provider: "Cloudflare"`, `rule: "challenge.cloudflare"`; `stopReason: "challenge"`, `final: null`, `catalogVersion: "1.8.0"` |
| `POST /v1/check` con `follow: true` | ✅ `level: "incomplete"`, motivo `chain-challenge`; `destination.last` con la ruta y `lastDomain: "urlpocketknife.com"`, `stopReason: "challenge"` |
| `POST /v1/security` | ✅ `redirects` y `headers` en `incomplete` con `inspect.challenge` |
| `POST /v1/headers` | ✅ sin cabeceras, `error.code: "inspect.challenge"`, `stopReason: "challenge"` |

La marca coincide con la documentación del proveedor: `verified` y `reviewed` de
`packages/rules/data/inspect/challenges.json` llevan esta fecha (FR-022). Es un cambio de metadatos,
y el catálogo sube a la **1.8.1** (PATCH): la 1.8.0 publicada la lleva con `verified: null`. La
regla se quitó al terminar.

## AWS WAF (T031)

**Fecha**: 2026-12-12. **Resultado: queda fuera.**

El proyecto no tiene ningún recurso propio en AWS con WAF (decisión de la persona, 2026-12-12), así
que no hay dónde forzar una regla `Challenge` o `CAPTCHA` y capturar la respuesta. Sin esa captura,
FR-022 no deja entrar la marca: `challenge.aws-waf` no está en
`packages/rules/data/inspect/challenges.json`, y una verificación de AWS WAF sigue terminando como
termina hoy la respuesta que la sirve (research R3).

Entra después como cambio MINOR del catálogo, cuando haya una respuesta real que la confirme.

## SC-003: páginas legítimas con widget (T032)

**Fecha**: 2026-12-12. **Resultado: se cumple, 20 de 20, tras corregir el detector** (T043a y T044a).
La primera pasada dio 19 de 20; la tabla la recoge tal como salió, y la corrección va al final de la
sección.

Al menos 20 páginas públicas de acceso o formularios con Turnstile, reCAPTCHA o hCaptcha embebidos,
que hoy llegan a su destino. Esperado: `stopReason: "final"` en todas.

Cómo se hizo: de 91 candidatas se tomaron las que llevan el widget en el HTML que sirven, sin
ejecutar nada: el script o la clase de `challenges.cloudflare.com/turnstile`, de
`google.com/recaptcha` o de `hcaptcha.com`. Se descartaron una que responde `403` a una petición
automática, y por tanto no llega a su destino, y las demos de servicios que resuelven captchas. Cada
página se pidió a `/v1/inspect` de una API local con el código publicado (`77c130a`, catálogo
1.8.1), y no a producción, porque la cuota anónima de `inspect` es de 10 por hora.

| Dominio | Widget | `stopReason` |
|---|---|---|
| haveibeenpwned.com | Turnstile | `final` |
| haveibeenpwned.com | Turnstile | `final` |
| www.abuseipdb.com | reCAPTCHA | `final` |
| www.abuseipdb.com | reCAPTCHA | `final` |
| www.phishtank.com | reCAPTCHA | `final` |
| urlscan.io | reCAPTCHA | `final` |
| pypi.org | hCaptcha | `final` |
| www.openstreetmap.org | Turnstile | `final` |
| login.wordpress.org | reCAPTCHA | `final` |
| wordpress.org | reCAPTCHA | `final` |
| www.google.com | reCAPTCHA | `final` |
| accounts.hcaptcha.com | hCaptcha | `final` |
| www.hcaptcha.com | reCAPTCHA, hCaptcha | `final` |
| www.kaggle.com | reCAPTCHA | `final` |
| gitea.com | hCaptcha | `final` |
| signup.heroku.com | reCAPTCHA | `final` |
| app.netlify.com | reCAPTCHA | `final` |
| www.hostinger.com | Turnstile | `computed-redirect` → `final` tras T044a |
| disqus.com | reCAPTCHA | `final` |
| www.geocaching.com | reCAPTCHA | `final` |

Ninguna página da `challenge`: el widget embebido nunca se toma por una verificación. El fallo es
de la US3: en `www.hostinger.com` la única asignación a `location` que no está en un manejador de
eventos está dentro de una función que solo se llama si falla la carga de un fragmento de Vite
(`const r=()=>{window.location.href=…}`). No se ejecuta al cargar, que es lo que pide FR-030, pero
`detectJsRedirect` solo descarta los manejadores de eventos.

**Alcance, fuera del conjunto de SC-003.** El detector se pasó por el HTML (los primeros 256 KiB,
como el analizador) de 117 páginas legítimas que respondieron, las 91 candidatas y 30 portadas
conocidas: 7 dan `computed-redirect`. Seis tienen una redirección condicional que sí corre al
cargar, el coste que acepta research R7: `www.cloudflare.com` (dos páginas, por idioma),
`www.virustotal.com` (por nombre de host), `mxtoolbox.com` (prueba A/B), `www.mailgun.com` y
`www.booking.com` (tras renovar su token de AWS WAF). La séptima es `www.hostinger.com`.

**Corrección** (FR-030 precisado, research R7, T043a y T044a): la asignación calculada dentro de una
función definida sin llamarla ya no cuenta. Con el detector nuevo sobre el mismo HTML de las 117
páginas solo cambia `www.hostinger.com`, de `computed-redirect` a nada; las seis redirecciones
condicionales siguen detectándose. `POST /v1/inspect` de una API local con la corrección da para
`www.hostinger.com` un salto `200`, `stopReason: "final"`.

## SC-006: tiempos de la fase 2 de Smart Check (T051)

**Fecha**: 2026-12-12 (04:44 UTC del 2026-12-13), en local, con la red real. **Resultado: se
cumple.**

**Criterio** (011 SC-002): el 95 % de las fases 2 terminan en menos de 5 segundos, cadena incluida.

**Método**: el mismo de la 011 (`specs/011-smart-check/validation/quality-gates.md`, SC-002), con
todos los cambios de la 013 activos: `77c130a` más lo que queda en el árbol de trabajo (catálogo
1.8.1, T044a y el ajuste de `Refresh` de T039). La API se arrancó con la configuración `api-8788` de
`.claude/launch.json` (`REPUTATION_SOURCES=tweetfeed`, listas reales: 3670 entradas cargadas) y se
midieron los diez primeros sitios del conjunto de referencia.

```bash
node apps/api/scripts/reference-check.ts --timing http://localhost:8788 --limit 10 --only check
```

| Herramienta | Muestras | p50 | p95 | Máximo | Por debajo del objetivo | Objetivo | De ellas, error | 429 |
|---|---|---|---|---|---|---|---|---|
| check (`follow: true`) | 10 | 0,68 s | 2,19 s | 2,19 s | 10/10 (100 %) | < 5 s | 0 | 0 |

Las más lentas: `https://www.nytimes.com/` 2,19 s, `https://www.bbc.co.uk/` 1,09 s y
`https://www.amazon.com/` 0,87 s. Node v26.5.0. En la 011 (2026-12-11) el p95 fue 2,22 s: leer las
cabeceras de cada salto, buscar la marca de verificación y la cabecera `Refresh` no cambia el tiempo.
