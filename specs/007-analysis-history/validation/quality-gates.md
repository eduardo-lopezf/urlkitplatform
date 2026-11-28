# Validación: puertas de calidad (007/T044)

**Fecha**: 2026-11-26 · **Node**: v26.5.0 · **PostgreSQL**: 17 · **Mailpit**: el de la 006

| Puerta | Resultado |
| --- | --- |
| `pnpm lint` | ✅ |
| `pnpm typecheck` | ✅ |
| `pnpm boundaries` | ✅ sin violaciones (211 módulos), con la regla nueva `history-save-only-in-save-button` y `HistoryIsland.vue` entre las islas de la cuenta; `packages/core` sin cambios (FR-032) |
| `pnpm test` | ✅ 102 ficheros, 2132 pruebas, ninguna saltada. Con `DATABASE_URL`, `REDIS_URL`, `SMTP_URL`, `MAILPIT_URL` y `PG_TOOLS`: corren las de PostgreSQL (historial, borrado, concurrencia), Valkey, Mailpit y copias |
| `pnpm test:e2e` | ✅ 222 pruebas (con `PW_CHANNEL=chrome`), a escritorio y 320 px: guardar en las diez herramientas, privacidad del guardado, la lista, la entrada, filtros, descarga y borrado |
| `pnpm build` | ✅ |
| `pnpm size` | ✅ por página: la más pesada, Smart Cleaner, 132,1 KB (antes 123,55); la del historial, 122,3 KB, que incluye los diez componentes de resultado que carga bajo demanda (límite 150 KB) |
| `pnpm lhci` | ✅ 14 ejecuciones sobre 12 URL, sin aserciones fallidas. Avisos de LCP (nivel `warn`) en páginas de herramientas, distintas en cada ejecución (ver abajo); ninguno en `/es/account/history/` |
| `infrastructure/check-selfhosted.sh` | ✅ con la imagen reconstruida con el código de la 007: reglas de salida que bloquean desde la API (DROP 6 → 9) y desde `batch-worker` (9 → 12), registros sin IPs, URLs ni datos |

`packages/sdk/src/` no gana métodos: solo se regeneraron sus tipos (contrato 1.5.0).

## Lo que creció y por qué

- **El JS de las páginas de herramientas, unos 8,5 KB** (Smart Cleaner, de 123,55 a 132,1 KB): el
  componente de resultado aparte (+0,3 KB), el botón de guardar y, sobre todo, los 54 textos nuevos
  del catálogo en cada idioma, que la web carga entero en cada página. Sigue por debajo de 150 KB. Si
  el catálogo siguiera creciendo, el remedio sería cargar en cada página solo sus textos, no subir el
  límite.
- **La página del historial**: `pnpm size` sigue también las importaciones dinámicas, así que suma
  los diez componentes de resultado aunque la página cargue uno cada vez, y el registro del núcleo
  que usa «Volver a analizar».

## Los avisos de LCP de `pnpm lhci`

La aserción de LCP (≤ 1 000 ms) es de nivel `warn` en `apps/web/lighthouserc.json`. En tres
ejecuciones de este día dio avisos en páginas distintas cada vez (`/es/inspect/` y `/es/explain/`;
luego `/es/inspect/`, `/es/diff/`, `/es/headers/`, `/es/tls/` y `/es/security/`), con valores en
torno a 2 s, y ninguno en la página del historial. Con una sola ejecución por URL y la red simulada,
es ruido de la medición en esta máquina más que un cambio de la 007; **no se comparó con `main`**,
así que no puede descartarse que los ~8 KB de más pesen algo. La medición que cuenta es la de
producción (001/T113).

## Pruebas existentes que cambiaron, y por qué

- `apps/api/tests/integration/quota.test.ts` y `apps/api/tests/unit/plans.test.ts`: el plan anónimo
  gana el grupo `history-save` (solo como valor por defecto: sin cuenta no hay historial).
- `apps/web/tests/unit/api-limits.test.ts`: los grupos del historial son de la cuenta, como los
  `account-*`, y no entran en los límites públicos de las herramientas; una prueba nueva comprueba
  `HISTORY_LIMITS`.
- `apps/api/tests/integration/db.test.ts`: la tabla nueva, sus reglas y su `down`; la prueba de
  «ninguna columna con URLs» admite las de `history_entries`, como ya admitía las de `batch_items`.
- `apps/web/tests/e2e/privacy.spec.ts`: la prueba de la 006 sigue igual; se añade la del guardado
  confirmado (FR-052 y SC-003 de la 006, precisados).

## Una inestabilidad que no es de la 007

En la primera ejecución completa de `pnpm test` del 2026-11-26, `admin-cli`, `db` y `usage` fallaron
con PostgreSQL bajo la carga de las dos suites a la vez; pasaron solas y en las cuatro ejecuciones
completas siguientes.
