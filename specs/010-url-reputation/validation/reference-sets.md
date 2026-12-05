# Conjunto de referencia contra las fuentes reales (010/T052)

**Fecha**: 2026-11-27 | **Script**: `apps/api/scripts/reputation-reference.ts` | **Fuentes**: las
activables según [`sources.md`](./sources.md); hoy solo TweetFeed.

```bash
node apps/api/scripts/reputation-reference.ts --sample 50
```

El script descarga cada lista una vez, igual que el adaptador (con `safeFetch`, sin parámetros, con
el `User-Agent` del producto). Toma 50 entradas de la lista y 50 URLs que ninguna lista tiene, y las
comprueba con `invokeTool('reputation', …)`, el mismo punto de entrada que el endpoint y los lotes.
**No visita ninguna URL de la lista**: la cadena se sustituye por un salto que respondió, así que lo
que se mide es la consulta. El tiempo de seguir la cadena es el de Redirect Inspector, que mide el
SC-001 de la 002.

## Resultado

| Medida | Valor | Criterio |
|---|---|---|
| Entradas URL de TweetFeed (`/v1/month/url`) | 3 067 | — |
| Coincidencia con la lista (50 listadas y 50 ausentes) | **100/100 (100 %)** | SC-002: 100 % donde la lista se consultó |
| Fuentes «no consultadas» mostradas como «no listado» | 0 | SC-002 |
| Memoria tras cargar las instantáneas | +4,59 MiB de heap; incluye la basura del `JSON.parse` de la descarga | 64 MiB por proceso (plan) |
| Consulta por `invokeTool` | p50 0,09 ms, p95 0,23 ms | Dentro de los 5 s de SC-001; la consulta no cuenta |

## SC-001 en producción (2026-12-05)

Medido contra el VPS, con las listas reales activas (`REPUTATION_SOURCES=tweetfeed`), por la misma
vía que SC-001 de la 002: a través de la API, porque SC-001 es lo que espera quien usa la
herramienta. La herramienta de medir no conocía `reputation` —`BUDGETS` de
`apps/api/scripts/reference-check.ts` solo tenía las cinco de la v2—, así que se le añadió, junto
con `--only <tool>` para medir una sola sin gastar la cuota de las demás.

```bash
node apps/api/scripts/reference-check.ts --timing https://<dominio> --limit 10 --only reputation
```

| Herramienta | Muestras | p50 | p95 | Máximo | Por debajo del objetivo | Objetivo | De ellas, error | 429 |
|---|---|---|---|---|---|---|---|---|
| reputation | 10 | 0,36 s | 0,86 s | 0,86 s | 10/10 (100 %) | < 5 s | 0 | 0 |

Las más lentas: `https://www.google.com/` 0,86 s, `https://www.nytimes.com/` 0,72 s y
`https://www.apple.com/` 0,54 s. Node v26.5.0.

La tanda se hizo con una **clave de organización** (`--key`), cuya cuota es de 100 por hora en vez
de las 10 anónimas, así que las diez muestras caben en un tramo horario y no hubo ningún 429. Con la
cuota anónima no caben: un primer intento el mismo día dio 6 muestras y 4 rechazos, porque cuatro
peticiones se habían gastado antes en la misma hora. `--key` se añadió a `--timing` para esto; antes
solo lo tenía `--auth-overhead`.

## Lo que no cubre

- **SC-003 (saltos listados tras redirecciones)**: lo cubre la prueba de integración
  `apps/api/tests/integration/reputation-chain.test.ts`, contra un servidor local. No se sigue
  ningún enlace real de phishing.
- **La cobertura**: 3 067 URLs de los últimos 30 días es poco frente a un servicio comercial. La spec
  (Assumptions) y `sources.md` lo dan por sabido; ampliarla es una decisión de producto.
