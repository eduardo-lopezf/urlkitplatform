# Contrato: datos del catálogo

Dos filas nuevas en `packages/rules/data/check/levels.json`, con el mismo esquema que las demás. Cada
una sube el catálogo una MINOR ([research R8](../research.md)): 1.13.0 con la etapa B y 1.14.0 con la
C, o las siguientes libres al implementar.

```json
{ "id": "chain-cookie-loop", "when": { "chain": "cookie-loop" }, "effect": "incomplete",
  "item": "destination", "tool": "inspect", "phase": 2 }
```

```json
{ "id": "shortener-like", "when": { "chain": "shortener-like" }, "effect": "info",
  "item": "hidden-destination", "tool": "inspect", "phase": 2 }
```

- `chain-cookie-loop` va junto a `chain-loop`, y `shortener-like` junto a `shortener`.
- `packages/rules/schema/criteria.schema.json` enumera los valores de `when.chain`: gana
  `cookie-loop` en la etapa B y `shortener-like` en la C.
- R4 no añade filas: el recuento de dominios no es una condición y no cambia el nivel (FR-003).
- R3 no añade datos aparte: la lista de acortadores (`inspect/shorteners.json`) no cambia, y los
  umbrales de la ruta corta son constantes del código ([research R6](../research.md)).

**La etapa C se retiró el 2026-12-17** (spec, Clarifications): la fila `shortener-like` y el
catálogo 1.14.0 no se publican; el catálogo de la 016 es el 1.13.0.
