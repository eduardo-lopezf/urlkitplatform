# Data Model: reputación de enlaces (010)

**Feature**: [spec.md](./spec.md) | **Research**: [research.md](./research.md)

**Nada de esto se persiste.** Las fuentes son datos del catálogo; las instantáneas viven en la memoria
de cada proceso; el resultado es la respuesta de la petición, y solo se guarda si la persona lo pide
(historial, 007) o si forma parte de un lote (005), con sus plazos. No hay migración.

## Fuente (`ReputationSource`, catálogo)

Declarada en `packages/rules/data/reputation/sources.json` ([sources-catalog.md](./contracts/sources-catalog.md)).

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | `string` | Estable, `^[a-z0-9-]+$`. Cambiarlo es MAJOR |
| `name` | `string` | Nombre que se muestra; se puede corregir sin cambio de versión |
| `homepage` | URL `https` | Página de la fuente |
| `license` | `string` | Identificador SPDX (`MIT`, `CC0-1.0`). Solo se admiten licencias que permitan el uso comercial (FR-031) |
| `files` | `Array<{ url, format }>` | `url` `https`; `format`: `url-lines`, `domain-lines` o `tweetfeed-json` (decisión del 2026-11-27, `validation/sources.md`) |
| `categoryMap` | `Record<string, Category>` | Categoría de la fuente → categoría de URLkit; `*` da la de las entradas sin categoría. En `tweetfeed-json`, las claves son las etiquetas sin `#`, y gana la primera etiqueta de la entrada que tenga traducción |
| `matchesIp` | `boolean` | Si sus entradas de dominio pueden ser IPs |
| `refreshMinutes` | entero 15–1440 | Intervalo nominal; cada proceso aplica ±20 % |
| `removal` | URL `https` \| `null` | Dónde pedir la retirada (FR-052) |

`Category` = `phishing` \| `malware` \| `scam` \| `unwanted` \| `other`. Es código propio de URLkit
(FR-011): añadir uno es MINOR; cambiar el significado de uno, MAJOR.

## Criterios (`ReputationCriteria`, catálogo)

`packages/rules/data/reputation/criteria.json`: `staleAfterHours` (24) y
`severity: { 'reputation.listed.url': 'high', 'reputation.listed.domain': 'medium' }`.

## Instantánea (`Snapshot`, memoria del adaptador)

| Campo | Tipo | Notas |
|---|---|---|
| `sourceId` | `string` | |
| `urls` | `Buffer` | Huellas de 8 bytes (SHA-256 truncado) de las claves de URL, ordenadas |
| `domains` | `Buffer` | Ídem, de las claves de dominio |
| `categories` | `Uint8Array` paralelo a `urls` | Código de la categoría de URLkit y de la original de cada entrada; si una URL se repite, gana su primera aparición |
| `entries` | `number` | Para la defensa del 10 % (R9) |
| `dataAsOf` | ISO 8601 | `Last-Modified` de la descarga (o, con `REPUTATION_SNAPSHOT_DIR`, la fecha de modificación del fichero). **Una descarga sin `Last-Modified` se rechaza**: nunca se usa la hora de la descarga (decisión del 2026-11-27) |
| `etag` | `string \| null` | Para la siguiente descarga condicional (`If-None-Match`); un `304` conserva la instantánea y su `dataAsOf` |
| `version` | `string` | `<dataAsOf>/<sha256 del fichero, 12 hex>` |

**Ciclo de vida** de cada fuente en un proceso:

```text
not-loaded ──descarga válida──► loaded ──descarga válida──► loaded (nueva instantánea)
     │                            │
     └──fallo / rechazada──► not-loaded    └──fallo / rechazada──► loaded (se conserva la anterior)
```

Una instantánea cargada nunca se descarta por antigüedad: el núcleo la marca como desactualizada
(R4) y sigue dando sus coincidencias.

## Observación (`ReputationObservation`, del adaptador al núcleo)

`lookupReputation(keys: ReputationKeys[]) → Array<{ sourceId; state; … }>`:

- `state: 'loaded'`, con `dataAsOf`, `version` y, por cada clave consultada,
  `hit: boolean` y `category?`;
- `state: 'not-loaded'`.

El adaptador no decide nada más.

## Claves (`ReputationKeys`, núcleo)

Para un objetivo (la entrada o un salto): `url` (clave de URL, R5), `domains` (del host al dominio
registrable) y `isIp`.

## Resultado (`ReputationCheck`, respuesta)

| Campo | Tipo | Notas |
|---|---|---|
| `input` | `string` | La URL recibida |
| `finalUrl` | `string \| null` | Último salto alcanzado |
| `hops` | `Array<HopReputation>` | En orden; el primero es la entrada, salvo en un enlace encubierto que el catálogo resuelve (001 FR-037a, desde el 2026-12-08): entonces es la URL que el servidor pidió de verdad, p. ej. con el fragmento pasado a la ruta, y la entrada literal sigue en `input` |
| `chain` | `{ state: 'complete' \| 'incomplete'; reason?: MessageRef }` | Por qué se interrumpió (historia 2) |
| `sources` | `Array<SourceState>` | Una por fuente activa |
| `summary` | `MessageRef \| null` | `reputation.not-listed` si se consultó al menos una fuente y ningún salto está listado; si no, `null` |
| `findings` | `Array<Finding>` | Los mismos que recibe Security Analysis, con `tool: 'reputation'` |
| `scope` | `{ consulted: string[]; notConsulted: Array<{ sourceId; reason: MessageRef }> }` | FR-003, FR-004 |
| `catalogVersion` | `string` | FR-010 |
| `observedAt` | ISO 8601 | Hora de la comprobación |

`SourceState`: `sourceId`, `name`, `license`, `removal`, `dataAsOf`, `version` y
`stale: boolean`, o `reason` si no se consultó.

`HopReputation`: `url`, y por fuente `{ sourceId; state; match?; category?; originalCategory? }`:

- `state` = `listed` \| `not-listed` \| `not-consulted` \| `not-applicable`;
- `match` = `url` \| `domain`;
- `matchedDomain` cuando `match` es `domain`.

**Reglas**:

- Un salto bloqueado por la protección SSRF (destino interno, esquema, credenciales o puerto) no tiene
  entrada en `hops`. Uno que ya no resuelve (`inspect.blocked.unresolvable`) sí: no se conecta con nada,
  la búsqueda es local, y las páginas de phishing retiradas son justo las que dejan de resolver. El bloqueo aparece en
  `chain.reason`, con el código `inspect.blocked.*` de siempre.
- No existe ningún campo agregado del tipo `safe` o `verdict` (FR-004).
- Una fuente `not-consulted` nunca produce `not-listed` (FR-003).

## Cambios en entidades existentes

- **Revisión de seguridad** (002): `parts.reputation`; `FindingTool` y `scope.checked` admiten
  `'reputation'` (R7).
- **Cuota de uso**: bucket `reputation` (R10).
- **Entrada de historial** (007) y **fila de informe** (008): `tool: 'reputation'`, con las columnas
  de R10.
