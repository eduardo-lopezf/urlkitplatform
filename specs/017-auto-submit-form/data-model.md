# Data Model: El formulario que se envía al cargar

Sin tablas ni migraciones. Todo son tipos del núcleo y del contrato que ya existen, con un valor o un
campo más. Los resultados guardados antes de esta spec no cambian (spec, Edge Cases).

## Cadena de redirecciones (`RedirectChain`, `packages/core/src/tools/inspect/types.ts`)

| Elemento | Cambio | Regla |
|---|---|---|
| `StopReason` | + `form-submit` | La última página envía un formulario al cargar. `final` es `null` |
| `HopType` | + `form-submit` | Solo en el último salto de una cadena con `stopReason: "form-submit"` |
| `Hop.method` | + opcional, `'GET' \| 'POST'` | Solo en un salto `form-submit` con formulario identificado ([R4](./research.md)) |
| `Hop.location` | sin cambio de tipo | En un salto `form-submit`: la dirección del formulario resuelta ([R4](./research.md)), o `null` si no se puede saber cuál se envía (FR-013) o si su esquema no es `http`/`https` |
| `Hop.flags` | sin cambio | Se calculan entre la página y la dirección del formulario, como en cualquier salto con `location` |
| `Hop.error` | sin cambio de tipo | `{ code: 'inspect.form-submit', params: { method } }`, o sin `params` si no hay formulario identificado; `{ code: 'inspect.blocked.scheme' }` si el `action` tiene otro esquema |
| `domains` | sin cambio | Cuenta los saltos alcanzados; la dirección del formulario no se alcanzó y no cuenta |

**Transición**: una respuesta `2xx` sin `Location` ni regla de enlace encubierto, cuya página envía un
formulario al cargar ([R2](./research.md)) antes de cualquier asignación a `location` del script, y
sin una cabecera `Refresh` o `meta refresh` que corra antes que el envío ([R3](./research.md)) → el
salto pasa a `form-submit` y la cadena termina con `form-submit`. Nunca se pide la dirección del
formulario.

## Detección (`packages/core/src/tools/inspect/form.ts`, nuevo)

`detectAutoSubmit(pageUrl: string, html: string | null): AutoSubmit | null`

```ts
type AutoSubmit = (
  | { kind: 'form'; method: 'GET' | 'POST'; action: string | null } // action null: otro esquema
  | { kind: 'unknown' } // se envía, pero no se sabe qué formulario (FR-013)
) & {
  index: number; // posición del envío en el JavaScript de la página, para compararla con `location`
  delay: number | null; // segundos: 0 sin temporizador; null si el temporizador no tiene retraso literal
};
```

- Devuelve `null` si no hay envío al cargar, si el formulario identificado tiene un `target` que no
  navega la página o si su `method` es `dialog` ([R4](./research.md)).
- Pura: sin red, sin reloj, sin textos. Nunca lee campos ([R6](./research.md)).

## URL Reputation (`packages/core/src/tools/reputation/index.ts`)

| Elemento | Cambio |
|---|---|
| Direcciones buscadas | + el `location` del último salto si la cadena termina en `form-submit` y es `http`/`https` ([R7](./research.md)) |
| `ReputationCheck.hops` | lo incluye al final, como un salto más |
| `ReputationCheck.chain` | sin cambio: `incomplete` con `stopReason: "form-submit"` |

## Smart Check (`packages/core/src/tools/check/`)

| Elemento | Cambio | Regla |
|---|---|---|
| `ChainCondition` | + `form-submit` | `chainConditions` la añade cuando `stopReason` es `form-submit` |
| `destination.formAction` | + opcional, `string \| null` | Solo con `form-submit`: el `location` del último salto |
| `destination.formDomain` | + opcional, `string \| null` | Solo con `form-submit`: su dominio registrable, como `lastDomain` |

## Security Analysis (`packages/core/src/tools/security/index.ts`)

`form-submit` se suma a los motivos que dejan la parte de redirecciones como `incomplete`
(`challenge`, `computed-redirect`, `cookie-loop`), y las cabeceras y los metadatos no se analizan
como los del destino (FR-023). HTTP Headers y Metadata ya solo analizan la respuesta final cuando
`stopReason` es `final`, así que no cambian.

## Catálogo (`packages/rules`)

| Elemento | Cambio |
|---|---|
| `data/check/levels.json` | + la fila `chain-form-submit` ([contracts/catalog-data.md](./contracts/catalog-data.md)) |
| `schema/criteria.schema.json` | + `form-submit` en los valores de `when.chain` |
| `package.json` y `catalog.lock.json` | 1.13.0 → 1.14.0 ([R8](./research.md)) |
