# Puertas de calidad de la 018

No se anota ningún dato personal ni ningún token real.

## Referencia de SC-003 (T002)

2026-12-20, antes de tocar el núcleo: la salida de `clean()` en `safe` y en `max`, con el catálogo
real, de cada URL de `apps/api/tests/fixtures/explain/legit.json` (224 casos, 18 con fragmento) quedó en
`apps/api/tests/fixtures/clean/legit-baseline.json`.

## SC-003: URLs legítimas que cambian (T019)

Ninguna. Las 224 URLs dan, en `safe` y en `max`, el mismo `output` y los mismos elementos quitados que
antes de la 018; lo único nuevo es `location: "query"` en los parámetros que ya se quitaban, que la
comparación ignora. Ninguna gana un elemento con `location: "fragment"`, tampoco las 18 que llevan
fragmento (`#gid=`, `#map=`, `#omnsearchpos=1`, `#room=…`, anclas). `CHANGED_BY_018` queda vacía.

## SC-004: tiempos (T029)

2026-12-20, en local con Node v26.5.0, sin otros procesos midiendo: p95 de `clean()` de **0,092 ms**
sobre las 135 URLs de los dos conjuntos (32 con seguimiento y 103 legítimas), tras una pasada de
calentamiento. El límite de la prueba es de 100 ms por URL, holgado para que el ruido de CI no la
haga fallar.

## SC-001, SC-002 y SC-005 (T018, T026, T027)

Con el catálogo real 1.14.0 (`apps/api/tests/unit/clean-fragment.test.ts`):

| Criterio | Resultado |
|---|---|
| SC-001 | 32 de 32 casos (≥ 30): se quita el 100 % de los parámetros del catálogo en el fragmento y nada más |
| SC-002 | 0 cambios en 103 URLs legítimas (≥ 100), en `safe` y en `max` |
| SC-005 | En los casos sin envoltorio, Explain URL marca como seguimiento exactamente los parámetros del fragmento que Smart Cleaner quita, y URL Diff con `ignoreTracking` da equivalentes la original y la limpia |

Un caso del primer borrador de SC-002, `#ref=amigo`, no era legítimo: `ref` es una regla `max` global
del catálogo, así que en `max` se quita también en el fragmento (FR-010). Se cambió por `#ref_src=…`,
que el catálogo solo quita en X.

## Puertas de la entrega (T034)

2026-12-20, en local con Node v26.5.0, con el núcleo, el contrato 1.23.0, los textos y la web. El
catálogo sigue en la 1.14.0.

| Puerta | Resultado |
|---|---|
| `pnpm lint` | ✅ tras quitar un `console.info` de la prueba de tiempos (regla `no-console`) |
| `pnpm typecheck` | ✅ |
| `pnpm boundaries` | ✅ sin reglas nuevas (271 módulos) |
| `pnpm test` | ✅ 155 ficheros; 3719 pruebas pasan y 102 se saltan (sin `DATABASE_URL`, `REDIS_URL` ni Mailpit) |
| `PW_CHANNEL=chrome pnpm test:e2e` | ✅ 492 de 492, con axe; 12 nuevas de la 018 (Smart Cleaner y Explain URL en es, en y de, en escritorio y en 320 px) |
| `pnpm build` | ✅ |
| `pnpm size` | ✅ la página que más pesa, 125,59 kB de 150 |
| `pnpm lhci` | ✅ 14 URLs, 48 pasadas, sin aserciones fallidas, a la primera |

## Quickstart (T035)

2026-12-20, con la API local (`pnpm --filter @urlkit/api dev`, puerto 8787) y la web por las e2e.

| Escenario | Resultado |
|---|---|
| `#utm_source=x&utm_medium=y` | ✅ `https://example.com/articulo`, dos elementos `tracking.utm` con `location: "fragment"` |
| `#xtor=RSS-1` | ✅ quita `xtor` (`tracking.xtor`, `fragment`) |
| `?utm_source=a#utm_source=b&seccion=3` | ✅ `https://example.com/#seccion=3`, uno `query` y otro `fragment` |
| Lo mismo con `"keep":["utm_source"]` | ✅ sin cambios, nada quitado |
| `#/carrito?utm_source=x`, `#!/perfil`, `#utm_source=x:~:text=frase`, `#seccion&utm_source=x` | ✅ sin cambios |
| `POST /v1/explain`, `#utm_source=x&seccion=3` | ✅ `fragment`, y dos `fragment-param` con `explain.part.param.tracking` y `explain.part.fragment.param`; con `?lang=es`, «seccion: parámetro que lee la página. No se envía al servidor.» |
| `POST /v1/diff`, `#utm_source=a` frente a `#utm_source=b` | ✅ con `ignoreTracking`, equivalentes; sin la opción, una diferencia en `fragment` |
| `POST /v1/check` (fase 1), `#utm_source=x` | ✅ `tracking.removed: 1`, `cleaned` sin `#`, y el nivel (`pending`) igual que sin el seguimiento (FR-040) |
| Web, pasos 1, 2 y 4 | ✅ por las e2e nuevas: la etiqueta «en el fragmento» / «in the fragment» / «im Fragment», «Conservar» devuelve el parámetro al fragmento, y las partes de Explain URL en los tres idiomas |

## Referencia de SC-003 (T036)

`apps/api/tests/fixtures/clean/legit-baseline.json` **se conserva**: es lo que compara la prueba de
SC-003 y vigila que un cambio futuro del limpiador no altere en silencio las URLs legítimas de la 012.
Si se añaden casos a `explain/legit.json`, se regenera con la salida de ese momento y se revisa la
diferencia.

## Publicación (2026-12-20)

La persona llevó `main` y `production` a `f16be9a`, que publica la 018, y actualizó el servidor.
Comprobado contra el despliegue el mismo día (registro en
`specs/001-mvp-url-toolkit/validation/deployment-run.md`):

- `/v1/openapi.json` declara la 1.23.0, y `/v1/clean` sigue con el catálogo 1.14.0.
- Los escenarios del quickstart por la API (`clean`, `keep`, los tres fragmentos que se conservan,
  `explain`, `diff` y la fase 1 de `check`) dan lo mismo que en local.
- La web publicada en `/es/`, `/en/` y `/de/` lleva los textos nuevos. El comportamiento en el
  navegador no se volvió a probar en producción: es el mismo build que pasó las e2e.
