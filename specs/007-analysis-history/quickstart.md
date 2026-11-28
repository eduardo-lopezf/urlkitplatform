# Quickstart: validar el historial

Guía para comprobar de principio a fin que la feature funciona. Los detalles están en
[contracts/api-history.md](./contracts/api-history.md) y [data-model.md](./data-model.md).

## Requisitos

- Lo de la 006: Node ≥ 24, pnpm 10, Docker con PostgreSQL, Valkey y Mailpit
  (`docker compose up -d`), y la API con `DATABASE_URL` y `SMTP_URL`.
- La web y la API: `pnpm dev`.
- Una cuenta con el plan `trial`, creada entrando en `/es/account/sign-in` con el código que llega a
  Mailpit (`http://localhost:8025`).

## Escenarios

| # | Historia | Pasos | Resultado esperado |
|---|---|---|---|
| 1 | P1 | Con sesión, en Security Analysis, analizar un enlace y pulsar «Guardar en el historial» | Aparece en línea el aviso de que se guardará la URL completa, con «Confirmar» y «Cancelar». Ninguna petición ha llevado `Authorization` todavía |
| 2 | P1 | Confirmar | La página dice «Guardado» y el resultado sigue en pantalla. Es la única petición con `Authorization` de la página, a `/v1/account/history` |
| 3 | P1 | En Smart Cleaner, guardar un resultado | El aviso dice además que la URL saldrá del navegador. Antes de confirmar, la pestaña Red no muestra ninguna petición con la URL |
| 4 | P1 | Analizar sin pulsar «Guardar» en las diez herramientas | No se guarda nada; ninguna petición lleva `Authorization` y la página no lee la sesión |
| 5 | P1 | Sin sesión, pulsar «Guardar» y confirmar | «Entra en tu cuenta para guardar», con un enlace a otra pestaña; al entrar allí y volver, guardar funciona |
| 6 | P1 | Doble clic en «Confirmar» | Una sola entrada |
| 7 | P1 | Llenar el historial (con `maxEntries` bajado en un `plans.json` de prueba) y guardar otra | `history.full`; no se borra nada |
| 8 | P2 | En `/es/account/history`, abrir la entrada del escenario 2 | El mismo resultado que se vio al guardar, con la fecha, las opciones y `catalogVersion` |
| 9 | P2 | Cambiar a `/en/account/history` y abrir la misma entrada | El resultado, en inglés |
| 10 | P2 | Pulsar «Volver a analizar» | Se abre Security Analysis con la URL en el fragmento; el análisis nuevo no cambia la entrada |
| 11 | P2 | Guardar en URL Parser `javascript:alert(1)` y abrir la entrada | Se ve como texto, sin enlace activo |
| 12 | P3 | Con entradas de varias herramientas y dominios, filtrar por `Example.COM` y por herramienta | Solo las entradas de ese dominio registrable o de esa herramienta |
| 13 | P3 | Descargar el historial | Un fichero `urlkit-history-<fecha>.json` con todas las entradas, cada una con `input`, `result` y versiones |
| 14 | P3 | Borrar una entrada, y luego borrar todas con la confirmación | Desaparecen de la lista; `GET /v1/account/history/{id}` responde `404 history.not-found` |
| 15 | P3 | Guardar una entrada y borrar la cuenta | En PostgreSQL no queda ninguna fila suya en `history_entries` |
| 16 | — | Usar una clave `uk_` en `GET /v1/account/history` | `401 auth.invalid` |
| 17 | — | Desactivar la organización con la CLI e intentar guardar; después consultar | Guardar: `403 account.organization-inactive`; consultar y descargar funcionan |
| 18 | — | Ejecutar `account list` en la CLI | Una columna `history` con el número de entradas, sin URLs |

## Privacidad

- Guardar entradas con URLs marcadas (`https://marca-007.example/?token=secreto`) y buscar `marca-007`
  y `secreto` en los registros de la API (`docker compose logs api`) y en Mailpit: no aparecen.
- Hacer una copia con la orden de `infrastructure/README.md` y restaurarla en una base vacía: el
  historial está; los lotes, no.

## Puertas de calidad

```bash
pnpm lint
```

```bash
pnpm typecheck
```

```bash
DATABASE_URL=postgres://urlkit:urlkit@localhost:5432/urlkit REDIS_URL=redis://localhost:6379 pnpm test
```

```bash
pnpm test:e2e
```

```bash
pnpm build && pnpm size
```

```bash
pnpm boundaries
```

Se registran en `validation/quality-gates.md` y los escenarios en `validation/quickstart.md`.
