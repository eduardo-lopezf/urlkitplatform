# Validación: escenarios del quickstart (005/T053)

**Fecha**: 2026-11-17 · **Contra**: el perfil `selfhosted` local (API en el 8787 detrás de
`egress-guard`, `batch-worker` y PostgreSQL 17), con tres organizaciones de prueba (`QS005A`,
`QS005B` y `QS005C`) del plan `organization`. Al terminar se borraron sus lotes, se revocaron sus
claves y se desactivaron.

| # | Resultado |
| --- | --- |
| 1 | ✅ 202, `queued`, `Location`, `RateLimit-*` de la cuota diaria, `expiresAt` 48 h después |
| 2 | ✅ 20 resultados en orden, cada uno **idéntico byte a byte** al de `POST /v1/clean`; `expiresAt` pasa a 24 h después de `finishedAt` |
| 3 | ✅ `security`, con el mismo primer hallazgo que su endpoint en cada entrada: `tls.expired` para `expired.badssl.com`, `explain.signal.ip-host` para `http://127.0.0.1/` y `inspect.blocked.unresolvable` para la URL mal formada `ht!tp://x` (el endpoint también la revisa, no la rechaza); `request.invalid` para el elemento sin `url`. Ninguna hace fallar el lote |
| 4 | ✅ 401 `auth.missing` y 401 `auth.invalid`, con `WWW-Authenticate: Bearer` |
| 5 | ✅ 400 `request.invalid` (lista vacía, 1 001 elementos, herramienta desconocida) y 400 `request.too-large` (3 MiB); ningún lote creado |
| 6 | ✅ Lote `dns` de 200 nombres: recuentos crecientes y resultados parciales (`done` y `pending`) |
| 7 | ✅ Cancelado a mitad: 31 con resultado, 163 `skipped` y el resto terminando; la segunda vez, 409 `batch.finished` |
| 8 | ✅ 204 y después 404 `batch.not-found`; 0 filas en `batch_items` |
| 9 | ✅ Con la clave de otra organización, 404 `batch.not-found` en las cuatro operaciones, igual que un `id` inventado |
| 10 | ✅ Por pruebas automáticas con reloj inyectado (`tests/unit/batch/retention.test.ts` y la integración con PostgreSQL) |
| 11 | ✅ El cuarto lote simultáneo, 429 con `Retry-After: 60`. El exceso de la cuota diaria, por la prueba de contrato (diez lotes de 1 000 y uno más) |
| 12 | ✅ Con lotes en curso, `POST /v1/headers` muestra los límites del grupo `headers` sin bajar por los lotes |
| 13 | ✅ Lote `dns` de 300, `docker compose restart batch-worker` con 40 terminadas: 300 resultados, ninguno repetido |
| 14 | ✅ Organización desactivada durante un lote: `cancelled` a los 23 s (barrido cada 30 s); su clave, 401 `auth.invalid` a los 31 s (caché de 003, research R3) |
| 15 | ✅ `batch list` sin URLs; `usage show` suma las entradas por herramienta (`dns`, `headers`, `local`, `security`), un uso `batch` por lote y las consultas en `batches` |

En los escenarios 6, 7, 13 y 14 se usó `dns` en lugar de URLs de sitios: solo consulta a los
resolutores DoH fijos, así que los lotes de cientos de entradas no mandan tráfico a sitios de
terceros.

## Lo que encontró

- **Orden de las claves (escenario 2).** El primer intento dio resultados con el mismo contenido que
  el endpoint pero con las claves en otro orden: `jsonb` las reordena al guardar. Se cambió
  `batch_items.result` a `json`, que guarda el texto tal cual, en `0002-batches` (aún sin
  desplegar), y se volvió a aplicar en la base de desarrollo. Repetido: idéntico.
- **Interbloqueo al borrar (escenario 8).** Borrar un lote cancelado mientras el proceso de trabajo
  escribía el resultado de una entrada dio 503 `batch.unavailable`; PostgreSQL registró
  `deadlock detected`. `complete()` bloquea la entrada y luego el lote, y el borrado en cascada lo
  hacía al revés. `delete()` y `deleteExpired()` borran ahora primero las entradas y después el
  lote, en una transacción. Una prueba de integración lo reproducía siempre antes de corregirlo
  (`batch-store.test.ts`, «deleting while the worker writes»). Repetido: 204.
- **Escenario 14.** La primera vez la clave se comprobó a los 3 s y aún valía: es la caché de 30 s
  de la 003, que promete el cambio en menos de un minuto. El escenario se corrigió para comprobarla
  a los 31 s.

## Privacidad

- `docker compose logs api batch-worker` desde el inicio de la ejecución: ninguna URL, host de
  prueba ni consulta (0 coincidencias).
- Registro de PostgreSQL de la última ejecución: ningún `deadlock detected`.
- Al terminar: `SELECT count(*) FROM batch_items` y `FROM batches` dan 0.
- `docs/privacidad.md` describe qué se guarda de un lote, durante cuánto tiempo, quién lo ve y cómo
  borrarlo (T046).
