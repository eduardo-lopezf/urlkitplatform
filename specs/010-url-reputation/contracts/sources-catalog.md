# Contract: fuentes de reputación en el catálogo de reglas

**Paquete**: `packages/rules` (1.3.0 → **1.4.0**, MINOR) | **Research**: [R4](../research.md), [R9](../research.md)

Dos ficheros nuevos, validados por JSON Schema en CI y compilados con el resto del catálogo, con su
*lock* actualizado. Los campos están en [data-model.md](../data-model.md).

## `data/reputation/sources.json`

```json
{
  "sources": [
    {
      "id": "tweetfeed",
      "name": "TweetFeed",
      "homepage": "https://tweetfeed.live/",
      "license": "CC0-1.0",
      "files": [{ "url": "https://api.tweetfeed.live/v1/month/url", "format": "tweetfeed-json" }],
      "categoryMap": { "phishing": "phishing", "malware": "malware", "ransomware": "malware",
                       "c2": "malware", "cobaltstrike": "malware", "scam": "scam", "*": "other" },
      "matchesIp": false,
      "refreshMinutes": 30,
      "removal": "https://github.com/0xDanielLopez/TweetFeed/issues/new?template=false-positive.yml"
    }
  ]
}
```

Es el contenido real de la 1.4.0: la única fuente activable según `validation/sources.md` (T001).

### Compatibilidad (FR-012)

| Cambio | Versión |
|---|---|
| Añadir una fuente, un fichero a una fuente o una entrada a `categoryMap` | MINOR |
| Cambiar `refreshMinutes`, `name`, `homepage` o `removal` | PATCH |
| Retirar una fuente, cambiar su `id` o la categoría de URLkit a la que lleva una entrada de `categoryMap` | MAJOR |
| Cambiar `format` de un fichero | MAJOR |

### Formatos

- `url-lines`: una URL por línea; las líneas vacías y las que empiezan por `#` se ignoran.
- `domain-lines`: un dominio (o una IP, si `matchesIp`) por línea, con las mismas reglas.
- `tweetfeed-json`: una lista JSON de objetos `{ date, user, type, value, tags, tweet }`. Solo se leen
  los de `type: "url"`; `value` es la URL y `tags` (con `#`) dan la categoría con `categoryMap`. Cualquier
  otro campo, en especial `external` (datos de abuse.ch, no CC0), se ignora y nunca se guarda.

Cada fichero tiene que enviar `Last-Modified`; si no, la descarga se rechaza (modos de fallo).

El esquema rechaza una `license` que no esté en la lista de licencias admitidas (`MIT`, `CC0-1.0`,
`Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `CC-BY-4.0`). Ampliarla exige revisar FR-031.

## `data/reputation/criteria.json`

```json
{ "staleAfterHours": 24,
  "severity": { "reputation.listed.url": "high", "reputation.listed.domain": "medium" } }
```

## Modos de fallo de una fuente (Principio IX)

| Situación | Efecto en el proceso | Efecto en el resultado |
|---|---|---|
| Respuesta `200` sin `Last-Modified` | Se rechaza y se conserva la anterior | Ídem que la fila siguiente |
| `304 Not Modified` a la descarga condicional | Se conserva la instantánea, con su `dataAsOf` | Ninguno |
| Plazo de 60 s agotado, error de red o estado distinto de 200 y 304 | Se conserva la instantánea anterior; se registra `sourceId` y el resultado | Ninguno si había instantánea; si no, `not-consulted` por `reputation.source.not-loaded` |
| Cuerpo de más de 64 MiB | Se corta y se descarta la descarga | Ídem |
| Instantánea vacía, con menos del 10 % de las entradas de la anterior o con más del 50 % de líneas no analizables | Se rechaza y se conserva la anterior | Ídem |
| Sin descarga válida durante más de `staleAfterHours` | Se sigue usando la última instantánea | `stale: true` y hallazgo `reputation.stale` |
| Host de la fuente bloqueado por la protección SSRF | Igual que un error de red; se registra como bloqueado | Ídem |

Una consulta nunca espera a una descarga ni la provoca (R3).
