# Quickstart: validar las cuentas

Guía para comprobar de principio a fin que la feature funciona. Los detalles están en
[contracts/api-account.md](./contracts/api-account.md) y [data-model.md](./data-model.md).

## Requisitos

- Lo de la 005: Node ≥ 24, pnpm 10, Docker, PostgreSQL y Valkey.
- Mailpit, que recoge los correos de desarrollo:

  ```bash
  docker compose up -d
  ```

  Su bandeja está en `http://localhost:8025`.

- La API con `DATABASE_URL` y `SMTP_URL=smtp://localhost:1025` (`.env.example`), y la web:

  ```bash
  pnpm dev
  ```

## Escenarios

| # | Historia | Pasos | Resultado esperado |
|---|---|---|---|
| 1 | P1 | En `/es/account/sign-in`, pedir acceso con una dirección nueva | La página pide el código; en Mailpit hay un correo con un código de 6 cifras y un enlace |
| 2 | P1 | Escribir el código | Entra: la cuenta muestra la dirección, una organización `cuenta-…` y el plan `trial` |
| 3 | P1 | Salir, pedir acceso otra vez y abrir el enlace del correo | La página pide confirmar; al pulsar «Entrar», entra. El código de ese correo ya no vale |
| 4 | P1 | Abrir un enlace sin pulsar «Entrar», y después usar su código | El código sigue valiendo: abrir el enlace no gasta nada |
| 5 | P1 | Tres códigos incorrectos, y luego dos más | `account.code-invalid` con 2, 1… intentos; al quinto, `account.challenge-expired` |
| 6 | P1 | Pedir acceso con una dirección que ya tiene cuenta y con una que no | Las dos respuestas son iguales (202, mismo cuerpo) |
| 7 | P1 | Con la sesión abierta, usar Smart Cleaner y HTTP Headers en la web | Funcionan como siempre; las herramientas de desarrollo muestran que no hay cookies ni cabecera `Authorization` |
| 8 | P1 | Dos pestañas en la cuenta; salir en una | La otra pasa a la pantalla de entrada |
| 9 | P2 | Crear una clave, copiarla y usarla en `POST /v1/clean` | Se muestra una vez; la petición responde 200 con las cabeceras `RateLimit-*` del plan `trial` |
| 10 | P2 | Crear claves hasta la sexta | La sexta: `account.key-limit` |
| 11 | P2 | Revocar una clave y usarla un minuto después | `401 auth.invalid` |
| 12 | P2 | Usar el token de sesión en `POST /v1/clean`, y una clave en `GET /v1/account` | `401 auth.invalid` en los dos |
| 13 | P3 | Tras peticiones con dos claves, ver el consumo; compararlo con `admin usage show` | Los mismos recuentos, por día, herramienta y clave |
| 14 | P3 | Cambiar la dirección | Llega un código a la nueva y un aviso a la antigua; las demás sesiones se cierran |
| 15 | P3 | Borrar la cuenta escribiendo mal la dirección, y luego bien | La primera vez, `account.confirm-mismatch`; la segunda, la cuenta desaparece y sus claves dejan de valer en menos de un minuto |
| 16 | P3 | Reloj adelantado 23 meses y luego 24 (prueba automática) | Primero llega el aviso de inactividad; después la cuenta se borra |
| 17 | P3 | `admin account create --email … --org Acme`, y entrar con esa dirección | La cuenta gestiona la organización `Acme` existente |
| 18 | Cierre | Parar Mailpit y pedir acceso | `503 mail.unavailable`; las herramientas y las sesiones abiertas siguen funcionando |

## Privacidad

- `docker compose logs api` tras los escenarios: ninguna dirección de correo, código, token de enlace
  ni token `uks_`.
- En el navegador: ninguna cookie en ninguna página; el token solo aparece en `localStorage` tras
  entrar, y ninguna página de herramienta lo lee (prueba e2e).
- Tras el escenario 15: `SELECT count(*) FROM accounts WHERE email = '<dirección>'` y la misma
  búsqueda en `sign_in_challenges` dan 0.
- `docs/privacidad.md` describe qué se guarda de una cuenta, el proveedor de correo y cómo borrarla.

## Puertas de calidad

`pnpm lint`, `pnpm typecheck`, `pnpm boundaries`, `pnpm test` (con `DATABASE_URL`, `REDIS_URL` y
`SMTP_URL`), `pnpm test:e2e`, `pnpm build`, `pnpm size` y `pnpm lhci` en verde, con las páginas de la
cuenta incluidas en Lighthouse y axe. Si cambia Compose, también `infrastructure/check-selfhosted.sh`.
