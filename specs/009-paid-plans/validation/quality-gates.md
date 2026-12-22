# Validación: puertas de calidad (009/T044)

**Fecha**: 2026-11-28 · **Node**: v26.5.0 · **PostgreSQL**: 17 · **Valkey** y **Mailpit**: los de la 008 ·
**Stripe**: sin cuenta; el proveedor es `MemoryBillingProvider` o un servidor local que imita a Stripe

| Puerta | Resultado |
| --- | --- |
| `pnpm lint` | ✅ |
| `pnpm typecheck` | ✅ |
| `pnpm boundaries` | ✅ sin violaciones (231 módulos). `packages/core` y las páginas de las herramientas sin cambios (FR-062, FR-071) |
| `pnpm test` | ✅ 118 ficheros, 2 324 pruebas, con `DATABASE_URL`, `REDIS_URL`, `SMTP_URL`, `MAILPIT_URL` y `PG_TOOLS`. **Una saltada a propósito**: `stripe-live.test.ts`, que solo corre con `STRIPE_TEST_SECRET_KEY` (T042) |
| `pnpm test:e2e` | ✅ 250 pruebas (con `PW_CHANNEL=chrome`), a escritorio y 320 px: la sección «Plan» en todos sus estados, la ida a Stripe y la vuelta, el aviso al borrar la cuenta, axe, y ninguna página de herramienta que mencione el plan de pago |
| `pnpm build` | ✅ |
| `pnpm size` | ✅ Smart Cleaner 133,99 KB (antes 132,75: 22 textos del catálogo principal); la cuenta 61,76 KB; el historial 124,94 KB. Límite 150 KB |
| `pnpm lhci` | ✅ 14 ejecuciones sobre 12 URL, sin aserciones fallidas ni avisos |
| `infrastructure/check-selfhosted.sh` | ✅ con la imagen reconstruida con el código de la 009: reglas de salida que bloquean desde la API (DROP 24 → 27) y desde `batch-worker` (27 → 30), registros sin IPs, URLs ni datos |

`packages/sdk/src/` no gana métodos: solo se regeneraron sus tipos (contrato 1.7.0).

## Lo que creció y por qué

- **La API**: el módulo `billing/` (cliente de Stripe sin SDK, firmas, almacén y servicio), la tabla
  `subscriptions` y cinco rutas. Ninguna dependencia nueva.
- **La web**: solo la isla de la cuenta (61,76 KB). Las demás páginas, 1,2 KB, por los textos nuevos del
  catálogo principal, que la web carga entero en cada página.

## Pruebas existentes que cambiaron, y por qué

- `apps/api/tests/unit/plans.test.ts`, `apps/api/tests/integration/quota.test.ts` y
  `apps/web/tests/unit/api-limits.test.ts`: `selfService`, `billing` y `billing-webhook`.
- `apps/api/tests/integration/db.test.ts`: la tabla nueva, sus reglas, su `down`, y una comprobación
  de que ninguna columna de ninguna tabla puede guardar datos de pago (SC-003).
- `apps/api/tests/integration/admin-cli.test.ts`: la columna `pago`, `--force` y las cancelaciones
  (las pruebas de la 003 siguen igual: `billing` es opcional en la CLI).
- `apps/api/tests/integration/privacy.test.ts` y `observability.test.ts`: los pagos no dejan
  identificadores de Stripe, importes, correos ni avisos en los registros ni en el servicio de errores.
- `packages/contracts/tests/divergence.test.ts` y `security.test.ts`: las cinco operaciones; el
  webhook no tiene esquema de seguridad (su credencial es la firma).

## Una inestabilidad que no es de la 009

En la primera ejecución completa, una prueba de la 006 falló una vez
(`apps/api/tests/unit/account/service.test.ts`, «creates a key once…») y pasó sola tres veces y en la
ejecución completa siguiente. La causa está en la propia prueba: comprueba que el secreto no aparece en
la lista con `created.key.key.split('_')[2]`, pero el secreto (base64url) puede contener `_`, y entonces
el trozo comparado es corto y puede coincidir con parte del identificador o la fecha. **No se ha
tocado** (no es de esta parte); el arreglo sería comparar con el secreto completo
(`created.key.key.slice(created.key.key.indexOf('_', 3) + 1)`).

**Al día (2026-12-05)**: ya está arreglada, desde el 2026-11-30. La prueba compara con
`created.key.key.slice(-43)`, que es el secreto completo, y lleva un comentario que dice por qué no se
parte por `_`. Esta no era la única intermitencia de `pnpm test`: había otra, de causa distinta, en los
`beforeAll` de las suites de PostgreSQL, descrita en
[`010-url-reputation/validation/quality-gates.md`](../../010-url-reputation/validation/quality-gates.md).

## Condiciones en vigor (T047g, 2026-12-21)

Con el texto aprobado en `terms.astro` (es, en y de), el nombre y el correo de contacto que puso la
persona en `apps/web/src/lib/terms.ts` y `TERMS_EFFECTIVE = '2026-12-21'`:

| Puerta | Resultado |
|---|---|
| `pnpm lint`, `pnpm typecheck`, `pnpm boundaries` | ✅ |
| `pnpm test` | ✅ 3719 pasan, 102 se saltan |
| `PW_CHANNEL=chrome pnpm test:e2e` | ✅ 498/498 (con las condiciones en vigor: la página en los tres idiomas, el enlace del pie y el de la oferta) |
| `pnpm build` | ✅ `dist/{es,en,de}/terms/index.html` |
| `pnpm size` | ✅ máximo 113,24 kB de 150 |
| `pnpm lhci` | ✅ 14 URLs, 48 pasadas |

`headers.spec.ts` acepta ahora `/es/terms` entre los enlaces válidos cuando las condiciones están en
vigor; con `TERMS_EFFECTIVE = null` sigue sin aceptarlo.

Publicadas el 2026-12-21 (`production` en `3d9bbb1`, que añade un guion opcional al título alemán para
320 px). La comprobación en producción y el correo que ocultaba Cloudflare están en 001
`validation/deployment-run.md`, «Las condiciones del servicio».

