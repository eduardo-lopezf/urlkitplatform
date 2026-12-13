# Páginas de verificación (013, US1)

Registro de lo comprobado a mano para la US1. Solo se anota el **dominio** de cada página, nunca la
URL completa (regla 5 del proyecto).

## Cloudflare: respuesta real (T030)

**Fecha**: pendiente.

Pendiente: forzar una regla de WAF _Managed Challenge_ sobre un nombre propio del proyecto, pedirlo
con el analizador, anotar aquí la cabecera recibida y el resultado de `/v1/inspect`, y quitar la regla
al terminar. Con la fecha se rellenan `verified` y `reviewed` de
`packages/rules/data/inspect/challenges.json` (FR-022).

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
