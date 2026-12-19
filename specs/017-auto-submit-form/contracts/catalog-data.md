# Contrato: datos del catálogo

Catálogo de reglas **1.14.0** (MINOR: una fila nueva y un valor nuevo de un enumerado del esquema;
[research R8](../research.md)).

## `packages/rules/data/check/levels.json`

Una fila nueva, junto a `chain-computed-redirect`, con la misma forma:

```json
{
  "id": "chain-form-submit",
  "when": { "chain": "form-submit" },
  "effect": "incomplete",
  "item": "destination",
  "tool": "inspect",
  "phase": 2
}
```

- `effect: "incomplete"`: FR-021. Los rojos y amarillos ya presentes mandan por encima, como en todas
  las filas `incomplete`.
- El motivo que pinta Smart Check es `check.reason.chain-form-submit` (el `id` con el prefijo de
  siempre).

## `packages/rules/schema/criteria.schema.json`

`form-submit` se añade a los valores permitidos de `when.chain`.

## `packages/rules/package.json` y `catalog.lock.json`

`version` 1.13.0 → 1.14.0, y el *lock* regenerado. Las respuestas que dependen del catálogo declaran
`catalogVersion: "1.14.0"` (regla 6 del proyecto).
