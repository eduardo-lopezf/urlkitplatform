# Contrato: cadena de redirecciones

Cambios en el contrato público `/v1` y en la frontera interna adaptador → núcleo. Todos aditivos
([research R6](../research.md)).

## Público (`/v1`)

Versión: la siguiente MINOR libre al implementar (hoy, 1.14.0). `info.description` añade una frase
como las anteriores: «La 1.14.0 añade, de forma compatible, el tipo de salto `refresh-header` y los
motivos de fin `challenge` y `computed-redirect`, con sus códigos de mensaje».

| Esquema | Campo | Antes | Después |
|---|---|---|---|
| `Hop` | `type` | `permanent`, `temporary`, `meta-refresh`, `javascript`, `interstitial`, `final` | + `refresh-header` |
| `StopReason` (común) | — | `final`, `loop`, `max-hops`, `blocked`, `error`, `timeout` | + `challenge`, `computed-redirect` |

`StopReason` es el esquema común, así que el cambio llega a todas las respuestas que lo usan:
`/v1/inspect`, `/v1/headers`, `/v1/metadata`, `/v1/security`, `/v1/reputation`, `/v1/check` y los
resultados de lotes e historial. Las columnas del CSV de informes no cambian (`stop` recibe valores
nuevos), así que `URLkit-Report-Format` no cambia.

### Códigos de mensaje nuevos

| Código | Parámetros | Dónde | Qué dice (sentido; el texto vive en `packages/i18n`) |
|---|---|---|---|
| `inspect.challenge` | `provider` | `error` del último salto | La página pide una verificación anti-robots de {provider}; no se intenta superar, y el destino no se ha visto |
| `inspect.computed-redirect` | — | `error` del último salto | La página redirige con un script cuyo destino solo se conoce ejecutándolo; no se ejecuta, y el destino no se ha visto |
| `check.reason.chain-challenge` | — | Motivo de Smart Check | Una verificación anti-robots no dejó ver a dónde lleva. Sin parámetros, como los demás `check.reason.chain-*`: el dominio lo pone el bloque de la última dirección (011 FR-027a) |
| `check.reason.chain-computed-redirect` | — | Motivo de Smart Check | La página redirige de una forma que solo se ve ejecutándola |

Ninguno contiene «seguro» ni «fiable» (011 SC-005).

### Textos de interfaz nuevos (no son contrato)

`ui.inspect.type.refresh-header` («Redirección por cabecera Refresh»),
`ui.inspect.stop.challenge`, `ui.inspect.stop.computed-redirect`, `ui.check.title.challenge` y
`ui.check.title.computed-redirect`.

### Ejemplos

Verificación al final:

```json
{
  "input": "https://bit.ly/3xAmPlE",
  "hops": [
    { "index": 0, "url": "https://bit.ly/3xAmPlE", "status": 301, "type": "permanent",
      "location": "https://example.net/acceso", "durationMs": 80, "flags": ["domain-change"] },
    { "index": 1, "url": "https://example.net/acceso", "status": 403, "type": "final",
      "location": null, "durationMs": 120, "flags": [],
      "error": { "code": "inspect.challenge", "params": { "provider": "Cloudflare" } },
      "rule": "challenge.cloudflare" }
  ],
  "final": null,
  "stopReason": "challenge",
  "totalMs": 200,
  "catalogVersion": "1.8.0"
}
```

Cabecera `Refresh`:

```json
{ "index": 0, "url": "https://example.com/", "status": 200, "type": "refresh-header",
  "location": "https://example.net/", "durationMs": 60, "flags": ["domain-change"] }
```

## Interno: `HopResponse`

`packages/core/src/tools/inspect/types.ts`. La variante `response` gana:

```ts
/** Response headers as received: order, casing and repetitions (research R4). */
headers: Array<[string, string]>;
```

`apps/api/src/inspect/fetch-hop.ts` lo rellena con `res.rawHeaders`, que ya tiene. Los dobles de
prueba de `fetchHop` lo rellenan con `[]` salvo en los casos que lo usan.
