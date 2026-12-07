# Data Model: Versión 3, cuarta parte — cuentas y autoservicio

Las tablas de la 003 y la 005 no cambian. Esta parte añade tres tablas al mismo esquema, propiedad de
`apps/api`, y dos cosas a los planes. Lo único personal que se guarda es la dirección de correo de
cada cuenta (FR-050). Decisiones en [research.md](./research.md).

## Tablas (PostgreSQL, migración `0003-accounts`)

### `accounts`

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` | Clave primaria, generada al crear |
| `email` | `text` | Obligatorio, único. Normalizado: minúsculas y sin espacios alrededor (R4). 3–254 caracteres |
| `organization_id` | `uuid` | Obligatorio, **único**, clave foránea a `organizations.id`: una cuenta, una organización (FR-010) |
| `created_at` | `timestamptz` | Obligatorio |
| `last_active_at` | `timestamptz` | Último acceso. El uso de las claves se lee de `usage_daily` (R10) |
| `deletion_warned_at` | `timestamptz` | Cuándo se envió el aviso de inactividad; nulo si no hay aviso vigente |

Borrar la fila es borrar la cuenta (FR-040): la dirección desaparece con ella. La organización queda,
desactivada y sin vínculo con nadie (FR-041).

### `account_sessions`

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `text` | Clave primaria: el identificador corto del token `uks_<id>_<secreto>`, 12 caracteres base32 en minúsculas, como las claves (003, R2) |
| `account_id` | `uuid` | Obligatorio, clave foránea a `accounts.id`, `ON DELETE CASCADE` |
| `secret_hash` | `bytea` | SHA-256 del secreto, 32 bytes. Nunca el secreto |
| `created_at` | `timestamptz` | Obligatorio |
| `last_used_at` | `timestamptz` | Obligatorio; se actualiza como mucho una vez por hora |

Una sesión vale mientras `last_used_at` sea de hace menos de **30 días** (FR-003). Salir borra la fila;
«cerrar todas» borra las de la cuenta; cambiar de dirección también (FR-007).

### `sign_in_challenges`

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `uuid` | Clave primaria. Es el `challengeId` que recibe la página |
| `purpose` | `text` | `sign-in` o `email-change` |
| `email` | `text` | La dirección a la que se envió, normalizada. **Dato personal**: vive como mucho 15 minutos |
| `account_id` | `uuid` | Solo en `email-change`: la cuenta que cambia de dirección. `ON DELETE CASCADE` |
| `code_hash` | `bytea` | SHA-256 del código de 6 cifras, 32 bytes |
| `link_hash` | `bytea` | SHA-256 del token del enlace, 32 bytes. Solo en `sign-in` |
| `failed_attempts` | `integer` | 0 … 5. Al quinto fallo, el reto se borra (R2) |
| `created_at` | `timestamptz` | Obligatorio |
| `expires_at` | `timestamptz` | `created_at + 15 min` |

Un reto se borra al usarse (con el código o con el enlace: se anulan entre sí), al agotar sus
intentos o al caducar. La API borra los caducados cada 5 minutos, como los lotes vencidos.

### `organizations` (de la 003)

Sin columnas nuevas: el vínculo con la cuenta está en `accounts.organization_id`. Una organización sin
fila en `accounts` es de las que gestiona solo el operador.

## Estados

```text
Cuenta:   (no existe) ──verificar el primer acceso──► activa ──borrar o 24 meses sin actividad──► (no existe)
                                                        │
                                                        └─ 23 meses sin actividad ─► avisada
                                                             └─ entrar o usar una clave ─► activa

Sesión:   (no existe) ──verificar──► válida ──salir, cerrar todas, cambiar correo, 30 días sin uso──► (no existe)

Reto:     (no existe) ──pedir acceso o cambio──► vivo ──usar, 5 fallos o 15 min──► (no existe)
```

## Planes (`apps/api/src/quota/plans.json`)

```text
Plan
├── limits: { [bucket]: { hour?, day? } }      (003; ganan los grupos account y account-sign-in)
├── batch?: { itemsPerDay, itemsPerBatch, concurrentBatches }   (005)
└── maxActiveKeys?: n                          (nuevo; sin él, el plan no admite claves)
```

| Plan | Herramientas de red | Locales | `batches` | `batch` | `maxActiveKeys` |
|---|---|---|---|---|---|
| `anonymous` | 10/h, 50/día | 600/h | 60/h | — | — |
| `trial` (nuevo) | 30/h, 150/día | 1 200/h | 600/h | 50 por lote, 200/día, 1 a la vez | 5 |
| `organization` | 100/h, 1 000/día | 6 000/h | 3 600/h | 1 000 por lote, 10 000/día, 3 a la vez | 20 |

## Límites de acceso (Valkey)

| Grupo | Sujeto | Límite |
|---|---|---|
| `account-sign-in` | Seudónimo diario de la IP (001) | 10/h y 30/día |
| `account-sign-in-email` | HMAC diario de la dirección, con la clave diaria del seudónimo | 5/h y 10/día |
| `account` | La cuenta | 600/h |

Ninguna clave de Valkey contiene una dirección ni una IP.

## Lo que no se guarda

- Contraseñas: no las hay.
- Los códigos, los tokens de los enlaces y los secretos de las sesiones: solo sus resúmenes.
- La dirección anterior a un cambio, ni la de una cuenta borrada.
- Nombre, empresa ni ningún otro dato de perfil.
- Nada que relacione el uso de las herramientas en la web con una cuenta.
