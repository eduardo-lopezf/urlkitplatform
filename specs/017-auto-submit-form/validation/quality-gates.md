# Puertas de calidad de la 017

## Punto de partida (T002)

2026-12-18, en local con Node v26.5.0, antes de tocar código: `pnpm lint`, `pnpm typecheck`,
`pnpm boundaries` y `pnpm test` en verde (151 ficheros, 3198 pruebas pasan y 102 se saltan, sin
`DATABASE_URL`, `REDIS_URL` ni Mailpit).

## Puertas de la entrega (T039, 2026-12-18)

En local con Node v26.5.0, con la detección, Smart Check, URL Reputation, Security Analysis, el
contrato 1.22.0, el catálogo 1.14.0, los textos y la web.

| Puerta | Resultado |
|---|---|
| `pnpm lint` | ✅ |
| `pnpm typecheck` | ✅ |
| `pnpm boundaries` | ✅ sin reglas nuevas |
| `pnpm test` | ✅ 153 ficheros; 3269 pruebas pasan y 102 se saltan (sin `DATABASE_URL`, `REDIS_URL` ni Mailpit); 71 más que en el punto de partida |
| `PW_CHANNEL=chrome pnpm test:e2e` | ✅ 480 de 480, con axe |
| `pnpm build` | ✅ |
| `pnpm size` | ✅ la página que más pesa, 125,22 kB de 150 |
| `pnpm lhci` | ✅ 14 URLs, 48 pasadas, sin aserciones fallidas, a la primera |

Las e2e se ejecutaron antes de la corrección de la declaración con comas de T040, que solo toca la
detección del núcleo (las e2e simulan el resultado de la API); el resto de puertas, después.

## Quickstart (T039)

| Paso | Resultado |
|---|---|
| 1. Detección (SC-001) | ✅ `inspect-form.test.ts`: 22 variantes que cuentan (más que las 12 exigidas), 11 que no (más que las 8), 3 sin dirección, el esquema y la privacidad |
| 2. Redirect Inspector y Smart Check por la API | ✅ con la API local en el 8788 y una página real, `https://www.reddit.com/login/`, porque la protección SSRF de la API no deja pedir `127.0.0.1` (la ruta local `/form-post` la recorre `apps/api/tests/integration/inspect.test.ts`): `/v1/inspect` da `form-submit`, `final: null`, `GET https://www.reddit.com/login/` y `catalogVersion` 1.14.0; `/v1/check`, `incomplete`, motivo `chain-form-submit`, `formDomain: "reddit.com"`, y la dirección del formulario es el último salto de `reputation.hops`. El registro de la API no contiene la ruta |
| 3. Privacidad (SC-005) | ✅ `form-privacy.test.ts`, con `POST` y `GET`, en las respuestas, el historial, los dos informes y el registro |
| 4. La web | ✅ e2e en `/es/`, `/en/` y `/de/` |
| 5. Reputación de la dirección del formulario | ✅ `reputation/tool.test.ts` y `check/full.test.ts`: buscada al final, y listada da rojo |
| 6. Sitios reales y orden en navegadores | ✅ `real-forms.md` y `browser-order.md` |
| 7. Tiempo (SC-007) | ✅ abajo |

## SC-007: tiempo de la fase 2 (T038)

Contra la API local (`PORT=8788 REPUTATION_SOURCES=tweetfeed`, listas reales: 3644 entradas cargadas),
los diez primeros sitios del conjunto de referencia:

```bash
node apps/api/scripts/reference-check.ts --timing http://localhost:8788 --limit 10 --only check
```

| Herramienta | Muestras | p50 | p95 | Máximo | Por debajo de 5 s | Errores | 429 |
|---|---|---|---|---|---|---|---|
| check (`follow: true`) | 10 | 0,26 s | 0,54 s | 0,54 s | 10/10 | 0 | 0 |

Las más lentas: `www.amazon.com` 0,54 s, `github.com` 0,45 s y `www.microsoft.com` 0,39 s. Sigue en su
presupuesto (con la 016, en local, p95 0,97 s). Las diez muestras agotan la cuota anónima de `check`
(10 por hora), así que el paso 2 se hizo tras reiniciar la API.

## Tras la corrección de la precedencia (T022a, 2026-12-18)

| Puerta | Resultado |
|---|---|
| `pnpm lint`, `pnpm typecheck`, `pnpm boundaries` | ✅ |
| `pnpm test` | ✅ 3274 pruebas pasan y 102 se saltan; las de la 001 y la 013 que mezclan `meta refresh` y script, sin cambios |
| `PW_CHANNEL=chrome pnpm test:e2e` | ✅ 480 de 480 |
| `pnpm build` y `pnpm size` | ✅ la página que más pesa, 125,28 kB; las de la cuenta, 112,99 kB (antes 112,93: comparten un fragmento del núcleo) |
| `pnpm lhci` | ⚠️ tres pasadas, y en las tres falla solo el FCP agrupado bajo `/es/account/sign-in/`: 1054, 1004 y 1002 ms (límite 1000). Es la variación aceptada por la persona el 2026-12-15 (`CLAUDE.md`); antes de T022a la misma puerta pasó a la primera. **La persona la aceptó también aquí el 2026-12-18** |

Los 35 sitios reales de `real-forms.md`, repetidos tras la corrección: los mismos resultados, salvo
`gitlab.com`, que ya alternaba entre `challenge` y `timeout`.

## Publicación (2026-12-19)

La persona llevó `main` y `production` a `b76b639`, que publica la 017. Comprobado contra el despliegue
el mismo día (registro en `specs/001-mvp-url-toolkit/validation/deployment-run.md`):

- `/v1/openapi.json` declara la 1.22.0.
- Con `https://www.reddit.com/login/`, `POST /v1/inspect` termina en `form-submit` con `final: null` y
  `catalogVersion` 1.14.0; `POST /v1/check` con `follow: true` da `incomplete` y
  `formDomain: "reddit.com"`, y `POST /v1/reputation` busca también la dirección del formulario.
- La web publicada en `/es/`, `/en/` y `/de/` lleva en las páginas de Redirect Inspector y Smart Check
  los textos `inspect.form-submit` y `check.reason.chain-form-submit`.

No se revisaron desde aquí el resultado de CI de `b76b639`, la salida de
`infrastructure/check-selfhosted.sh` de esta publicación ni el registro de la API en el servidor. El
orden de navegación en Safari y Firefox sigue sin probarse (`browser-order.md`).
