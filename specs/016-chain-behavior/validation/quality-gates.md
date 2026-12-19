# Puertas de calidad de la 016

## Antes de empezar (T002, 2026-12-17)

`pnpm lint && pnpm typecheck && pnpm boundaries && pnpm test`, en local con Node v26.5.0: todo en
verde. 149 ficheros de prueba y 3144 pruebas pasan (15 ficheros y 102 pruebas saltadas, las que
necesitan `DATABASE_URL`, `REDIS_URL`, Mailpit o Stripe). Catálogo 1.12.0, contrato `/v1` 1.19.0.

## Etapa A (T022, 2026-12-17)

En local con Node v26.5.0, todo en verde:

| Puerta | Resultado |
|---|---|
| `pnpm lint` | Sin avisos |
| `pnpm typecheck` | Sin errores |
| `pnpm boundaries` | Sin infracciones (268 módulos) |
| `pnpm test` | 3177 pruebas pasan, 102 saltadas (antes, 3144): las 6 de `domains` en `inspect.test.ts`, las 23 del corpus de SC-001 y las nuevas de Smart Check y del contrato |
| `PW_CHANNEL=chrome pnpm test:e2e` | 470/470, las dos nuevas en escritorio y a 320 px, con axe |
| `pnpm build && pnpm size` | Bien; `/es/check/` 122,03 kB y `/es/inspect/` 114,03 kB comprimidos, por debajo de 150 |

Las pruebas nuevas del núcleo fallaron antes de implementar: 6 en `inspect.test.ts`, 22 en el corpus y
1 en `check/full.test.ts`, todas porque faltaba `domains`.

Lo que cambió fuera de lo previsto en las tareas:

- `specs/001-mvp-url-toolkit/contracts/openapi.yaml`: `RedirectChain` exige `domains`, porque el arnés
  de contrato de la API valida contra ese documento, como en la 013.
- La instantánea de `apps/api/tests/contract/anonymous-unchanged.test.ts` gana la clave `domains`; el
  resto de la forma de las respuestas anónimas no cambia.
- Las cadenas escritas a mano en las pruebas del núcleo y de la API ganan `domains`, que su tipo exige.
- Dos pruebas de Smart Check que comparan el destino entero lo esperan con `domains`.

`pnpm lhci` no se ejecutó en esta etapa; el quickstart lo deja para el cierre (T060). La comprobación
con un enlace real del quickstart (§ etapa A, pasos 2 y 3) no se hizo: la cubren las pruebas de
integración del adaptador, que ya corren en `pnpm test`, y las e2e con resultados simulados.

## Etapa B (T040, 2026-12-17)

En local con Node v26.5.0, todo en verde. Catálogo 1.13.0, contrato `/v1` 1.21.0.

| Puerta | Resultado |
|---|---|
| `pnpm lint` | Sin avisos |
| `pnpm typecheck` | Sin errores |
| `pnpm boundaries` | Sin infracciones (268 módulos) |
| `pnpm test` | 3193 pruebas pasan, 102 saltadas (tras la etapa A, 3177) |
| `PW_CHANNEL=chrome pnpm test:e2e` | 474/474, las dos nuevas en escritorio y a 320 px, con axe |
| `pnpm build && pnpm size` | Bien; `/es/check/` 122,14 kB y `/es/inspect/` 114,11 kB comprimidos |

Antes de implementar fallaron 8 pruebas del núcleo, Smart Check y Security Analysis, y las 2 de
integración, todas porque no existía `cookie-loop`. Los escenarios 3 y 4, el corte por el máximo de
saltos y la de privacidad del núcleo ya pasaban: protegen lo que no debía cambiar.

Lo que cambió fuera de lo previsto en las tareas:

- Los contratos diseñados de la 001 y la 002 (`openapi.yaml`) añaden `cookie-loop` a `StopReason`,
  porque el arnés de contrato valida contra ellos.
- La fila `chain-cookie-loop` también va en el catálogo sintético de las pruebas del núcleo
  (`packages/core/tests/fixtures/catalog.ts`).
- La prueba de privacidad (T027) no exige el nivel `incomplete` en `/v1/check`: su servidor es una IP
  local por `http`, que ya da amarillo por sí sola. Exige el motivo `chain-cookie-loop`, que es lo que
  añade la cadena.
- La prueba de integración (T026) llama a `inspect()` con el cliente HTTP real y el catálogo real,
  como el resto de `apps/api/tests/integration/inspect.test.ts`; la ruta `/v1/inspect` completa la
  recorre la de privacidad (T027).

`pnpm lhci` queda para el cierre (T060). La comprobación con sitios reales (T039) no se hizo.

### Precisión de FR-010 (2026-12-17, tras T039)

Solo cuentan como `cookie-loop` los bucles de saltos HTTP (`3xx` y `Refresh`). Tres pruebas nuevas en
`inspect.test.ts`; dos fallaron antes del cambio y la del `Refresh` ya pasaba. Después: `lint`,
`typecheck` y `boundaries` en verde y `pnpm test` con 3196 pruebas. No se repitieron `test:e2e`,
`build` ni `size`: el cambio solo toca la lógica del núcleo, y las e2e usan resultados simulados.


## Etapa C (T055, 2026-12-17)

En local con Node v26.5.0, todo en verde. Catálogo 1.14.0, contrato `/v1` 1.22.0.

| Puerta | Resultado |
|---|---|
| `pnpm lint` | Sin avisos |
| `pnpm typecheck` | Sin errores |
| `pnpm boundaries` | Sin infracciones (269 módulos) |
| `pnpm test` | 3237 pruebas pasan, 102 saltadas |
| `PW_CHANNEL=chrome pnpm test:e2e` | 478/478, las dos nuevas en escritorio y a 320 px, con axe |
| `pnpm build && pnpm size` | Bien; `/es/check/` 122,36 kB y `/es/inspect/` 114,3 kB comprimidos |

Antes de implementar fallaron la prueba de la ruta corta (el módulo no existía), 7 del núcleo y la de
Smart Check. Al implementar, la regla de idioma rechazaba `/r/abc`, un caso que la tarea da por bueno:
ahora solo mira el primer segmento (research R6, precisado).

Lo que cambió fuera de lo previsto: `shortener-like` en el `enum` de `flags` del `openapi.yaml`
diseñado de la 001, y la fila en el catálogo sintético de las pruebas del núcleo.

**SC-004 no se cumple** (`validation/shortener-like.md`): la etapa C no debe publicarse sin volver
antes a la spec. `pnpm lhci` queda para el cierre (T060).

## Retirada de la etapa C (2026-12-17)

Por decisión de la persona, tras la medida de SC-004. Se quitaron su código, sus pruebas y sus textos;
el catálogo vuelve a 1.13.0 (misma huella que en la etapa B) y el contrato `/v1` a 1.21.0. Resultado
de las puertas después de quitarla, todo en verde y con las mismas cifras que la etapa B:

| Puerta | Resultado |
|---|---|
| `pnpm lint` | Sin avisos |
| `pnpm typecheck` | Sin errores |
| `pnpm boundaries` | Sin infracciones (268 módulos) |
| `pnpm test` | 3196 pruebas pasan, 102 saltadas |
| `PW_CHANNEL=chrome pnpm test:e2e` | 474/474 |
| `pnpm build && pnpm size` | Bien; `/es/check/` 122,17 kB y `/es/inspect/` 114,14 kB comprimidos |

Con esto quedan comprobados también en el navegador los cambios de la precisión de FR-010, que antes
no se habían repetido.

## Cierre (T056–T061, 2026-12-17)

En local con Node v26.5.0, con las etapas A y B (catálogo 1.13.0, contrato `/v1` 1.21.0).

- **T056**: `ROW_COLUMNS` y `URLkit-Report-Format` no cambian. Dos pruebas nuevas en
  `apps/api/tests/unit/reports/rows.test.ts`: `cookie-loop` va en la columna `stop` sin URL final, como
  los fines de la 013, y `domains` no añade columna. Los lotes y el historial guardan el resultado
  entero, con `domains`, sin tocar nada.
- **T057**, SC-002 de la 011 con las dos etapas, contra la API local (`api-8788` de
  `.claude/launch.json`, listas reales de TweetFeed):

  ```bash
  node apps/api/scripts/reference-check.ts --timing http://localhost:8788 --limit 10 --only check
  ```

  | Herramienta | Muestras | p50 | p95 | Máximo | Por debajo de 5 s | Errores | 429 |
  |---|---|---|---|---|---|---|---|
  | check (`follow: true`) | 10 | 0,32 s | 0,97 s | 0,97 s | 10/10 | 0 | 0 |

  Las más lentas: `www.google.com` 0,97 s, `github.com` 0,72 s y `www.wikipedia.org` 0,55 s. Sigue en
  su presupuesto (antes de la 016, en local, p95 2,22 s).
- **T058**: `check-wording.test.ts`, `parity.test.ts` y `lang.test.ts` de `packages/i18n`, 23/23.
- **T060**: el quickstart de las etapas A y B (corpus de dominios, adaptador contra el servidor local y
  privacidad de la cookie, 40/40) y las puertas de la sección anterior; `pnpm lhci`, en verde a la
  primera (14 URLs, 48 pasadas). La etapa C del quickstart quedó como registro.

## Publicación (2026-12-18)

La persona llevó `main` y `production` a `2e057d4`, que publica la 016 con sus etapas A y B. Comprobado
contra el despliegue el mismo día (registro en `specs/001-mvp-url-toolkit/validation/deployment-run.md`):

- `/v1/openapi.json` declara la 1.21.0.
- `POST /v1/inspect` con `https://twitter.com/nasa`: cadena `twitter.com` → `x.com/nasa`,
  `domains: 2`, `stopReason: "final"`, `catalogVersion` 1.13.0.
- `POST /v1/check` con `follow: true` y el mismo enlace: `catalogVersion` 1.13.0, nivel `no-signals` y
  `destination.domains: 2`; el número de dominios no cambia el nivel (FR-004).
- La web publicada en `/es/`, `/en/` y `/de/` lleva en las páginas de Redirect Inspector y Smart Check
  los textos `ui.inspect.domains`, `ui.check.domains`, `ui.check.title.cookie-loop` e
  `inspect.cookie-loop`, y el motivo `chain-cookie-loop`.

No se comprobó un `cookie-loop` real en producción, porque no hay un sitio conocido que lo provoque
(T039: el único bucle con cookie entre 85 sitios era de scripts y sigue siendo `loop`). Tampoco se
revisaron desde aquí el resultado de CI de `2e057d4` ni la salida de
`infrastructure/check-selfhosted.sh` de esta publicación.
