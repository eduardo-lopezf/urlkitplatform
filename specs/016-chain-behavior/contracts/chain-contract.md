# Contrato: cadena de redirecciones

Cambios en el contrato público `/v1`, todos aditivos ([research R8](../research.md)). La frontera
interna adaptador → núcleo (`HopResponse`) no cambia.

## Público (`/v1`)

Una MINOR por etapa: la siguiente libre al implementar (1.20.0 y 1.21.0; la 1.22.0 de la etapa C no se
publica, porque la etapa se retiró el 2026-12-17). Cada una añade
a `info.description` una frase como las anteriores.

| Esquema | Campo | Etapa | Antes | Después |
|---|---|---|---|---|
| `RedirectChain` | `domains` | A | — | entero ≥ 1, obligatorio |
| `SmartCheck.destination` | `domains` | A | — | entero ≥ 1, obligatorio |
| `StopReason` (común) | — | B | `final`, `loop`, `max-hops`, `blocked`, `error`, `timeout`, `challenge`, `computed-redirect` | + `cookie-loop` |
| `Hop` | `flags` | C | `https-downgrade`, `domain-change` | + `shortener-like` |

`RedirectChain` es la respuesta de `/v1/inspect` y la cadena que llevan `/v1/headers`,
`/v1/metadata`, `/v1/security` y `/v1/reputation`; `StopReason` es común a todas ellas y a `/v1/check`.
Todos llegan también a los resultados de lotes e historial.

Las columnas del CSV de informes no cambian (`stop` recibe un valor nuevo, como en la 013), así que
`URLkit-Report-Format` no cambia.

### Códigos de mensaje nuevos

| Código | Parámetros | Etapa | Dónde | Qué dice (sentido; el texto vive en `packages/i18n`) |
|---|---|---|---|---|
| `inspect.cookie-loop` | — | B | `error` del último salto | El sitio redirige a sí mismo hasta que el navegador guarda una cookie; el analizador no guarda cookies, así que el destino no se ha visto |
| `check.reason.chain-cookie-loop` | — | B | Motivo de Smart Check | El sitio exige cookies para seguir, y sin ellas no se pudo ver a dónde lleva |
| `check.reason.shortener-like` | — | C | Motivo de Smart Check | Un salto de la cadena se comporta como un acortador: el enlace no mostraba su destino |

Ninguno contiene «seguro» ni «fiable» (011 SC-005). `check.reason.shortener-like` dice «se comporta
como», nunca «es» (FR-024).

### Textos de interfaz nuevos (no son contrato)

En `es`, `en` y `de` (014):

| Clave | Etapa | Texto en español |
|---|---|---|
| `ui.inspect.domains` | A | «Pasa por {count} sitios distintos.» |
| `ui.check.domains` | A | «El enlace pasó por {count} sitios distintos.» |
| `ui.inspect.stop.cookie-loop` | B | «Se detuvo: el sitio exige cookies y el analizador no las guarda, así que el destino no se ha visto.» |
| `ui.check.title.cookie-loop` | B | «El sitio exige cookies» |
| `ui.inspect.flag.shortener-like` | C | «Se comporta como un acortador» |

### Ejemplos

Etapa A, una cadena con tres dominios:

```json
{
  "input": "https://go.example.com/oferta",
  "hops": [
    { "index": 0, "url": "https://go.example.com/oferta", "status": 301, "type": "permanent",
      "location": "https://track.example.net/c/1", "durationMs": 70, "flags": ["domain-change"] },
    { "index": 1, "url": "https://track.example.net/c/1", "status": 302, "type": "temporary",
      "location": "https://www.example.org/", "durationMs": 90, "flags": ["domain-change"] },
    { "index": 2, "url": "https://www.example.org/", "status": 200, "type": "final",
      "location": null, "durationMs": 110, "flags": [] }
  ],
  "final": "https://www.example.org/",
  "stopReason": "final",
  "totalMs": 270,
  "domains": 3,
  "catalogVersion": "1.12.0"
}
```

Etapa B, bucle por cookie a la misma dirección:

```json
{
  "input": "https://shop.example.com/",
  "hops": [
    { "index": 0, "url": "https://shop.example.com/", "status": 302, "type": "temporary",
      "location": "https://shop.example.com/", "durationMs": 80, "flags": [],
      "error": { "code": "inspect.cookie-loop" } }
  ],
  "final": null,
  "stopReason": "cookie-loop",
  "totalMs": 80,
  "domains": 1,
  "catalogVersion": "1.13.0"
}
```

Etapa C, el primer salto de la cadena de la etapa A con la marca nueva:

```json
{ "index": 0, "url": "https://go.example.com/oferta", "status": 301, "type": "permanent",
  "location": "https://track.example.net/c/1", "durationMs": 70,
  "flags": ["domain-change", "shortener-like"] }
```
