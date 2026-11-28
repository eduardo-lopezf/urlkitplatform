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

## Lo que no cubre

- **SC-001 en producción**: el p95 de una comprobación completa lo domina la cadena de redirecciones,
  y se medirá con el despliegue, junto al de la 002 (001/T113).
- **SC-003 (saltos listados tras redirecciones)**: lo cubre la prueba de integración
  `apps/api/tests/integration/reputation-chain.test.ts`, contra un servidor local. No se sigue
  ningún enlace real de phishing.
- **La cobertura**: 3 067 URLs de los últimos 30 días es poco frente a un servicio comercial. La spec
  (Assumptions) y `sources.md` lo dan por sabido; ampliarla es una decisión de producto.
