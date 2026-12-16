# Contract: `POST /v1/check`

**Feature**: [spec.md](../spec.md) | **Modelo**: [data-model.md](../data-model.md)

Ampliación compatible de `/v1`: un endpoint nuevo y un valor nuevo de `ToolId`. El esquema normativo
es el de Zod en `packages/contracts/src/v1/check.ts`, del que se genera `openapi.json`. Este documento
no lo duplica: fija lo que el esquema tiene que cumplir.

## Petición

- **Autenticación**: `apiKey` opcional, como las demás herramientas. La sesión de la cuenta no vale
  (006).
- **Cuerpo**: `{ "url": string, "follow"?: boolean }` ([data-model.md](../data-model.md), Entrada).
- **`?lang=es|en`** opcional: añade `text` a cada `MessageRef`.
- **Cuota** (research R7), elegida tras validar:
  - `follow` ausente o `false` → grupo `local`;
  - `follow: true` → grupo `check`.
  - En los dos casos, con las cabeceras `RateLimit-*` de siempre.

## Respuestas

| Estado | Cuándo | Cuerpo |
|---|---|---|
| `200` | Fase 1 (`phase: 'local'`), o fase 2 terminada (`phase: 'full'`), aunque la cadena se haya detenido o la reputación no se haya podido consultar: eso lo expresa el `level` | `SmartCheck` |
| `400` | `url.invalid`, `url.too-long`; `url.unsupported-scheme` solo con `follow: true`; `check.follow-unavailable` en la entrega 1 | Error de siempre |
| `429` | Cuota agotada del grupo que corresponde | Error de cuota de siempre |

**`reputation.disabled` no da `503`** a diferencia de `/v1/reputation`. Con la reputación desactivada,
la fase 2 responde `200` con `reputation: null`, la condición `reputation-not-consulted` y, sin
señales rojas ni amarillas, el nivel `incomplete` (FR-037). Smart Check sigue siendo útil sin listas.

## Garantías

- **Determinismo**: el mismo `url`, la misma cadena observada, las mismas observaciones de reputación
  y la misma `catalogVersion` dan exactamente la misma respuesta (FR-030).
- **Fase 1 sin red**: con `follow` ausente o `false`, la API no hace ninguna petición saliente.
- **Fase 2 incluye la fase 1**: con `follow: true`, todas las condiciones de la fase 1 siguen en
  `reasons` e `info`.
- **Niveles**: `pending` solo con `phase: 'local'`; `incomplete` y `no-signals` solo con `phase:
  'full'`; `disclaimer` presente si y solo si `level` es `no-signals`.
- **Última dirección** (1.13.0): con `phase: 'full'`, `destination.last` es la última dirección de la
  cadena, haya llegado o no, y `lastDomain` su dominio registrable. Cuando la cadena llega, `last`
  es igual a `final` (FR-027a).
- **Dirección final limpia** (1.19.0): `destination.cleaned` es la dirección final sin datos de
  seguimiento, con el catálogo en modo `safe`, o `null` si la cadena no llegó o no había nada que
  quitar (FR-045).
- **Sin veredicto**: ningún campo ni código dice «seguro». La prueba de SC-005 recorre los textos.
- **Privacidad**: ni la URL, ni la cadena, ni el resultado se guardan o se registran. Las trazas
  llevan como mucho el dominio registrable. Las fuentes de reputación no reciben nada (010, FR-020).

## Ejemplo de fase 1 (abreviado)

```json
{
  "input": "https://paypal.com@pagos-seguros.example/verify?utm_source=sms",
  "phase": "local",
  "level": "red",
  "reasons": [
    { "id": "userinfo-deception", "effect": "red", "item": "deception", "tool": "explain",
      "where": "link",
      "reason": { "code": "check.reason.userinfo-deception",
                  "params": { "shown": "paypal.com", "real": "pagos-seguros.example",
                              "finding": "explain.signal.userinfo-deception" } } }
  ],
  "info": [],
  "items": [
    { "id": "real-domain", "state": "ok", "message": { "code": "check.item.real-domain.ok", "params": { "domain": "pagos-seguros.example" } } },
    { "id": "deception", "state": "problem", "message": { "code": "check.item.deception.problem" } },
    { "id": "tracking", "state": "warn", "message": { "code": "check.item.tracking.warn", "params": { "count": 1 } } },
    { "id": "hidden-destination", "state": "ok", "message": { "code": "check.item.hidden-destination.ok" } },
    { "id": "destination", "state": "not-checked", "message": { "code": "check.item.destination.not-checked" } },
    { "id": "encryption", "state": "not-checked", "message": { "code": "check.item.encryption.not-checked" } },
    { "id": "reputation", "state": "not-checked", "message": { "code": "check.item.reputation.not-checked" } }
  ],
  "realDomain": "pagos-seguros.example",
  "apparentDomain": "paypal.com",
  "tracking": { "removed": 1, "platforms": ["generic"], "cleaned": "https://paypal.com@pagos-seguros.example/verify" },
  "wrapped": null,
  "destination": null,
  "reputation": null,
  "recommendations": [
    { "tool": "explain", "reason": { "code": "check.recommend.explain" } },
    { "tool": "clean", "reason": { "code": "check.recommend.clean" } },
    { "tool": "security", "reason": { "code": "check.recommend.security" } }
  ],
  "advice": [{ "code": "check.advice.red.1" }, { "code": "check.advice.red.2" }, { "code": "check.advice.red.3" }],
  "disclaimer": null,
  "catalogVersion": "1.6.0"
}
```

El punto `tracking` queda en `warn` porque hay seguimiento que quitar, pero el seguimiento no
cambia el nivel (FR-012).

## Códigos nuevos (contrato público, Principio X)

Todos con su texto en es y en ([research R6](../research.md)):

- `check.level.{red,yellow,pending,incomplete,no-signals}`
- `check.reason.<id>`, uno por fila de `levels.json`
- `check.item.<id>.{ok,warn,problem,not-checked}` para los siete puntos, y
  `check.item.real-domain.wrapped` (research R11)
- `check.recommend.{clean,inspect,explain,reputation,security,diff}`
- `check.advice.<level>.<n>`
- `check.disclaimer.no-signals`
- `check.no-links` (solo en la web: la API siempre recibe un enlace)
- `check.follow-unavailable` (entrega 1; deja de emitirse en la entrega 2 y se conserva como código
  publicado)

## SDK (004)

`check({ url, follow })` en `packages/sdk`, con los tipos regenerados desde `openapi.json`. La prueba
contra la API real va en `apps/api/tests/sdk/`, como las demás.
