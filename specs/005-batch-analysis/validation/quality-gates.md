# Validación: puertas de calidad (005/T052, T044, T045)

**Fecha**: 2026-11-17 · **Node**: v26.5.0 · **PostgreSQL**: 17 (contenedor `postgres:17-alpine`)

| Puerta | Resultado |
| --- | --- |
| `pnpm lint` | ✅ |
| `pnpm typecheck` | ✅ |
| `pnpm boundaries` | ✅ sin violaciones (176 módulos); `packages/core` sin cambios (FR-046) |
| `pnpm test` | ✅ 83 ficheros, 1936 pruebas, ninguna saltada. Con `DATABASE_URL`, `REDIS_URL` y `PG_TOOLS`: corren las pruebas de PostgreSQL, Valkey y copias |
| `pnpm test:e2e` | ✅ 140 pruebas (con `PW_CHANNEL=chrome`), incluida la página de la API a 320 px |
| `pnpm build` | ✅ 27 páginas |
| `pnpm size` | ✅ 144,3 KB (límite 150 KB); la web no gana JavaScript |
| `pnpm lhci` | ✅ 11 URL, sin aserciones fallidas |
| `infrastructure/check-selfhosted.sh` | ✅ con la imagen nueva: seis servicios, `batch-worker` sin puertos publicados, reglas de salida que bloquean desde la API (contador de DROP 15 → 18) y desde `batch-worker` (18 → 21), escenario 6 y logs limpios |

`pnpm test` se repitió entero después de las dos correcciones que encontró el quickstart
(`batch_items.result` como `json` y el orden de bloqueo al borrar, ver
[quickstart.md](./quickstart.md)); lint y tipos también.

`packages/sdk/src/` no gana métodos: solo se regeneraron sus tipos (research R12), y su prueba de
cobertura sigue pidiendo exactamente las diez operaciones `tools`.

## SC-002: un resultado de lote es el de su endpoint

`apps/api/tests/batch-equivalence.test.ts`: las diez herramientas, con adaptadores falsos, opciones
distintas de las de por defecto en `clean`, `diff` y `dns`, y una entrada que falla en `clean`.
Además, contra la pila real (escenario 2 del quickstart), el texto JSON de cada resultado es
idéntico byte a byte al de `POST /v1/clean`.

## SC-004: un proceso que muere a mitad de lote

`apps/api/tests/integration/batch-store.test.ts`, con PostgreSQL: 300 entradas, un proceso que
termina 3 y se queda con los arrendamientos de otras 5, y otro proceso cuando vencen. Las 300
terminan una vez; las escrituras tardías del proceso muerto no cambian nada. Contra la pila real
(escenario 13 del quickstart), `docker compose restart batch-worker` a mitad de un lote de 300:
300 resultados, ninguno repetido.

## SC-001 y SC-003: medición (T045)

`apps/api/scripts/batch-load.ts`, sobre los 50 sitios de la lista de SC-003 de la 002 repetidos,
con `BATCH_CONCURRENCY=8`.

| Fecha | Dónde | Medida | Resultado |
| --- | --- | --- | --- |
| 2026-11-17 | API y proceso de trabajo en el equipo (fuera de Docker), base temporal | Ensayo: lote `security` de 20 | `completed`, 20 con resultado, 0,5 min |
| 2026-11-18 | Ídem | SC-001: lote `security` de 1 000 | ❌ 37,7 min, 995 con resultado y 5 con `internal.error`; 266 avisos `batch.store-unavailable` (ver «Diagnóstico») |
| 2026-11-18 | Ídem | SC-003 | Cortado a la hora: el mismo fallo, y una carga que no representa la de producción |
| 2026-11-19 | Perfil `selfhosted` (`batch-worker` en Docker, como en producción) | SC-001: lote `security` de 1 000 | ✅ **7,4 min**, 1 000 con resultado, ningún aviso |
| 2026-11-19 | Ídem, imagen con el reintento de escritura | SC-003: p95 de 200 peticiones individuales (`headers` y `clean`) sin lotes y con dos lotes `security` de 1 000 | ✅ **4 714 ms → 5 009 ms, +6,3 %** (objetivo ≤ 10 %); los dos lotes, 13,2 min; ningún aviso ni reintento |

El p95 de SC-003 lo dominan las peticiones a `headers`, que esperan a sitios reales: la medida es
ruidosa y una repetición puede salir unos puntos por encima o por debajo.

### Diagnóstico del primer intento

Los avisos eran escrituras de resultados que fallaban; cada una dejaba la entrada «en curso» hasta
que vencía su arrendamiento de 2 minutos y se volvía a analizar (y 5 agotaron sus tres intentos).
PostgreSQL no registró ningún error. Tres reproducciones con el proceso fuera de Docker (200
entradas con herramientas falsas, 200 y 80 con sondas reales) no repitieron los avisos, y una de
ellas terminó con un error no capturado de la conexión de `pg`. Lo común a los fallos: el proceso
corría en el equipo y llegaba a PostgreSQL por el puerto reenviado de Docker Desktop
(`localhost:5433`) mientras abría cientos de conexiones salientes. Con `batch-worker` dentro de
Docker, que llega a PostgreSQL por la red interna como en producción, la misma medición pasó sin un
solo aviso. La hipótesis previa (contención en la fila de recuentos de `batches`) no se confirmó.

Corregido de todos modos lo que el fallo enseñó: un error pasajero al escribir un resultado ya no
pierde el análisis. El proceso reintenta la escritura dos veces con espera creciente (1 s y 2 s)
antes de dejarla al arrendamiento (`apps/api/src/batch/worker.ts`, prueba en
`tests/unit/batch/worker.test.ts`).

La cifra de producción de las dos va con 001/T113, como la de 002/T098a.
