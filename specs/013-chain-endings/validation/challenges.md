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

**Fecha**: pendiente.

Pendiente: sin un recurso propio con una regla `Challenge` o `CAPTCHA`, la marca `challenge.aws-waf`
no entra (research R3).

## SC-003: páginas legítimas con widget (T032)

**Fecha**: pendiente.

Al menos 20 páginas públicas de acceso o formularios con Turnstile, reCAPTCHA o hCaptcha embebidos,
que hoy llegan a su destino. Esperado: `stopReason: "final"` en todas.

| Dominio | Widget | `stopReason` |
|---|---|---|

## SC-006: tiempos de la fase 2 de Smart Check (T051)

**Fecha**: pendiente.
