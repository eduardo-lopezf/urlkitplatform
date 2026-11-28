# Quickstart: validar los informes (008)

Guía para comprobar de principio a fin que la feature funciona. Los detalles de cada operación están
en [contracts/api-reports.md](./contracts/api-reports.md); las estructuras, en
[data-model.md](./data-model.md).

## Requisitos

- La pila de desarrollo de la 007: PostgreSQL, Valkey y Mailpit con `docker compose up -d` (en esta
  máquina, `POSTGRES_PORT=5433`), y la API con `SMTP_URL` hacia Mailpit.
- Para los tiempos de SC-002, el perfil `selfhosted` reconstruido con el código de la 008.
- `pnpm dev` (web en el 4321, API en el 8787).

Una cuenta con historial se siembra con `apps/api/scripts/seed-history.ts --email <dirección de prueba>`
(007), que escribe el token de sesión. Un lote se crea con una clave de la CLI, como en la 005.

## Escenarios

| # | Qué hacer | Qué debe pasar |
|---|---|---|
| 1 | En `/es/account/history`, filtrar por «Explain URL» y pulsar «Descargar informe» | Se abre en línea la elección de formato y el aviso de que el fichero lleva las URLs completas; aún no hay ninguna petición de informe |
| 2 | Elegir «Documento» y «Descargar» | Se descarga `urlkit-history-report-<fecha>.html` con solo las entradas de Explain URL; el documento dice el filtro aplicado |
| 3 | Abrir el documento sin conexión | Se ve el resumen antes de la tabla; no hay enlaces, scripts ni peticiones de red |
| 4 | Imprimirlo o guardarlo como PDF desde el navegador | Se lee en A4, en blanco y negro, sin columnas cortadas y con la cabecera de la tabla en cada página |
| 5 | Repetir con «CSV» y abrirlo en una hoja de cálculo | Una fila por entrada, con acentos bien; las columnas comunes y las de Explain URL |
| 6 | Los mismos pasos en `/en/account/history` | El informe está en inglés; los códigos son los mismos |
| 7 | Filtrar por un dominio sin entradas | «Descargar informe» está desactivado y se explica por qué |
| 8 | Guardar una entrada con un título o una URL hostil (vectores de `report-vectors.json`) y generar los dos formatos | En el documento se ve como texto; en el CSV, ninguna celda empieza por `=`, `+`, `-` ni `@` sin el `'` |
| 9 | Con más entradas que `report.maxEntries` (cambiando `plans.json` solo en la prueba) | `422 report.too-many-entries` con el máximo; no se descarga nada |
| 10 | Pedir el informe del historial con una clave `uk_` | `401 auth.invalid` |
| 11 | Con una clave, crear un lote de 20 URLs y pedir su informe mientras corre | `409 batch.not-finished` |
| 12 | Cuando termina, pedir `format=csv` y `format=html` | 20 filas en el orden de envío, con resultados y errores; los totales del resumen coinciden con las filas; `expiresAt` del lote no cambia |
| 13 | Cancelar otro lote a medias y pedir su informe | Las entradas no analizadas aparecen como canceladas (`skipped`) |
| 14 | Pedir el informe de un lote de otra organización o ya borrado | `404 batch.not-found` |
| 15 | Contar las filas de todas las tablas y las claves de Valkey antes y después de los escenarios 2–13 | Solo cambian los contadores del limitador |
| 16 | Revisar los registros de la API de toda la validación | Solo eventos `report.generated` con fuente, formato, recuento y resultado; ninguna URL ni dominio |
| 17 | 31 informes seguidos en una hora | El 31.º responde `429 quota.exceeded`; las herramientas siguen funcionando |

## Tiempos (SC-002)

Con el perfil `selfhosted`, una cuenta con 1 000 entradas y un lote de 1 000 entradas: 20 informes de
cada fuente y formato. El p95 debe estar por debajo de 5 s. Se anota en
`validation/quickstart.md`.

## Puertas de calidad

`pnpm lint`, `pnpm typecheck`, `pnpm boundaries`, `pnpm test` (con `DATABASE_URL`, `REDIS_URL`,
`SMTP_URL` y `MAILPIT_URL`), `PW_CHANNEL=chrome pnpm test:e2e`, `pnpm build`, `pnpm size`, `pnpm lhci`
e `infrastructure/check-selfhosted.sh`.
