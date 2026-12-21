# Contrato: lo que cambia en `/v1` (1.23.0)

**Feature**: [spec.md](../spec.md) | **Research**: [R5–R7](../research.md)

Un cambio **MINOR** del contrato `/v1`: un campo opcional nuevo y un código de mensaje nuevo. Ningún
campo, valor ni código existente cambia de significado. Sin endpoints nuevos.

## `POST /v1/clean`

La petición no cambia: `keep` sigue siendo una lista de nombres y vale en la consulta y en el
fragmento ([R4](../research.md)).

En la respuesta, `RemovedItem` gana:

```yaml
location:
  type: string
  enum: [query, fragment]
  description: >
    Solo en `kind: param`: dónde estaba el parámetro quitado. `fragment` si estaba en un fragmento
    con forma de consulta (018 FR-001). Ausente en `wrapper` y `path`, y en respuestas anteriores a
    la 1.23.0.
```

Ejemplo:

```json
{
  "input": "https://example.com/?utm_source=a#utm_source=b&seccion=3",
  "output": "https://example.com/#seccion=3",
  "removed": [
    { "kind": "param", "name": "utm_source", "value": "a", "location": "query", "ruleId": "tracking.utm", "platform": "Google Analytics", "reason": { "code": "clean.reason.campaign" } },
    { "kind": "param", "name": "utm_source", "value": "b", "location": "fragment", "ruleId": "tracking.utm", "platform": "Google Analytics", "reason": { "code": "clean.reason.campaign" } }
  ]
}
```

(`ruleId` y `platform` ilustrativos: los da el catálogo.)

## `POST /v1/explain`

El esquema no cambia. Pueden aparecer partes con `component: "fragment-param"`, con el código existente
`explain.part.param.tracking` o con el nuevo `explain.part.fragment.param` (`params: { name }`).

## `POST /v1/diff`

El esquema no cambia. Con `options.ignoreTracking: true`, los parámetros catalogados de un fragmento
con forma de consulta se ignoran al comparar el componente `fragment`.

## Lo que se actualiza

- `packages/contracts/src/v1/clean.ts` (`RemovedItemSchema`), `openapi.json` y la versión 1.23.0.
- El SDK regenerado (`pnpm --filter @urlkit/sdk generate`).
- `specs/001-mvp-url-toolkit/contracts/openapi.yaml`, que el arnés de contrato usa.
- Historial (007) e informes (008): las entradas guardadas se validan con el esquema nuevo, que admite
  las antiguas porque el campo es opcional. El CSV no cambia (`clean_removed` es un recuento).
