# Contract: `/v1/account`

Operaciones nuevas de la API pública, con la etiqueta `account` en `/v1/openapi.json` y el esquema de
seguridad `accountSession`. Los esquemas se declaran en `packages/contracts/src/v1/account.ts` con
Zod, como el resto de `/v1` (Principio IX). Ningún endpoint existente cambia. Decisiones en
[research.md](../research.md).

## Comunes

- **Credencial**: `Authorization: Bearer uks_<id>_<secreto>`, el token de sesión (R1). No es una clave:
  - en `/v1/account`, una clave `uk_` es `401 auth.invalid`;
  - en las herramientas y en `/v1/batches`, un token `uks_` es `401 auth.invalid`.
- **Sin sesión** en una operación que la exige: `401 auth.missing`; sesión no válida, caducada o de
  una cuenta borrada: `401 auth.invalid`. Las dos con `WWW-Authenticate: Bearer`.
- **CORS**: solo en `/v1/account/*` se permiten `Authorization` y `DELETE`, y solo desde el origen de
  la web (R6).
- **Límites**: las operaciones con sesión cuentan en el grupo `account` (600/h por cuenta); pedir
  acceso, en los de `account-sign-in` (data-model.md). Mismas cabeceras `RateLimit-*` y `429
  quota.exceeded` que el resto de la API.
- **Almacén no disponible**: `503 account.unavailable`, `Retry-After: 30`.
- **Correo que no sale**: `503 mail.unavailable`, `Retry-After: 60`; no se crea ningún reto.
- **Cuerpos de error**: `ToolError`, como el resto de `/v1`.

## Entrar

### `POST /v1/account/sign-in`

Cuerpo: `{ "email": "…", "lang": "es" | "en" }`. Sin sesión.

| Estado | Cuándo | Cuerpo |
|---|---|---|
| 202 | Siempre que la dirección sea válida, tenga cuenta o no (FR-004) | `{ challengeId, expiresAt }` |
| 400 | Dirección mal formada | `request.invalid` |
| 429 | Límite de acceso por visitante o por dirección | `quota.exceeded` |
| 503 | El correo no sale | `mail.unavailable` |

El correo, en el idioma pedido, lleva el código de 6 cifras y el enlace
`<web>/<lang>/account/sign-in#t=<token>`.

### `POST /v1/account/verify`

Cuerpo: `{ "challengeId": "…", "code": "123456" }` o `{ "link": "<token>" }`. Sin sesión.

| Estado | Cuándo | Cuerpo |
|---|---|---|
| 200 | Código o enlace correctos. Si la dirección no tenía cuenta, se crea con su organización y el plan `trial` | `{ session: "uks_…", account: Account }` |
| 400 | Código incorrecto con intentos restantes | `account.code-invalid`, con los intentos que quedan en `message.params.attemptsLeft` |
| 410 | Reto caducado, usado o agotado (5 fallos) | `account.challenge-expired` |

### `POST /v1/account/sign-out` · `POST /v1/account/sign-out-all`

Con sesión. `204`: la sesión actual, o todas las de la cuenta, dejan de valer al momento.

## La cuenta

### `GET /v1/account`

Con sesión. `200`:

```text
Account
├── email
├── createdAt
├── organization: { id, name, status, plan }
├── limits: [{ bucket, tools, hour?, day?, remaining, resetSeconds }]   lo que queda, sin gastarlo (FR-031)
├── batch?: { itemsPerDay, itemsPerBatch, concurrentBatches, remainingToday }
└── maxActiveKeys
```

## Claves

| Operación | Respuesta |
|---|---|
| `GET /v1/account/keys` | `200 { keys: [{ id, createdAt, revokedAt? }] }`. Nunca el secreto |
| `POST /v1/account/keys` | `201 { id, key: "uk_…", createdAt }`: la clave completa, **una sola vez**. `409 account.key-limit` si ya hay `maxActiveKeys` activas. `403 account.organization-inactive` si la organización está desactivada |
| `POST /v1/account/keys/{id}/revoke` | `200 { id, revokedAt }`; revocar otra vez no cambia nada. `404 account.key-not-found` si la clave no es de la organización |

Una clave creada aquí es idéntica a una creada por el operador (FR-021).

## Consumo

### `GET /v1/account/usage?from=AAAA-MM-DD&to=AAAA-MM-DD`

Con sesión. `200 { rows: [{ day, keyId, bucket, count }], total }`, de los últimos 13 meses como
mucho: los mismos recuentos que `usage show` de la CLI (003). Sin URLs ni IPs.

## Cambiar de dirección

| Operación | Respuesta |
|---|---|
| `POST /v1/account/email` `{ email, lang }` | `202 { challengeId, expiresAt }`, también si la dirección nueva ya tiene cuenta (FR-004); en ese caso el código nunca vale |
| `POST /v1/account/email/verify` `{ challengeId, code }` | `200 { session: "uks_…", account: Account }`: la dirección cambia, todas las sesiones anteriores se cierran y se abre una nueva para esta página. La dirección antigua recibe un aviso. `400 account.code-invalid` y `410 account.challenge-expired` como al entrar |

## Borrar la cuenta

### `DELETE /v1/account`

Con sesión. Cuerpo: `{ "confirm": "<dirección de la cuenta>" }`.

| Estado | Cuándo |
|---|---|
| 204 | Cuenta borrada: dirección, sesiones y retos; organización desactivada; sus claves dejan de valer en menos de un minuto y sus lotes se cancelan (005, FR-026) |
| 400 | `confirm` no coincide con la dirección: `account.confirm-mismatch`. No se borra nada |

## Códigos nuevos (`packages/contracts/src/errors.ts`)

| Código | Estado | Significado |
|---|---|---|
| `account.code-invalid` | 400 | Código incorrecto; `message.params.attemptsLeft` dice cuántos quedan (`ToolError` no cambia) |
| `account.challenge-expired` | 410 | El reto caducó, se usó o agotó sus intentos: hay que pedir otro |
| `account.key-limit` | 409 | La organización ya tiene el máximo de claves activas de su plan |
| `account.key-not-found` | 404 | La clave no existe para esta organización |
| `account.organization-inactive` | 403 | La organización está desactivada: se puede ver la cuenta, no crear claves |
| `account.confirm-mismatch` | 400 | La confirmación del borrado no coincide |
| `account.unavailable` | 503 | El almacén de cuentas no responde |
| `mail.unavailable` | 503 | El correo no se pudo enviar; reintenta más tarde |

Como el resto de códigos de contrato, no llevan textos en `packages/i18n` para la API (003, T012). La
**web** sí los traduce en sus páginas, con sus propios textos.

## Correos

Todos en el idioma pedido, sin imágenes remotas, enlaces de seguimiento ni contenido comercial
(FR-055).

| Correo | Cuándo | Contenido |
|---|---|---|
| Acceso | `sign-in` | Código, enlace y caducidad. «Si no lo pediste, ignora este correo» |
| Verificar la dirección nueva | `email` | Código y caducidad |
| Aviso a la dirección antigua | Al completar un cambio | Que la dirección cambió y qué hacer si no fue la persona |
| Aviso de inactividad | 30 días antes del borrado (FR-042) | Fecha del borrado y que entrar lo cancela |

## CLI del operador (`apps/api/src/admin/cli.ts`)

Con la forma de las órdenes de la 003:

```text
account create --email <dirección> --org <org>   cuenta para una organización existente (FR-012)
account list [--json]                            id, organización, alta y última actividad; la dirección solo con --show-email
account delete <id|dirección>                    como DELETE /v1/account
```

`account create` no envía nada: la persona entra después pidiendo acceso con esa dirección. Códigos
de salida 0, 1 y 2, como el resto.
