# Quickstart: validar el análisis por lotes

Guía para comprobar de principio a fin que la feature funciona. Los detalles están en
[contracts/api-batches.md](./contracts/api-batches.md) y [data-model.md](./data-model.md).

## Requisitos

- Lo de la 003: Node ≥ 24, pnpm 10, Docker, PostgreSQL y Valkey de desarrollo:

  ```bash
  docker compose up -d
  ```

- La API y el proceso de trabajo con la base de datos (`DATABASE_URL` como en `.env.example`);
  `pnpm dev` arranca los dos y aplica las migraciones:

  ```bash
  pnpm dev
  ```

- Una organización con el plan `organization` y una clave, creadas con la CLI como en el quickstart
  de la 003 (escenario 1). En los pasos, `<clave>` es esa clave y `<otra>` una clave de una segunda
  organización.

## Escenarios

| # | Historia | Pasos | Resultado esperado |
|---|---|---|---|
| 1 | P1 | `POST /v1/batches` con `<clave>`, `tool: "clean"` y 20 URLs con parámetros de seguimiento | 202 al momento con `Batch` en `queued`, `Location` y `expiresAt` 48 h después; `RateLimit-*` de la cuota diaria de lotes |
| 2 | P1 | `GET /v1/batches/{id}` hasta que esté `completed`, y luego `GET …/results` | 20 entradas en orden de posición; cada `result` es idéntico al de `POST /v1/clean` con la misma URL; `expiresAt` pasa a 24 h después de `finishedAt` |
| 3 | P1 | Un lote `security` con `https://expired.badssl.com/`, `http://127.0.0.1/`, una URL mal formada y un elemento sin `url` | El lote termina; cada una de las tres primeras tiene lo mismo que devuelve `POST /v1/security` con esa URL (revisión, bloqueo SSRF o error de validación) y la cuarta `request.invalid`. Nada hace fallar el lote |
| 4 | P1 | `POST /v1/batches` sin `Authorization`; luego con `Authorization: Bearer x` | 401 `auth.missing` y 401 `auth.invalid`, los dos con `WWW-Authenticate: Bearer` |
| 5 | P1 | `items: []`; 1 001 elementos; `tool: "nope"`; un cuerpo de 3 MiB | 400 `request.invalid` en los tres primeros, 400 `request.too-large` en el último; ningún lote creado (`GET /v1/batches` no cambia) |
| 6 | P2 | Un lote `security` de 200 URLs; mientras avanza, `GET /v1/batches/{id}` y `GET …/results` | Los recuentos crecen; las entradas terminadas traen resultado y las demás `pending` |
| 7 | P2 | Cancelar ese lote a mitad; recogerlo; cancelarlo otra vez | 200 `cancelled`; los resultados obtenidos siguen y el resto sale `skipped`; la segunda vez, 409 `batch.finished` |
| 8 | P2 | `DELETE /v1/batches/{id}` y luego `GET` del mismo `id` | 204, y después 404 `batch.not-found`; en la base de datos no quedan filas del lote |
| 9 | P2 | `GET`, `…/results`, `…/cancel` y `DELETE` de un lote de la primera organización con `<otra>` | 404 `batch.not-found` en los cuatro, con el mismo cuerpo que para un `id` inventado |
| 10 | P2 | Adelantar el reloj de la prueba de conservación 24 h tras terminar un lote (prueba automática) | El borrado lo elimina; `GET` responde 404 |
| 11 | P3 | Tres lotes a la vez y un cuarto; luego entradas por encima de `itemsPerDay` | El cuarto, 429 `quota.exceeded` con `Retry-After: 60`; el de exceso diario, 429 con el tiempo hasta el fin de la ventana; los lotes en curso siguen |
| 12 | P3 | Con un lote en curso, `POST /v1/headers` con `<clave>` | Sus `RateLimit-*` son los del grupo `headers` y no han bajado por el lote |
| 13 | P3 | Lanzar un lote de 300 URLs, parar el proceso de trabajo a mitad (`docker compose restart batch-worker` en el perfil `full`) | El lote termina tras el reinicio; 300 entradas, cada una con un único resultado o error |
| 14 | P3 | Desactivar la organización con la CLI durante un lote | El lote pasa a `cancelled` en menos de un minuto; las claves responden `auth.invalid` |
| 15 | Cierre | `admin batch list` y `admin usage show <org>` | La lista muestra lotes con recuentos y fechas, sin URLs; el consumo suma las entradas analizadas por herramienta y un uso `batch` por lote |

## Medición (fuera de CI)

`apps/api/scripts/batch-load.ts`, contra el perfil `selfhosted` en local y después en producción
como parte de 001/T113:

- **SC-001**: un lote `security` de 1 000 entradas de la lista de sitios de SC-003 de la 002; tiempo
  desde la creación hasta `completed`. Debe ser menor de 30 minutos.
- **SC-003**: p95 de 200 peticiones individuales a `headers` y `clean`, primero sin lotes y luego
  con dos organizaciones procesando un lote de 1 000 cada una. La diferencia debe ser ≤ 10 %.

Registra la fecha, el lugar, `BATCH_CONCURRENCY` y los resultados en
`specs/005-batch-analysis/validation/`.

## Privacidad

- Tras los escenarios, `docker compose logs api batch-worker` no contiene ninguna de las URLs
  enviadas, ni sus rutas ni consultas (como mucho el dominio registrable en las trazas).
- `SELECT count(*) FROM batch_items` es 0 una hora después de vencer o borrar todos los lotes.
- `docs/privacidad.md` describe qué se guarda de un lote, durante cuánto tiempo y cómo borrarlo.

## Puertas de calidad

`pnpm lint`, `pnpm typecheck`, `pnpm boundaries`, `pnpm test` (con `DATABASE_URL` y `REDIS_URL`),
`pnpm test:e2e`, `pnpm build`, `pnpm size` y `pnpm lhci` en verde; `size` y `lhci` sin cambios,
porque la web no cambia. Si cambia Compose, `infrastructure/check-selfhosted.sh` también.
