# Contract: cambios en el registro de herramientas (011)

**Paquete**: `packages/core` | **Base**: [registro de la 010](../../010-url-reputation/contracts/tool-registry.md)

La interfaz `ToolDefinition` no cambia. Se amplían `ToolId`, `RuleCatalog` y las listas `sendTo`, y
aparece un tipo derivado.

```ts
type ToolId =
  | 'clean' | 'parse' | 'inspect' | 'diff' | 'explain'          // MVP
  | 'headers' | 'metadata' | 'tls' | 'dns' | 'security'        // v2
  | 'reputation'                                              // 010
  | 'check';                                                  // 011, runsOn: 'client' (research R1)

/** 011 (research R8): the tools batches, history and reports accept. */
type StorableToolId = Exclude<ToolId, 'check'>;

interface RuleCatalog {
  // … lo de antes …
  /** 011: level table and shared platforms (contracts/levels-catalog.md). */
  check?: { levels: LevelRule[]; sharedPlatforms: SharedPlatform[] };
}
```

## `checkTool`

- `run({ url, follow }, ctx)`:
  - Necesita siempre `ctx.catalog` con `check`.
  - Con `follow` ausente o `false`, ignora los adaptadores de red y devuelve la fase 1. Es pura y
    síncrona en la práctica (devuelve `Result`, no una promesa), así que la web la usa como usa
    `explainTool`.
  - Con `follow: true`, exige `ctx.fetchChain` y acepta `ctx.lookupReputation`. Sin
    `lookupReputation`, o si esta responde `disabled`, la reputación cuenta como no consultada.
- Funciones puras exportadas para la web y las pruebas:
  - `extractLinks(text)` (research R3);
  - `checkLocal(url, catalog)`;
  - `checkLevel(conditions, phase)`.
- `sendTo: ['clean', 'explain', 'inspect', 'reputation', 'security', 'diff']`. Son las «Enviar a» de
  001 FR-004; las recomendaciones del resultado son un subconjunto ordenado.
- `share`: la entrada en el fragmento (`u=` y nada más). `follow` **nunca** viaja en un enlace
  compartible: quien lo abre ve la fase 1 y decide si pulsa el botón (FR-020).

## Garantías

- La fase 1 no llama a ningún adaptador, ni siquiera si el contexto los trae (SC-004).
- Con las mismas entradas, observaciones y catálogo, el resultado es idéntico. El núcleo nunca lee el
  reloj; `observedAt`, si aparece, viene de la reputación (010).
- `check` no decide nada que pertenezca a otra herramienta: las señales, la limpieza, la cadena y la
  reputación son las de sus funciones puras, sin copias.

## Adaptador (`apps/api/src/tools/invoke.ts`)

```ts
check: (input, d) =>
  checkTool.run(input, {
    catalog: d.catalog,
    ...(input.follow
      ? { fetchChain: d.chainFetcher(), lookupReputation: d.reputation.lookup }
      : {}),
  }),
```

`bucketOf` sigue tipada con `StorableToolId`, porque solo la usan los lotes. La ruta `/v1/check` elige
`local` o `check` por sí misma (research R7).

## sendTo de las demás

No cambia. Ninguna herramienta envía a `check`: Smart Check es la puerta de entrada, no un destino.
