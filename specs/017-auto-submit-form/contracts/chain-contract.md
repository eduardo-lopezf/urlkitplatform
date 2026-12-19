# Contrato: cadena de redirecciones y Smart Check

Cambios en el contrato público `/v1`, todos aditivos ([research R5 y R8](../research.md)). La frontera
interna adaptador → núcleo (`HopResponse`) no cambia.

## Público (`/v1`)

Versión **1.22.0**. Añade a `info.description` una frase como las anteriores: «La 1.22.0 añade, de
forma compatible, el motivo de fin y el tipo de salto `form-submit`, el campo `method` del salto y
`formAction` y `formDomain` al destino de Smart Check: la página envía un formulario al cargar, y el
analizador no lo envía, así que el destino no se ha visto.»

| Esquema | Campo | Antes | Después |
|---|---|---|---|
| `StopReason` (común) | — | `final`, `loop`, `max-hops`, `blocked`, `error`, `timeout`, `challenge`, `computed-redirect`, `cookie-loop` | + `form-submit` |
| `Hop` | `type` | `permanent`, `temporary`, `meta-refresh`, `refresh-header`, `javascript`, `interstitial`, `final` | + `form-submit` |
| `Hop` | `method` | — | opcional, `GET` \| `POST`; solo en los saltos `form-submit` |
| `SmartCheck.destination` | `formAction` | — | opcional, cadena o `null`; solo si la cadena termina en `form-submit` |
| `SmartCheck.destination` | `formDomain` | — | opcional, cadena o `null`; ídem |

`RedirectChain` es la respuesta de `/v1/inspect` y la cadena que llevan `/v1/headers`,
`/v1/metadata`, `/v1/security` y `/v1/reputation`; `StopReason` es común a todas ellas y a `/v1/check`.
Todos llegan también a los resultados de lotes e historial. Los `openapi.yaml` de `specs/001` y
`specs/002` se amplían igual, porque el arnés de contrato valida contra ellos (013, 016).

Las columnas del CSV de informes no cambian (`stop` recibe un valor nuevo, como en la 013 y la 016), así
que `URLkit-Report-Format` no cambia.

### Códigos de mensaje nuevos

| Código | Parámetros | Dónde | Qué dice (sentido; el texto vive en `packages/i18n`) |
|---|---|---|---|
| `inspect.form-submit` | `method` (opcional) | `error` del último salto | La página envía un formulario al cargar; el analizador no envía formularios, así que el destino no se ha visto |
| `check.reason.chain-form-submit` | — | Motivo de Smart Check | La página envía un formulario en cuanto se abre, y sin enviarlo no se pudo ver a dónde lleva |

Ninguno contiene «seguro» ni «fiable» (011 SC-005).

### Textos de interfaz nuevos (no son contrato)

En `es`, `en` y `de` (014):

| Clave | Texto en español |
|---|---|
| `ui.inspect.type.form-submit` | «Envío de formulario (detectado, no enviado)» |
| `ui.inspect.stop.form-submit` | «Se detuvo: la página envía un formulario al cargar y el analizador no envía formularios, así que el destino no se ha visto.» |
| `ui.check.title.form-submit` | «La página envía un formulario al abrirse» |
| `ui.check.formDomain` | «Enviaría lo que haya en el formulario a {domain}.» |

### Ejemplos

Redirect Inspector, una página que envía un formulario a otro dominio:

```json
{
  "input": "https://example.com/aviso",
  "hops": [
    { "index": 0, "url": "https://example.com/aviso", "status": 200, "type": "form-submit",
      "method": "POST", "location": "https://example.net/recoger", "durationMs": 120,
      "flags": ["domain-change"],
      "error": { "code": "inspect.form-submit", "params": { "method": "POST" } } }
  ],
  "final": null,
  "stopReason": "form-submit",
  "totalMs": 120,
  "domains": 1,
  "catalogVersion": "1.14.0"
}
```

Smart Check, el mismo enlace (solo lo que cambia en `destination`):

```json
{
  "level": "incomplete",
  "destination": {
    "last": "https://example.com/aviso",
    "lastDomain": "example.com",
    "formAction": "https://example.net/recoger",
    "formDomain": "example.net"
  }
}
```

Un envío cuyo formulario no se puede identificar: el salto lleva `location: null`, sin `method`, y
`error: { "code": "inspect.form-submit" }`; Smart Check, `formAction: null` y `formDomain: null`.
