# Contract: `POST /v1/reputation` y cambios en `/v1/security`

**Feature**: [spec.md](../spec.md) | **Modelo**: [data-model.md](../data-model.md)

Una ampliación compatible de `/v1`: un endpoint nuevo y valores nuevos en Security Analysis. El
esquema normativo es el de Zod en `packages/contracts/src/v1/reputation.ts`, del que se genera
`openapi.json`. Este documento no lo duplica: fija lo que el esquema tiene que cumplir.

## `POST /v1/reputation`

- **Autenticación**: `apiKey` opcional, como las demás herramientas. La sesión de la cuenta no vale
  (006).
- **Cuota**: bucket `reputation` del plan del sujeto, con las mismas cabeceras `RateLimit-*` de
  siempre.
- **Petición**: `{ "url": string }`, con las mismas reglas de entrada que `/v1/inspect`.
- **`?lang=es|en`** opcional: añade `text` a cada `MessageRef`.

| Estado | Cuándo | Cuerpo |
|---|---|---|
| `200` | La comprobación terminó, aunque alguna fuente no se haya consultado o la cadena se haya detenido. Un destino bloqueado por la protección SSRF da `200` con `chain.reason` `inspect.blocked.*` y sin salto para ese destino, como `/v1/inspect` y `/v1/headers` | `ReputationCheck` |
| `400` | Entrada no válida: `url.invalid`, `url.too-long` o `url.unsupported-scheme` | Error de siempre |
| `429` | Cuota agotada | Error de cuota de siempre |
| `503` | `reputation.disabled`: ninguna fuente activada (FR-032) | Error con `Retry-After` ausente |

Un `200` sin ninguna fuente consultada (todas `not-loaded`) es válido. En ese caso `scope.consulted`
está vacío, y ningún salto está `not-listed`.

`summary` es `null` siempre que no se haya buscado ningún salto, aunque alguna fuente esté cargada.
Pasa cuando la protección SSRF bloquea el primer destino: `hops` queda vacío y no hay nada que
buscar, así que decir «no listado» sería un veredicto sobre una URL que nadie consultó. Una fuente
cargada no es una fuente consultada (hallazgo de producción, 001/T113).

### Ejemplo (abreviado)

```json
{
  "input": "https://sho.rt/abc",
  "finalUrl": "https://login.example-bank.test/verify",
  "chain": { "state": "complete" },
  "hops": [
    { "url": "https://sho.rt/abc", "sources": [{ "sourceId": "tweetfeed", "state": "not-listed" }] },
    { "url": "https://login.example-bank.test/verify",
      "sources": [{ "sourceId": "tweetfeed", "state": "listed", "match": "url",
                    "category": "phishing", "originalCategory": "phishing" }] }
  ],
  "sources": [{ "sourceId": "tweetfeed", "name": "TweetFeed", "license": "CC0-1.0",
                "removal": "https://…", "dataAsOf": "2026-11-27T09:45:00Z",
                "version": "2026-11-27T09:45:00Z/3f9a1c0b7d2e",
                "stale": false }],
  "findings": [{ "code": "reputation.listed.url", "severity": "high", "tool": "reputation",
                 "params": { "source": "tweetfeed", "sourceName": "TweetFeed",
                             "category": "phishing", "hop": 1 } }],
  "scope": { "consulted": ["tweetfeed"], "notConsulted": [] },
  "catalogVersion": "1.4.0",
  "observedAt": "2026-11-27T10:02:11Z"
}
```

## Códigos nuevos (contrato público, Principio X)

| Código | Dónde | Parámetros |
|---|---|---|
| `reputation.listed.url` | hallazgo | `source`, `sourceName`, `category`, `originalCategory`, `hop` |
| `reputation.listed.domain` | hallazgo | `source`, `sourceName`, `category`, `originalCategory`, `hop`, `domain` |
| `reputation.not-listed` | resumen de una comprobación sin coincidencias | `sources` (número) |
| `reputation.stale` | hallazgo `info`, uno por fuente | `source`, `sourceName`, `dataAsOf` |
| `reputation.source.not-loaded` | `notConsulted[].reason` | `source` |
| `reputation.ip-not-supported` | motivo de `not-applicable` | `source` |
| `reputation.disabled` | error `503`; motivo de la parte `skipped` en Security Analysis | — |
| `reputation.category.{phishing,malware,scam,unwanted,other}` | texto de la categoría | — |

`sourceName` lleva el nombre de la lista, para que Security Analysis y los informes la nombren sin
conocer las fuentes. Los textos de `reputation.not-listed` dicen siempre que no estar en las listas no garantiza que el
enlace sea seguro (FR-004).

## Cambios en `POST /v1/security`

Todos son aditivos:

- `parts.reputation`: `{ state: 'complete' | 'incomplete' | 'skipped'; reason?: MessageRef }`.
- `Finding.tool` admite `'reputation'`.
- `scope.checked` admite `'reputation'`. Entonces `scope.notChecked` deja de incluirla.
- Si `parts.reputation` es `skipped` (desactivada o sin fuentes cargadas), `scope.notChecked` sigue
  incluyendo `'reputation'`. Su código, `security.not-checked.reputation`, no cambia de significado.

**Compatibilidad**: los clientes ya deben tolerar valores de `enum` nuevos en las respuestas, igual
que con la ampliación de la 002. El SDK los recibe al regenerar sus tipos.

## Lotes, historial e informes

- `POST /v1/batches` acepta entradas `{ tool: 'reputation', input: { url } }` (005).
- El historial acepta `tool: 'reputation'` con la respuesta 200 (007).
- Las columnas del informe son `reputation_final`, `reputation_listed`, `reputation_not_consulted`,
  `reputation_matches_codes` y `reputation_matches_text` (008). Es un cambio MINOR de
  `URLkit-Report-Format`.
