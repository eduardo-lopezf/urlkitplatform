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
