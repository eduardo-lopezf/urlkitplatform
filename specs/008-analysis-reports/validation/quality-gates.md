# Validación: puertas de calidad (008/T036)

**Fecha**: 2026-11-27 · **Node**: v26.5.0 · **PostgreSQL**: 17 · **Valkey** y **Mailpit**: los de la 007

| Puerta | Resultado |
| --- | --- |
| `pnpm lint` | ✅ |
| `pnpm typecheck` | ✅ |
| `pnpm boundaries` | ✅ sin violaciones (222 módulos). `apps/api/src/routes/v1/reports.ts` no importa `packages/i18n`, ni siquiera sus tipos; los textos los pone `presentation/`. `packages/core` sin cambios (FR-035) |
| `pnpm test` | ✅ 110 ficheros, 2242 pruebas, ninguna saltada, con `DATABASE_URL`, `REDIS_URL`, `SMTP_URL`, `MAILPIT_URL` y `PG_TOOLS`. Incluye la prueba de «ninguna copia» contra PostgreSQL y Valkey reales |
| `pnpm test:e2e` | ✅ 232 pruebas (con `PW_CHANNEL=chrome`), a escritorio y 320 px: el panel del informe, la descarga en los dos idiomas y formatos, el informe vacío, y el documento abierto en el navegador, sin peticiones y con axe en verde |
| `pnpm build` | ✅ |
| `pnpm size` | ✅ la página del historial, 123,69 KB (antes 122,3); Smart Cleaner, 132,75 KB (antes 132,1). Límite 150 KB |
| `pnpm lhci` | ✅ 14 ejecuciones sobre 12 URL, sin aserciones fallidas y, esta vez, sin avisos de LCP |
| `infrastructure/check-selfhosted.sh` | ✅ con la imagen reconstruida con el código de la 008: reglas de salida que bloquean desde la API (DROP 12 → 15) y desde `batch-worker` (15 → 18), registros sin IPs, URLs ni datos |

`packages/sdk/src/` no gana métodos: solo se regeneraron sus tipos (contrato 1.6.0).

## Lo que creció y por qué

- **Casi nada en la web.** Los ~100 textos del documento van en un catálogo propio,
  `@urlkit/i18n/report`, que solo usa la API (research R4). La página del historial suma el panel del
  informe (+1,4 KB) y las demás, los 13 textos nuevos del catálogo principal (+0,65 KB).
- **La API** gana tres módulos en `reports/` y dos escritores en `presentation/`, sin dependencias.

## Pruebas existentes que cambiaron, y por qué

- `apps/api/tests/unit/plans.test.ts`, `apps/api/tests/integration/quota.test.ts` y
  `apps/web/tests/unit/api-limits.test.ts`: la sección `report` y el grupo `reports`, como el
  historial en la 007.
- `apps/api/tests/history-store-behaviour.ts` y `apps/api/tests/batch-store-behaviour.ts`: las dos
  lecturas nuevas (`select`, `reportItems`), en memoria y en PostgreSQL.
- `apps/api/tests/integration/privacy.test.ts` y `observability.test.ts`: los informes no dejan URLs
  en los registros ni en el servicio de errores.
- `packages/contracts/tests/divergence.test.ts` y `packages/i18n/tests/parity.test.ts`: las dos
  operaciones nuevas y el catálogo de informes.

## Una inestabilidad que no es de la 008

En la primera ejecución completa de `pnpm test` del 2026-11-27, `admin-cli` y `backup` fallaron en su
preparación con PostgreSQL bajo la carga de las dos suites a la vez (13 pruebas saltadas por ello);
pasaron solas y en la ejecución completa siguiente. Es la misma que registró la 007.
