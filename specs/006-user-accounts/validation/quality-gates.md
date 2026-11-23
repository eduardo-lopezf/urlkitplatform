# Validación: puertas de calidad (006/T059)

**Fecha**: 2026-11-19 · **Node**: v26.5.0 · **PostgreSQL**: 17 · **Mailpit**: v1.29.7

| Puerta | Resultado |
| --- | --- |
| `pnpm lint` | ✅ |
| `pnpm typecheck` | ✅ |
| `pnpm boundaries` | ✅ sin violaciones (191 módulos), con la regla nueva `account-session-only-in-account-islands`; `packages/core` sin cambios (FR-056) |
| `pnpm test` | ✅ 94 ficheros, 2036 pruebas, ninguna saltada. Con `DATABASE_URL`, `REDIS_URL`, `SMTP_URL`, `MAILPIT_URL` y `PG_TOOLS`: corren las pruebas de PostgreSQL, Valkey, Mailpit y copias |
| `pnpm test:e2e` | ✅ 160 pruebas (con `PW_CHANNEL=chrome`), incluidas las de la cuenta a 320 px y las de privacidad |
| `pnpm build` | ✅ |
| `pnpm size` | ✅ por página: la más pesada, Smart Cleaner, 123,55 KB; las de la cuenta, 53,46 KB y 50,81 KB (límite 150 KB) |
| `pnpm lhci` | ✅ 13 ejecuciones, sin aserciones fallidas (`/es/account/` sin sesión acaba en la página de entrada, así que cuenta como 12 URL) |
| `infrastructure/check-selfhosted.sh` | ✅ con la imagen nueva y `SMTP_URL=smtp://mailpit:1025` pasado en la línea de órdenes; reglas de salida que bloquean desde la API (DROP 0 → 3) y desde `batch-worker` (3 → 6) |

`packages/sdk/src/` no gana métodos: solo se regeneraron sus tipos.

## El presupuesto de JS, por página (T056)

Hasta ahora `pnpm size` sumaba el JS de **todas** las páginas como cota superior de lo que carga
cada una. Con las páginas de la cuenta esa suma pasó a 154,35 KB, sin que ninguna página pasara de
150. La constitución fija el presupuesto por página («JavaScript inicial < 150 KB comprimido»), y
001/T014 lo pedía así, de modo que `apps/web/.size-limit.mjs` sustituye a `.size-limit.json`: una
entrada por página construida, con los scripts e islas que referencia su HTML y todos los módulos
que importan. El límite no sube. La medición de tiempos en Chrome headless se desactiva
(`running: false`), porque no forma parte del presupuesto y repetida 26 veces solo alarga la puerta.

## Pruebas existentes que cambiaron, y por qué

- `apps/web/tests/e2e/privacy.spec.ts`: «the web never sends an Authorization header» (003) pasa a
  ser dos pruebas: las páginas de herramientas, con una sesión guardada, no envían `Authorization`,
  no leen la sesión y no ponen cookies; las de la cuenta la envían solo a `/v1/account`.
- `apps/web/tests/e2e/headers.spec.ts`: la lista de páginas a las que puede enlazar la web incluye
  `account`.
- `apps/api/tests/integration/admin-cli.test.ts`: `plans list` incluye `trial`.
- `apps/api/tests/unit/plans.test.ts` y `integration/quota.test.ts`: el plan anónimo gana los tres
  grupos de acceso a las cuentas.
