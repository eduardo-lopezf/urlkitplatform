# Quickstart (010/T055)

**Fecha**: 2026-11-27 | **Contra**: el perfil `selfhosted` reconstruido con este código
(`POSTGRES_PORT=5433 SMTP_URL=smtp://mailpit:1025 REPUTATION_SOURCES=tweetfeed docker compose
--profile selfhosted up -d --build`), en `http://127.0.0.1:8787/v1`, con **TweetFeed real**.

En producción `REPUTATION_SNAPSHOT_DIR` impide arrancar (escenario 14), así que contra este perfil no
hay listas de prueba. Los escenarios que necesitan una URL listada se cubren con las pruebas
automáticas sobre las listas de prueba, que se indican. **No se ha comprobado ninguna URL real de
TweetFeed contra la API**: la API habría seguido un enlace de phishing de verdad.

| # | Escenario | Resultado | Dónde |
|---|---|---|---|
| 1 | URL listada por URL | ✅ por las pruebas: `listed`, `match: url`, categoría, fecha, hallazgo alto | `tests/contract/reputation.test.ts`; e2e `reputation.spec.ts`; vista previa (`validation/usability.md`, «Ensayo») |
| 2 | Coincidencia por dominio | ✅ por las pruebas | `tests/contract/reputation.test.ts` |
| 3 | URL no listada | ✅ en el perfil: `https://www.example.com/` sale `not-listed` en `tweetfeed`, `scope.consulted: ["tweetfeed"]`, `catalogVersion` 1.4.0, datos de las 02:15 UTC del 28 nov (`stale: false`); con `?lang=es`, el texto dice que no garantiza que sea seguro | perfil `selfhosted` |
| 4 | Variantes equivalentes | ✅ por las pruebas | `packages/core/tests/unit/reputation/keys.test.ts`, `apps/api/tests/unit/reputation/snapshot.test.ts` |
| 5 | Lista rota | ✅ por las pruebas: se rechaza y se conserva la anterior; sin anterior, `not-consulted` | `tests/integration/reputation-refresh.test.ts` |
| 6 | Sin `REPUTATION_SOURCES` | ✅ por las pruebas: `503 reputation.disabled`, Security Analysis `skipped` | `tests/contract/reputation.test.ts`, `tests/contract/security.test.ts` |
| 7 | `http://127.0.0.1/` | ✅ en el perfil: `200`, `chain` `incomplete`/`blocked` con `inspect.blocked.private-address`, sin saltos | perfil `selfhosted` |
| 8 | Redirección a una URL listada | ✅ por las pruebas, con un servidor local | `tests/integration/reputation-chain.test.ts` |
| 9 | Límite anónimo | ✅ en el perfil: 10 comprobaciones en la hora y luego `429`; URL Parser sigue respondiendo `200` | perfil `selfhosted` |
| 10 | Security Analysis | ✅ en el perfil: `parts.reputation` `complete`, `scope.checked` con `reputation`, `notChecked: ["content"]` | perfil `selfhosted`; el hallazgo, en `tests/contract/security.test.ts` |
| 11 | Lote con entradas `reputation` | ✅ por las pruebas | `tests/contract/batches.test.ts`, `tests/batch-equivalence.test.ts` |
| 12 | Historial e informe CSV | ✅ por las pruebas | `tests/contract/history-save.test.ts`, `tests/unit/reports/rows.test.ts`, e2e `history-save.spec.ts` |
| 13 | Páginas con teclado, 320 px y modo oscuro | ✅ por la e2e con axe | e2e `reputation.spec.ts` |
| 14 | Producción con `REPUTATION_SNAPSHOT_DIR`, o con un `id` desconocido | ✅ en el contenedor de la API: `config.invalid` con «REPUTATION_SNAPSHOT_DIR is not allowed in production» y con «REPUTATION_SOURCES names an unknown source: nope» | perfil `selfhosted` |

Además, `infrastructure/check-selfhosted.sh` dio «Todo correcto»: reglas de salida, Caddy y registros
sin IPs ni URLs. Ver `quality-gates.md`.
