# Contract: tabla de niveles y plataformas compartidas (catálogo 1.6.0)

**Feature**: [spec.md](../spec.md) | **Research**: [R5](../research.md)

Dos ficheros nuevos en `packages/rules/data/check/`, cada uno con su JSON Schema en
`packages/rules/schema/` y validado en CI, como el resto del catálogo. El catálogo pasa de 1.5.0 a
**1.6.0** (MINOR: solo añade datos) y actualiza `catalog.lock.json`. El núcleo los recibe inyectados
en `RuleCatalog.check`; no importa `packages/rules` (regla 2).

## `levels.json`

```json
{
  "source": "Tabla de niveles de Smart Check (011, research R5). Solo afecta a Smart Check.",
  "reviewed": "2026-12-10",
  "rules": [ { "id": "…", "when": { … }, "effect": "red", "item": "deception", "tool": "explain", "phase": 1 } ]
}
```

Versionado (FR-031): añadir una fila es MINOR. Cambiar su `effect`, su `id` o lo que la activa
(`when`) es MAJOR. Cambiar `tool` es MINOR. Cada fila nueva añade al menos un caso al conjunto de
referencia (research R10).

### Tabla inicial

Sale de las Clarifications del 2026-12-10.

| `id` | Activa (`when`) | Fase | Efecto | Punto | Herramienta |
|---|---|---|---|---|---|
| `dangerous-scheme` | `explain.signal.dangerous-scheme` | 1 | red | deception | explain |
| `homograph` | `explain.signal.homograph` | 1 | red | deception | explain |
| `mixed-scripts` | `explain.signal.mixed-scripts` | 1 | red | deception | explain |
| `userinfo-deception` | `explain.signal.userinfo-deception` | 1 | red | deception | explain |
| `ip-host` | `explain.signal.ip-host` | 1 | yellow | deception | explain |
| `excessive-encoding` | `explain.signal.excessive-encoding` | 1 | yellow | deception | explain |
| `double-encoding` | `explain.signal.double-encoding` | 1 | yellow | deception | explain |
| `abuse-tld` | `explain.signal.abuse-tld` | 1 | yellow | deception | explain |
| `unusual-port` | `explain.signal.unusual-port` | 1 | info | deception | explain |
| `nested-url` | `explain.signal.nested-url` | 1 | info | hidden-destination | inspect |
| `shortener` | local `shortener` | 1 | info | hidden-destination | inspect |
| `wrapper` | local `wrapper` | 1 | info | hidden-destination | inspect |
| `cloaked-link` | `explain.signal.cloaked-link` | 1 | info | hidden-destination | inspect |
| `tracking` | local `tracking` | 1 | info | tracking | clean |
| `listed-url` | reputación `url` | 2 | red | reputation | reputation |
| `listed-domain` | reputación `domain` (dominio fuera de la lista compartida) | 2 | red | reputation | reputation |
| `listed-domain-shared` | reputación `domain-shared` | 2 | yellow | reputation | reputation |
| `reputation-not-consulted` | reputación `not-consulted` (desactivada o ninguna fuente `loaded`) | 2 | incomplete | reputation | — |
| `final-http` | cadena `final-http` | 2 | yellow | encryption | inspect |
| `https-downgrade` | cadena `https-downgrade` | 2 | yellow | encryption | inspect |
| `tls-invalid` | cadena `tls-invalid` (`inspect.tls`) | 2 | yellow | encryption | inspect |
| `chain-blocked` | cadena `blocked` (`inspect.blocked.*` salvo `unresolvable`) | 2 | yellow | destination | inspect |
| `chain-loop` | cadena `loop` | 2 | yellow | destination | inspect |
| `chain-max-hops` | cadena `max-hops` | 2 | yellow | destination | inspect |
| `chain-timeout` | cadena `timeout` | 2 | incomplete | destination | inspect |
| `chain-network` | cadena `network` | 2 | incomplete | destination | inspect |
| `chain-unresolvable` | cadena `unresolvable` | 2 | incomplete | destination | inspect |

Notas:

- Las filas de la fase 1 se aplican al enlace pegado y, si es un enlace de paso del catálogo, a su
  destino (`where: 'destination'`), salvo `wrapper`, que solo se aplica al enlace (FR-015, research R11).
- `{ local }` son condiciones propias de la fase 1, no hallazgos de otras herramientas, y por eso no
  son códigos: el acortador sale de `shorteners` del catálogo (`inspect/shorteners.json`, research R12), el envoltorio de las reglas `wrappers` (con su
  destino en `wrapped`, FR-013) y el seguimiento de la limpieza `safe`. Un `{ finding }` es siempre un
  código publicado.
- La redirección a otro dominio (`domain-change`) **no** está en la tabla (spec, Assumptions): se
  muestra en `destination` («Te lleva a…») y no cambia el nivel.
- Con la cadena detenida en `inspect.tls`, la reputación se busca igual sobre los saltos alcanzados
  (010).

### Recomendaciones (FR-041)

Se recogen las herramientas de las condiciones activas en orden de efecto (rojo, amarillo, incompleto,
informativo), sin repetir, y se toman las tres primeras. `security` se añade siempre al final como
«análisis completo». Si la entrada era un `pair` (dos URLs), la web recomienda `diff` y no ejecuta
la comprobación.

## `shared-platforms.json`

```json
{
  "source": "Plataformas donde terceros publican páginas bajo un único dominio registrable (011, FR-038).",
  "reviewed": "2026-12-10",
  "platforms": [ { "domain": "example-forms.test", "reason": "Formularios publicados por cualquiera" } ]
}
```

- `domain`: el dominio registrable en ASCII y en minúsculas. El esquema rechaza un sufijo público y
  un dominio repetido.
- Versionado: añadir es MINOR; retirar es MAJOR.
- Una prueba del catálogo comprueba que ninguna entrada está en la sección privada de la PSL que usa
  el núcleo. Si lo está, sobra, porque allí cada usuario es ya un dominio registrable aparte.
- El contenido inicial se cierra en la entrega 2 y se registra en `validation/shared-platforms.md`
  ([research R5](../research.md)).
