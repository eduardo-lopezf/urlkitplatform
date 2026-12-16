# Contrato: datos del catálogo

Todo es MINOR (research R7): reglas nuevas, un campo opcional y una fila nueva. Ninguna regla
publicada cambia.

## `packages/rules/schema/rule.schema.json`

En la rama `kind: "wrapper"`, `match` admite un campo más:

```json
"encoding": {
  "enum": ["proofpoint-v1", "proofpoint-v2", "proofpoint-v3"],
  "description": "Cómo va codificado el destino. Sin él, va en claro en uno de `params`."
}
```

Y `params` puede estar vacío solo con `encoding: "proofpoint-v3"`, cuyo destino va en la ruta.
Cualquier otra regla de envoltorio sigue exigiendo al menos un parámetro.

## `packages/rules/data/wrappers.json`

Tres reglas nuevas (research R4). Los hosts son los del decodificador de Proofpoint (research R1).

```json
{
  "id": "wrapper.proofpoint-v1",
  "kind": "wrapper",
  "mode": "safe",
  "scope": "global",
  "match": {
    "hosts": ["urldefense.com", "urldefense.proofpoint.com"],
    "path": "/v1/url",
    "params": ["u"],
    "encoding": "proofpoint-v1"
  },
  "platform": "Proofpoint URL Defense",
  "reason": "clean.reason.wrapper"
},
{
  "id": "wrapper.proofpoint-v2",
  "…": "igual, con \"path\": \"/v2/url\" y \"encoding\": \"proofpoint-v2\""
},
{
  "id": "wrapper.proofpoint-v3",
  "…": "igual, con \"path\": \"/v3/*\", \"params\": [] y \"encoding\": \"proofpoint-v3\""
}
```

Cada regla añade su caso al corpus (`packages/rules/tests/corpus/urls.json`):
`wrapper-proofpoint-v1`, `wrapper-proofpoint-v2` y `wrapper-proofpoint-v3` (este, con un byte
sustituido), más `wrapper-proofpoint-unreadable`, un v3 cortado que sale igual que entra.

## `packages/rules/data/check/levels.json`

Una fila, tras `wrapper` (data-model, «Filas de la tabla de niveles»):

| `id` | Cuándo | Efecto | Punto | Herramienta | Fase |
|---|---|---|---|---|---|
| `wrapper-unreadable` | `explain.signal.wrapper-unreadable` | `info` | `hidden-destination` | `inspect` | 1 |

## Versión

`packages/rules/package.json` sube a la siguiente MINOR libre al publicar, y `catalog.lock.json` se
regenera (`node build/compile.ts --lock` en `packages/rules`). `apps/api/tests/contract/reputation.test.ts`
comprueba la versión.
