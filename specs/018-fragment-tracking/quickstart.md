# Quickstart: El seguimiento dentro del fragmento

**Feature**: [spec.md](./spec.md) | **Contrato**: [contracts/clean-contract.md](./contracts/clean-contract.md)

Cómo comprobar la feature de principio a fin. Los escenarios repiten los de la spec.

## Requisitos

- `pnpm install`, Node ≥ 24.
- `pnpm dev` para la web (4321) y la API (8787). Sin red: todo es local.

## Pruebas automáticas

```bash
pnpm vitest run packages/core/tests/unit/clean.test.ts packages/core/tests/unit/explain.test.ts packages/core/tests/unit/diff.test.ts
pnpm vitest run apps/api/tests/unit/clean-fragment.test.ts apps/api/tests/unit/explain-legit.test.ts
pnpm --filter @urlkit/rules exec vitest run
pnpm test && pnpm lint && pnpm typecheck && pnpm boundaries
pnpm build && pnpm size && pnpm test:e2e
```

Esperado: todo en verde. `clean-fragment.test.ts` da el 100 % en SC-001 y 0 cambios en SC-002.

## Escenarios por la API

```bash
curl -s localhost:8787/v1/clean -H 'content-type: application/json' \
  -d '{"url":"https://example.com/?utm_source=a#utm_source=b&seccion=3"}'
```

| Entrada | Esperado |
|---|---|
| `https://example.com/articulo#utm_source=x&utm_medium=y` | `output` sin `#`; dos elementos con `location: "fragment"` |
| `https://example.com/articulo#xtor=RSS-1` | quita `xtor` (`tracking.xtor`) |
| `https://example.com/?utm_source=a#utm_source=b&seccion=3` | `https://example.com/#seccion=3`; uno `query`, otro `fragment` |
| Lo mismo con `"keep":["utm_source"]` | sin cambios |
| `https://app.example.com/#/carrito?utm_source=x` | sin cambios |
| `https://example.com/#!/perfil` | sin cambios |
| `https://example.com/#utm_source=x:~:text=frase` | sin cambios |
| `https://example.com/#seccion&utm_source=x` | sin cambios |

`POST /v1/explain` con `https://example.com/#utm_source=x&seccion=3`: dos partes `fragment-param`, una
con `explain.part.param.tracking` y otra con `explain.part.fragment.param`.

`POST /v1/diff` con `https://example.com/#utm_source=a` y `https://example.com/#utm_source=b`: con
`options.ignoreTracking: true`, `equivalent: true`; sin la opción, una diferencia en `fragment`.

## En la web

1. `/es/clean` con `https://example.com/articulo#utm_source=x`: el resultado no lleva `#` y el
   parámetro quitado dice «en el fragmento». Marcar «Conservar» lo devuelve al fragmento.
2. `/es/explain` con la misma URL: el parámetro del fragmento aparece como seguimiento.
3. `/es/check` con la misma URL: la línea de seguimiento la cuenta; el nivel no cambia.
4. `/en/` y `/de/`: los mismos textos traducidos.
