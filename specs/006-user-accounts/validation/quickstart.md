# Validación: escenarios del quickstart (006/T060)

**Fecha**: 2026-11-19 · **Contra**: el perfil `selfhosted` local (API en el 8787, en contenedor y en
modo producción) con `SMTP_URL=smtp://mailpit:1025` y el Mailpit de desarrollo; los códigos y los
enlaces se leyeron con la API de Mailpit, nunca de un registro. Las páginas de la web, con las
pruebas e2e (`apps/web/tests/e2e/account.spec.ts` y `privacy.spec.ts`), que simulan `/v1/account`.

| # | Resultado |
| --- | --- |
| 1 | ✅ 202; llega un correo con un código de 6 cifras y un enlace a `/es/account/sign-in#t=…` |
| 2 | ✅ Entra con el código: organización `cuenta-…` en el plan `trial` |
| 3 | ✅ Entra con el enlace; después, el código de ese mismo correo da 410 `account.challenge-expired` |
| 4 | ✅ Sin abrir el enlace, el código del correo sigue valiendo. Que abrir el enlace no gasta nada lo prueba la e2e: la página solo envía el token al pulsar «Entrar» |
| 5 | ✅ Cuatro códigos erróneos: `attemptsLeft` 4, 3, 2 y 1; el quinto, 410 |
| 6 | ✅ Misma respuesta (202 y mismas claves) para una dirección con cuenta y otra sin ella |
| 7 | ✅ Por la e2e: con una sesión guardada, ninguna página de herramienta envía `Authorization`, lee la sesión ni pone cookies |
| 8 | ✅ Por la e2e: al salir en una pestaña, la otra vuelve a la entrada |
| 9 | ✅ La clave propia funciona en `POST /v1/clean` con `RateLimit-Limit: 1200`, el del plan `trial` |
| 10 | ✅ Cinco claves; la sexta, 409 `account.key-limit` |
| 11 | ✅ Revocada, rechazada a los 30 s (la caché de la 003); la otra clave sigue |
| 12 | ✅ Una sesión en `/v1/clean` y una clave en `/v1/account`: 401 `auth.invalid` en los dos |
| 13 | ✅ El consumo de la cuenta (16) coincide con `usage show` de la CLI (16) |
| 14 | ✅ Cambio de dirección con su código: la sesión anterior da 401 y la dirección antigua recibe el aviso |
| 15 | ✅ Confirmación errónea: 400 `account.confirm-mismatch`; la buena: 204, la clave deja de valer y no queda ninguna fila con la dirección |
| 16 | ✅ Por pruebas automáticas con reloj inyectado (`tests/unit/account/inactivity.test.ts` y `tests/integration/account-deletion.test.ts`) |
| 17 | ✅ `account create --email … --org Acme-…` y entrar con esa dirección: gestiona la organización existente, en su plan `organization` |
| 18 | ✅ Con Mailpit parado: 503 `mail.unavailable`; las herramientas y la sesión abierta siguen funcionando |

**SC-001**: la parte de la API (pedir acceso, entrar con el código, crear una clave y usarla) tarda
1,1 s; el resto son el tiempo de leer el correo y copiar la clave. Que lo consiga una persona en
menos de 5 minutos sin ayuda queda para una prueba con personas, como las de la 004 y la 005:
protocolo y ensayo en [`usability.md`](./usability.md).

## Lo que encontró

- **La dirección anterior quedaba en un reto pendiente (escenario 15).** Un acceso pedido con la
  dirección antigua, y no usado, sobrevivía al cambio de dirección hasta 15 minutos, en contra de
  FR-050. `changeEmail()` borra ahora, en la misma operación, los retos de entrada de la dirección
  antigua, en los dos almacenes, con su caso en `tests/account-store-behaviour.ts`. Repetido: ninguna
  fila.

## Privacidad

- Registros de `api` durante la ejecución (52 líneas): ninguna dirección, código, token de enlace,
  token `uks_` ni clave.
- Al terminar: ninguna cuenta. Quedan dos retos de entrada de direcciones sin cuenta del escenario
  6, que caducan solos a los 15 minutos.
- Las organizaciones de prueba (`cuenta-…` y `Acme-…`) quedan desactivadas y sin cuenta en la base
  de desarrollo.
