# Contract: cambios en el registro de herramientas (010)

**Paquete**: `packages/core` | **Base**: [registro de la 002](../../002-v2-network-analysis/contracts/tool-registry.md)

La interfaz `ToolDefinition` no cambia. Se amplían dos tipos y las listas `sendTo`.

```ts
type ToolId =
  | 'clean' | 'parse' | 'inspect' | 'diff' | 'explain'          // MVP
  | 'headers' | 'metadata' | 'tls' | 'dns' | 'security'        // v2
  | 'reputation';                                             // 010, runsOn: 'server'

interface ToolContext {
  // … lo de la 002 …
  /** 010: what each active source holds for these keys. Never fetches; never interprets. */
  lookupReputation?: (keys: ReputationKeys[]) => ReputationObservation[] | { kind: 'disabled' };
}
```

`reputation.run` usa `fetchChain` (sin cuerpo, con los límites de Redirect Inspector) y
`lookupReputation`. `security.run` recibe `lookupReputation` en sus adaptadores y llama a la función
pura `checkReputation(chain, observations, catalog, observedAt)` sobre la cadena que ya tiene. **No**
vuelve a pasar por el registro ni por sus cuotas.

## Garantías

- `reputationKeys(url)` es pura y es la única forma de calcular las claves. El adaptador la usa al
  cargar las listas, y el núcleo, al consultar (research R5).
- Con la misma cadena, las mismas observaciones y el mismo `observedAt`, el resultado es siempre el
  mismo. El núcleo nunca lee el reloj.
- `lookupReputation` es síncrona y no hace red: si una fuente no está cargada, lo dice
  (`not-loaded`).
- Ningún resultado tiene un campo de veredicto.

## sendTo

| Herramienta | Envía a |
|---|---|
| reputation | inspect, security, explain, headers |
| inspect *(ampliada)* | lo que ya tenía + reputation |
| explain *(ampliada)* | lo que ya tenía + reputation |
| security *(ampliada)* | lo que ya tenía + reputation |
