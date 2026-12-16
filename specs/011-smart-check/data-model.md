# Data Model: Smart Check (011)

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Fecha**: 2026-12-10

**Smart Check no persiste nada.** No tiene tablas, migraciones ni caché. Sus únicos datos duraderos son
los dos ficheros nuevos del catálogo de reglas, que son datos versionados del producto y no de las
personas. Todo lo demás vive en la petición o en la página.

## Entidades

### Entrada (`CheckInput`)

Lo que recibe la herramienta.

| Campo | Tipo | Reglas |
|---|---|---|
| `url` | string | Un enlace ya elegido, con el límite de entrada de todas las herramientas (`MAX_INPUT_LENGTH`, 32 000 caracteres; `url.too-long`). Debe ser `http` o `https` para `follow: true` (`url.unsupported-scheme`). En la fase 1 se admite cualquier esquema, para poder detectar `javascript:` y `data:` |
| `follow` | boolean | Opcional, `false` por defecto. `true` pide la fase 2. En la entrega 1, `true` da `400 check.follow-unavailable` |

El texto pegado **no** forma parte de la entrada de la herramienta. Lo trata en la página
`extractLinks()` (R3), que solo entrega el enlace elegido (FR-052). La API recibe siempre un único
enlace.

### Enlaces extraídos (`ExtractedLinks`)

El resultado de `extractLinks(text)`, que el núcleo exporta pero que no viaja por la API.

| Variante | Campos | Cuándo |
|---|---|---|
| `none` | — | El texto no contiene enlaces (`check.no-links`) |
| `one` | `link: Link` | Un enlace |
| `pair` | `a: string`, `b: string` | Exactamente dos URLs y nada más: se recomienda URL Diff (FR-002) |
| `many` | `links: Link[]`, `truncated: boolean` | Varios enlaces dentro de un texto; como mucho 20 |

`Link = { url: string; schemeAssumed: boolean }`. `schemeAssumed` es `true` cuando se antepuso
`https://` a un `www.`.

### Condición (`CheckCondition`)

Un hecho observado que la tabla de niveles conoce: un código de hallazgo existente
(`explain.signal.*`), una condición propia de la fase 1 (acortador, envoltorio, seguimiento), una
de la cadena (`final-http`, `tls-invalid`…) o un estado de la reputación. Se deriva de forma determinista de la fase 1
y, si la hay, de la fase 2.

| Campo | Tipo | Notas |
|---|---|---|
| `id` | string | Identificador de la fila de `levels.json` |
| `effect` | `'red' \| 'yellow' \| 'incomplete' \| 'info'` | Copiado de la tabla |
| `reason` | `MessageRef` | `check.reason.<id>` con sus parámetros; `finding` lleva el código técnico original |
| `item` | `CheckItemId` | El punto de la lista breve al que afecta |
| `tool` | `ToolId \| null` | Herramienta recomendada |
| `where` | `'link' \| 'destination'` | Si la condición está en el enlace pegado o en el destino de su enlace de paso (FR-015, research R11) |

### Fila de la tabla de niveles (`LevelRule`, en `levels.json`)

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | string | Estable. Cambiarlo es MAJOR |
| `when` | `{ finding: string } \| { local: 'shortener' \| 'wrapper' \| 'tracking' } \| { chain: ChainCondition } \| { reputation: 'url' \| 'domain' \| 'domain-shared' \| 'not-consulted' }` | Qué la activa. `finding` es siempre un código publicado de `CODES` |
| `effect` | `'red' \| 'yellow' \| 'incomplete' \| 'info'` | Cambiarlo es MAJOR (FR-031) |
| `item` | `CheckItemId` | — |
| `tool` | `ToolId \| null` | Cambiarla es MINOR (solo cambia una recomendación) |
| `phase` | `1 \| 2` | En qué fase puede activarse |

`ChainCondition` = `final-http`, `https-downgrade`, `tls-invalid`, `blocked`, `loop`, `max-hops`,
`timeout`, `network`, `unresolvable`.

La tabla inicial está en [levels-catalog.md](./contracts/levels-catalog.md).

### Plataforma compartida (`SharedPlatform`, en `shared-platforms.json`)

| Campo | Tipo | Reglas |
|---|---|---|
| `domain` | string | Dominio registrable en ASCII, en minúsculas. No puede ser un sufijo público de la PSL |
| `reason` | string | Por qué es compartida (qué publican allí terceros) |

Añadir una es MINOR; retirarla es MAJOR (FR-038).

### Punto de la lista breve (`CheckItem`)

| Campo | Tipo | Notas |
|---|---|---|
| `id` | `CheckItemId` | `real-domain`, `deception`, `tracking`, `hidden-destination`, `destination`, `encryption`, `reputation` |
| `state` | `'ok' \| 'warn' \| 'problem' \| 'not-checked'` | `problem` si alguna condición del punto es roja; `warn` si es amarilla; `not-checked` en la fase 1 para los puntos que solo comprueba la fase 2 (FR-040), cuando todas las condiciones del punto son incompletas, y para `encryption` cuando la cadena no llegó a ninguna página (corrección del 2026-12-11, entrega 2: «incompleto» no es un aviso sobre el enlace, FR-037) |
| `message` | `MessageRef` | `check.item.<id>.<state>` con parámetros (por ejemplo, el número de parámetros de seguimiento) |

`real-domain` nunca es `problem`: el dominio real es un dato, y el engaño va en `deception`.

### Resultado (`SmartCheck`)

La respuesta 200 de `POST /v1/check` y lo que pinta `CheckResult.vue`.

| Campo | Tipo | Notas |
|---|---|---|
| `input` | string | El enlace comprobado |
| `phase` | `'local' \| 'full'` | `full` solo con `follow: true` |
| `level` | `'red' \| 'yellow' \| 'pending' \| 'incomplete' \| 'no-signals'` | Calculado según R5. `pending` solo con `local`; `incomplete` y `no-signals` solo con `full` |
| `reasons` | `CheckCondition[]` | Todas las condiciones rojas, amarillas e incompletas, en orden de efecto (FR-035) |
| `info` | `CheckCondition[]` | Las informativas (puerto inusual, URL anidada, acortador…) |
| `items` | `CheckItem[]` | Siempre los siete, en orden fijo |
| `realDomain` | string \| null | Dominio registrable en Unicode (el del destino, si `wrapped` no es `null`; FR-011, research R11); `null` para una IP o un esquema sin host |
| `apparentDomain` | string \| null | Lo que aparenta el enlace cuando difiere del real (texto antes de `@`, por ejemplo); el del destino, si `wrapped` no es `null` |
| `tracking` | `{ removed: number; platforms: string[]; cleaned: string } \| null` | De Smart Cleaner en modo `safe`; `null` si no hay nada que quitar |
| `wrapped` | `{ destination: string; domain: string \| null; platform: string } \| null` | Destino que lleva un envoltorio del catálogo, sin red (FR-013); `null` si no lo es |
| `destination` | `{ final: string \| null; finalDomain: string \| null; last: string; lastDomain: string \| null; cleaned: string \| null; hops: number; stopReason: StopReason } \| null` | Solo con `full`. `last` es la última dirección de la cadena, haya llegado o no, y `lastDomain` su dominio registrable (FR-027a). `cleaned` es la dirección final sin datos de seguimiento (catálogo, modo `safe`), o `null` si no llegó o no había nada que quitar (FR-045) |
| `reputation` | `ReputationCheck \| null` | Solo con `full`: el resultado de `reputationOfChain` (010) sobre la misma cadena, con su esquema sin cambios (`scope`, `sources`, `hops`, `findings`). `null` si la reputación está desactivada |
| `recommendations` | `Array<{ tool: ToolId; reason: MessageRef }>` | Como mucho tres, más `security` siempre al final (FR-041) |
| `advice` | `MessageRef[]` | `check.advice.<level>.*` (FR-043) |
| `disclaimer` | `MessageRef \| null` | `check.disclaimer.no-signals`, siempre presente con `no-signals` y solo entonces |
| `catalogVersion` | string | Versión del catálogo aplicada, la de las tablas incluidas (FR-031) |

No hay campo de veredicto distinto de `level`, y ningún valor de `level` significa «seguro».

## Transiciones de nivel en la página

```text
                    pegar / escribir (fase 1, local)
 (vacío) ──────────────────────────────────────────► red | yellow | pending
                                                          │
                          pulsar «Comprobar el enlace»     │ (fase 2, API)
                                                          ▼
                                   red | yellow | incomplete | no-signals
```

- La fase 2 nunca baja el nivel de la fase 1: una condición roja de la fase 1 sigue en la respuesta
  completa, porque la fase 2 incluye la fase 1.
- Si la fase 2 falla (límite, API caída), la página conserva el resultado de la fase 1 y muestra el
  error junto al botón (FR-027).
- Cambiar el texto pegado descarta el resultado de la fase 2.

## Relaciones con lo existente

- **Explain URL** (001): las condiciones `explain.signal.*` salen de las mismas señales.
- **Smart Cleaner** (001): `tracking` es su resultado en modo `safe`.
- **Redirect Inspector** (001) y **URL Reputation** (010): `destination` y `reputation` salen de la
  misma cadena y de `reputationOfChain`.
- **Cuota** (001, 003): grupo `local` para la fase 1 y `check` para la fase 2 (R7).
- **Lotes, historial e informes** (005, 007, 008): no ven Smart Check (`StorableToolId`, R8).
