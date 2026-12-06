# Puertas de calidad (010/T054)

**Fecha**: 2026-11-27 | **Máquina**: macOS, Docker Desktop, Node 26 | **Navegador e2e**: Chrome
instalado (`PW_CHANNEL=chrome`)

| Puerta | Resultado |
|---|---|
| `pnpm lint` | ✅ ESLint y Prettier sin avisos. Un primer intento falló por `console.log` en `scripts/reputation-reference.ts`; ahora usa `console.warn`, como el resto de los scripts |
| `pnpm typecheck` | ✅ sin errores (`vue-tsc` en la web) |
| `pnpm boundaries` | ✅ sin infracciones (244 módulos, 907 dependencias) |
| `pnpm test` con `DATABASE_URL` (5433), `REDIS_URL`, `SMTP_URL`, `MAILPIT_URL`, `PG_TOOLS` y `PG_TOOLS_HOST=localhost:5432` | ✅ 127 ficheros, 2 421 pruebas. **Una saltada a propósito**: `stripe-live.test.ts` (009/T042) |
| `PW_CHANNEL=chrome pnpm test:e2e` | ✅ 266 pruebas, escritorio y 320 px, con axe |
| `pnpm build` y `pnpm size` | ✅ las 30 páginas por debajo de 150 KB; `/es/reputation/` 130,35 KB y `/es/security/` 130,91 KB comprimidos |
| `pnpm lhci` | ✅ las 15 URLs, con `/es/reputation/` |
| `infrastructure/check-selfhosted.sh` | ✅ «Todo correcto», tras reconstruir el perfil `selfhosted` con este código y `REPUTATION_SOURCES=tweetfeed` |

## Notas

- **SC-008**: con la reputación desactivada, las pruebas existentes pasan sin cambios en lo que ya
  devolvían. Solo cambian lo que la 010 amplía a propósito:
  - el número de herramientas (de diez a once);
  - `parts.reputation` en Security Analysis;
  - la versión de `URLkit-Report-Format` (1.1.0) y la del catálogo (1.4.0).
- **Una prueba falló una vez** al primer intento con base de datos: «creates a key once, stores only
  its hash…» (CLI de administración, 003). Pasó al repetir. Encaja con la intermitencia conocida que
  ya anotó la 009 (separa el secreto por `_`), ajena a la 010. No se ha tocado.
- **`PG_TOOLS_HOST`** es el puerto visto desde dentro del contenedor (5432), no el del anfitrión
  (5433). Con 5433, la prueba de copias falla.
- **Reconstruir el perfil `selfhosted`**: la primera vez se hizo sin `POSTGRES_PORT=5433` ni
  `SMTP_URL=smtp://mailpit:1025`, que en esta máquina se pasan al arrancar y no están en `.env`:
  - PostgreSQL no pudo publicar el 5432, que está ocupado;
  - la API se reiniciaba en bucle por `SMTP_URL is required in production`.

  Se rehízo con las dos variables, como dicen los registros de validación de la 006 y la 009, y quedó
  igual que antes, más `REPUTATION_SOURCES=tweetfeed`. Tras arrancar, la API y `batch-worker`
  registran `reputation.refresh` con `outcome: loaded` y 2 757 entradas cada uno.
- **Arreglos que salieron de estas puertas**: el texto de `reputation.not-listed` decía «de las 1
  listas consultadas» con una sola lista. Ahora dice «No aparece en las listas consultadas (1)».

## Las dos intermitencias de `pnpm test`, resueltas (2026-12-05)

Las notas de la 009 y de esta parte daban por conocida «una» intermitencia. Eran **dos**, de causas
distintas, y ninguna sigue abierta.

### 1. El secreto partido por `_` (la que anotó la 009)

Es la que falló aquí el 2026-11-27. La nota de arriba la sitúa en la CLI de administración (003),
pero el nombre que cita —«creates a key once, stores only its hash…»— es de
`apps/api/tests/unit/account/service.test.ts` (006/T035), y la causa es la que describió la 009: el
secreto es base64url y puede contener `_`. **Está arreglada** desde el 2026-11-30: la prueba compara
ahora con `created.key.key.slice(-43)`, con un comentario que dice por qué no se parte por `_`. La
prueba equivalente de la CLI (`apps/api/tests/integration/admin-cli.test.ts`) nunca la tuvo: vuelve a
unir los trozos con `_`.

### 2. El gancho que se agota (nueva, y la que quedaba)

Se reprodujo 1 vez cada 7 ejecuciones completas. No era una prueba: era un `beforeAll`, y por eso el
resumen decía «1 failed» sin ninguna prueba fallida y el marco de código se cortaba dentro del
gancho. Cambiaba de fichero en cada aparición, siempre entre las suites que tocan PostgreSQL:

```text
❯ tests/integration/db.test.ts        (14 tests | 14 skipped) 10050ms
❯ tests/integration/admin-cli.test.ts (16 tests | 16 skipped) 10417ms

Error: Hook timed out in 10000ms.
```

**Causa.** El `beforeAll` de cada suite de PostgreSQL llama a `freshDatabase()`, que ejecuta `CREATE
DATABASE`, y después aplica todas las migraciones. PostgreSQL **serializa** esas creaciones, porque
todas copian `template1`, y hay 17 llamadas repartidas en 13 ficheros que Vitest arranca casi a la
vez, con las 129 suites en paralelo. Medido contra el PostgreSQL de desarrollo con la máquina en
reposo: las 17 creaciones concurrentes tardan **2 926 ms** en total y entre 2 570 y 2 762 ms cada una
(terminan juntas, como corresponde a una cola). Eso ya es el 28 % del plazo sin carga; con los 129
trabajadores arrancando y compilando, la cola pasa de los 10 s de vez en cuando y le toca a la suite
que queda última.

Lo que lo dejaba al descubierto: `apps/api/vitest.config.ts` subía `testTimeout` a 30 s y dejaba
`hookTimeout` en los 10 s que Vitest da por defecto. Las pruebas tenían plazo de sobra; su
preparación, que es la parte lenta, no.

**Arreglo**: `hookTimeout: 30_000` junto a `testTimeout`, con el comentario que lo explica.
Comprobado con **diez ejecuciones completas seguidas en verde** (2 439 pruebas, 3 omitidas), sin
ningún fichero marcado como lento, más `pnpm lint` y `pnpm typecheck`.

Si algún día 30 s se queda corto, el arreglo estructural sería un esquema por suite dentro de una
sola base en lugar de una base por suite: `CREATE SCHEMA` no copia ficheros ni se serializa. Toca al
migrador y a `backup.test.ts`, que usa `pg_dump` sobre una base entera, así que no se ha hecho.
