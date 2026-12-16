# Contrato: API `/v1` 1.18.0 y códigos de mensaje

Versión MINOR (research R7). Ningún endpoint, campo ni forma cambia. Ninguna respuesta pierde nada
que tuviera.

## `packages/contracts/src/v1/explain.ts`

`SIGNAL_IDS` gana `wrapper-unreadable`. Su `severity` es siempre `info`.

## `packages/contracts/src/openapi.ts`

- `info.version`: `1.18.0`.
- La descripción añade: «La 1.18.0 añade, de forma compatible, el aviso `wrapper-unreadable` de
  Explain URL y sus códigos de mensaje, para un envoltorio de Proofpoint cuyo destino no se puede
  leer. Smart Cleaner, Explain URL y Smart Check leen sin red el destino de los enlaces de Proofpoint
  URL Defense; el resultado declara la versión del catálogo que lo sabe.»
- `packages/contracts/openapi.json` y `packages/sdk/src/generated/openapi.ts` se regeneran
  (`pnpm --filter @urlkit/sdk generate`).
- `specs/001-mvp-url-toolkit/contracts/openapi.yaml` añade el valor al enumerado de `Signal`, como
  hicieron la 012 y la 013, para el arnés de contrato.

## Códigos de mensaje nuevos (`packages/core/src/codes.ts`)

| Código | Dónde | Parámetros |
|---|---|---|
| `explain.part.wrapper-encoded` | Parte de Explain URL que lleva el destino codificado | `platform`, `destination`, `domain` |
| `explain.signal.wrapper-unreadable` | Aviso informativo de Explain URL | `platform` |
| `check.reason.wrapper-unreadable` | Condición de Smart Check (fila de `levels.json`) | `finding`, como toda condición que sale de un aviso (sin `platform`: ninguna condición la recibe, tampoco `check.reason.wrapper`) |
| `check.item.real-domain.unreadable` | Punto «sitio real» de Smart Check | `platform` |

`domain` es el dominio registrable del destino, en Unicode salvo que el destino tenga un aviso de
homógrafo o de escrituras mezcladas, como en el resto de Smart Check.

Textos en `packages/i18n/src/es.json`, `en.json` y `de.json`, con la prueba de mismas claves; la de
`check.*` impide «seguro», «fiable» y sus equivalentes. Las cuatro claves de `de` entran en
`specs/014-swiss-german-ui/validation/translation-review.md`.

Propuesta de texto en español:

- `explain.part.wrapper-encoded`: «{platform} lleva aquí, codificado, el destino real: {destination}
  (sitio: {domain}). Smart Cleaner lo extrae.»
- `explain.signal.wrapper-unreadable`: «Es un enlace de paso de {platform}, pero su destino no se
  puede leer: parece cortado o mal formado.»
- `check.reason.wrapper-unreadable`: «Es un enlace de paso que no deja leer a dónde lleva: parece
  cortado o mal formado.»
- `check.item.real-domain.unreadable`: «No se sabe a qué sitio lleva: el enlace de {platform} está
  cortado o mal formado.»

## Lo que no cambia

- `explain.part.param.wrapper-destination` sigue para los envoltorios con destino en claro.
- `SmartCheck.wrapped` sigue con sus tres campos obligatorios; es `null` cuando el destino no se lee.
- `/v1/check` con `follow: true` y `/v1/inspect` siguen el enlace tal como llegó.
- URL Diff no cambia (spec, Clarifications).
