# Quickstart: Lo que dice el recorrido de una cadena

Cómo comprobar que cada etapa funciona de punta a punta. Los campos y textos esperados están en
[contracts/chain-contract.md](./contracts/chain-contract.md); las reglas, en [data-model.md](./data-model.md).

## Requisitos

- `pnpm install`, Node ≥ 24, y `docker compose up -d` (Valkey).
- `pnpm dev`: web en el 4321 y API en el 8787.
- Para las comprobaciones reales: la API local con salida a internet y `REPUTATION_SNAPSHOT_DIR`
  apuntando a `apps/api/tests/fixtures/reputation/`, para que Smart Check no dé «incompleto» por la
  reputación.

## Puertas de calidad (cada etapa)

```bash
pnpm lint && pnpm typecheck && pnpm boundaries && pnpm test
```

```bash
PW_CHANNEL=chrome pnpm test:e2e
```

```bash
pnpm build && pnpm size
```

Esperado: todo en verde. Las pruebas nuevas del núcleo se ven en rojo antes de implementar cada etapa
(Principio VI).

## Etapa A — dominios de la cadena

1. Las pruebas del corpus (SC-001):

   ```bash
   pnpm vitest run packages/core/tests/unit/inspect-domains-corpus.test.ts
   ```

2. Una cadena real con varios dominios, por la API:

   ```bash
   curl -s -X POST localhost:8787/v1/inspect -H 'content-type: application/json' -d '{"url":"http://github.com"}' | jq '{domains, stopReason, hops: [.hops[].url]}'
   ```

   Esperado: `domains` es el número de dominios registrables distintos de `hops` (aquí 1: `http` →
   `https` no cambia de sitio).

3. En la web, `/es/inspect` con un acortador de la lista (por ejemplo, un enlace `bit.ly` propio):
   aparece «Pasa por N sitios distintos.» junto al resumen cuando N ≥ 2. En `/es/check`, tras «Comprobar
   el enlace», el mismo número en «Dónde termina», y el nivel no cambia respecto a la versión anterior.

## Etapa B — bucle por cookie

1. Las pruebas del adaptador contra el servidor local, con una respuesta que fija una cookie y
   redirige a sí misma, y la de privacidad (SC-003):

   ```bash
   pnpm vitest run apps/api/tests/integration/inspect.test.ts apps/api/tests/integration/cookie-privacy.test.ts
   ```

2. Esperado en la respuesta: `stopReason: "cookie-loop"`, `final: null`, el último salto con
   `error.code: "inspect.cookie-loop"`, y en ningún sitio el nombre ni el valor de la cookie.
3. En `/es/inspect`: «Se detuvo: el sitio exige cookies…». En `/es/check`: nivel «incompleto» con el
   título «El sitio exige cookies».
4. Un bucle sin cookie sigue dando `loop` y amarillo en Smart Check.
5. Los bucles por cookie reales que se encuentren se anotan en `validation/cookie-loops.md`, con la
   fecha y lo que respondió cada uno.

## Etapa C — acortador por su comportamiento

> **Retirada el 2026-12-17**: la medida de SC-004 no se cumplió (`validation/shortener-like.md`). Lo
> que sigue queda como registro.

1. Las pruebas de la ruta corta:

   ```bash
   pnpm vitest run packages/core/tests/unit/shortener-like.test.ts
   ```

2. Los dos conjuntos reales de SC-004, en `validation/shortener-like.md`:
   - al menos 30 acortadores que **no** están en `packages/rules/data/inspect/shorteners.json`;
     esperado: la marca en al menos el 80 %;
   - al menos 100 enlaces legítimos con redirección a otro dominio (de marca, de idioma, de inicio de
     sesión); esperado: la marca como mucho en el 5 %.

   Cada fila con la fecha, el enlace (sin datos personales), si salió la marca y, si falla, por qué.
   Si no se cumple, se ajustan los umbrales de [research R6](./research.md) y se repite la medida.
3. En `/es/inspect`: el salto marcado dice «Se comporta como un acortador». En `/es/check`, la
   información aparece en «destino oculto» y el nivel no cambia.

## Al cerrar cada etapa

- La referencia de Smart Check (SC-005): `pnpm vitest run apps/api/tests/unit/check-reference.test.ts`,
  con el mismo nivel en todos los casos salvo los nuevos.
- Los textos alemanes nuevos, en `specs/014-swiss-german-ui/validation/translation-review.md`.
- Al terminar la etapa C, el compendio de acortadores al día (filas 1.3, 1.4, 3.4, 3.5 y candidatas
  R3, R4 y R6) y `CLAUDE.md`.
