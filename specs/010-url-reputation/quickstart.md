# Quickstart: validar la reputación de enlaces (010)

**Feature**: [spec.md](./spec.md) | **Contrato**: [api-reputation.md](./contracts/api-reputation.md)

Escenarios que demuestran que la funcionalidad funciona de extremo a extremo. Los resultados se
registran en `validation/quickstart.md`.

## Requisitos

- `pnpm install`, `docker compose up -d` (Valkey) y Node ≥ 24.
- Listas de prueba en `apps/api/tests/fixtures/reputation/`: una de URLs, una de dominios, una rota y
  una vacía.

```bash
REPUTATION_SOURCES=fixture-urls,fixture-domains,fixture-tweetfeed REPUTATION_SNAPSHOT_DIR=apps/api/tests/fixtures/reputation pnpm dev
```

## Escenarios

| # | Paso | Resultado esperado | Cubre |
|---|---|---|---|
| 1 | `POST /v1/reputation` con una URL de la lista de prueba de URLs | `200`; el salto 0 está `listed` con `match: "url"`, su categoría y su `dataAsOf`; hallazgo `reputation.listed.url` de gravedad alta | US1-1, FR-001, FR-002 |
| 2 | Una URL de un subdominio de un dominio de la lista de dominios | `listed`, `match: "domain"`, `matchedDomain`; gravedad media | US1-3 |
| 3 | Una URL que no está en ninguna lista | Ningún salto `listed`; `scope.consulted` con las tres fuentes de prueba; con `?lang=es`, el texto dice que no garantiza que sea seguro | US1-2, FR-004 |
| 4 | La URL del escenario 1 en mayúsculas en el host, con fragmento, en IDN Unicode y con `http` en lugar de `https` | El mismo resultado que el escenario 1 | FR-005, SC-004 |
| 5 | Arrancar con una fuente cuyo fichero es la lista rota | Esa fuente sale `not-consulted` por `reputation.source.not-loaded` y nunca `not-listed`; las otras dos responden | US1-4, FR-003 |
| 6 | Arrancar sin `REPUTATION_SOURCES` | `503` `reputation.disabled`; Security Analysis da `parts.reputation` `skipped` y `notChecked` con `reputation` | FR-032, US3-3 |
| 7 | Un enlace a `http://127.0.0.1/` | `200` con `chain.reason` `inspect.blocked.*` y sin saltos consultados | US1-5, US2-3 |
| 8 | Un enlace de un servidor local que redirige a una URL listada | El salto final está `listed` y el primero `not-listed` | US2-1, SC-003 |
| 9 | Superar 10 comprobaciones en una hora sin clave | `429` en reputación; las demás herramientas siguen funcionando | US1-6 |
| 10 | `POST /v1/security` con la URL del escenario 1 | Hallazgo `reputation.listed.url` con `tool: "reputation"`; `scope.checked` incluye `reputation`; un solo uso de su cuota | US3, FR-035–FR-037, SC-009 |
| 11 | Un lote con tres entradas `reputation` | Los mismos resultados que por la API | US4-2 |
| 12 | Guardar en el historial el resultado del escenario 1 y generar su informe CSV | Se guarda sin otra consulta; el CSV tiene las columnas `reputation_*` | US4-3 |
| 13 | Página `/es/reputation` y `/en/reputation` con teclado, a 320 px y en modo oscuro | Sin errores de axe; el alcance se ve junto al resultado; las URLs listadas no son enlaces activos | FR-050, FR-051 |
| 14 | Arrancar con `REPUTATION_SNAPSHOT_DIR` definido y `NODE_ENV=production`, o con un `id` desconocido en `REPUTATION_SOURCES` | La API no arranca | R8 |

## Pruebas automáticas

```bash
pnpm vitest run packages/core/tests/unit/reputation
```

```bash
pnpm --filter @urlkit/api exec vitest run tests/integration/reputation
```

```bash
PW_CHANNEL=chrome pnpm test:e2e -- reputation security
```

La prueba de salida de SC-005 está en `tests/integration/reputation-egress.test.ts`. Registra cada
conexión saliente durante 200 comprobaciones y falla si alguna va a un host de las fuentes, o si el
número de descargas cambia con el de comprobaciones.

## Contra las fuentes reales (fuera de CI)

Tras la tarea de licencias, sin `REPUTATION_SNAPSHOT_DIR`:

```bash
node apps/api/scripts/reputation-reference.ts --sample 50
```

Sale el porcentaje de coincidencias sobre 50 entradas de cada instantánea y 50 URLs no listadas
(SC-002), la memoria de las instantáneas (presupuesto de 64 MiB) y los tiempos (SC-001). Se registra en
`validation/reference-sets.md`.
