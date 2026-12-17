# Quickstart de Smart Check ejecutado (011/T048)

**Fecha**: 2026-12-11, en local. **Guía**: [quickstart.md](../quickstart.md).

**Entorno**: API con la configuración `api-reputation` de `.claude/launch.json` (listas de prueba de
`apps/api/tests/fixtures/reputation/`), que arrancó en el 8788 porque el 8787 lo ocupaba el
contenedor de Docker; web con `web-reputation`, que apunta al 8788. Navegador del panel de la app.

## Entrega 1: fase 1, sin red

| Pegar | Esperado | Obtenido |
|---|---|---|
| `Su paquete está retenido: https://paypal.com@pagos.example/v?utm_source=sms.` | Rojo; `pagos.example` frente a `paypal.com`; seguimiento 1 con versión limpia; sin el punto final | ✅ Rojo, «Aparenta ser paypal.com», «Lleva datos de seguimiento (1)», versión limpia `https://paypal.com@pagos.example/v` |
| `javascript:alert(1)` | Rojo, como texto | ✅ Rojo; ningún `<a>` con `javascript:`; sin botón de la fase 2 |
| `https://xn--pypal-4ve.com/` | Rojo, recomienda Explain URL | ✅ Rojo, mezcla de alfabetos; recomienda Explain URL y Security Analysis |
| `https://192.0.2.10/login` | Amarillo | ✅ Amarillo, dirección numérica |
| `https://bit.ly/abc` | Falta comprobar a dónde lleva | ✅ Con el botón «Comprobar a dónde lleva» y Redirect Inspector entre las recomendaciones |
| `https://www.google.com/url?q=https://destino.example/` | Muestra `destino.example`, sin red | ✅ Pendiente, destino del envoltorio `https://destino.example/` como texto |
| `Paga aquí: www.ejemplo.com/pago gracias` | Pendiente; dice que se completó con `https://` | ✅ «Le hemos añadido «https://» para poder comprobarlo» |
| `https://a.example/ https://b.example/` | Recomienda URL Diff, sin comprobar | ✅ |
| Texto con tres enlaces | Lista para elegir | ✅ «Hemos encontrado varios enlaces. Elige cuál comprobar» |
| Texto sin enlaces | `check.no-links` | ✅ «No encontramos ningún enlace en el texto» |

- **SC-004**: mientras se pegaban los diez casos, la única petición fuera de la web fue
  `POST /v1/metrics/events`, que lleva solo la herramienta y el resultado, nunca el enlace.
- **FR-042, 320 y 375 px, modo oscuro y axe**: los cubren las pruebas e2e (`check.spec.ts`, 56 en
  verde). A mano, `/en/check` a 320 px en modo oscuro: sin desbordamiento horizontal.
- **API, fase 1**: `POST /v1/check` sin `follow` da `200`, `phase: "local"`, `level: "pending"`,
  catálogo 1.6.0, en el grupo `local` (`RateLimit-Limit: 600`). El paso 6 de la guía decía que
  `follow: true` daba `400 check.follow-unavailable`: era cierto solo en la entrega 1, y la guía se
  ha corregido.
- **SC-001 y SC-009**: medidos en `quality-gates.md` (p95 72 ms; `/es/` 146,62 KB tras este
  quickstart).

## Entrega 2: fase 2, con red

| Caso | Esperado | Obtenido |
|---|---|---|
| URL listada (`https://phish.example.com/login?session=1`, lista de prueba) | Rojo, con lista, categoría y fecha | ✅ tras corregir el hallazgo 1: rojo, «Fixture URLs: This exact URL · Category: Phishing · Data from Nov 27, 2026 (Out of date)», con el enlace para pedir la retirada. El dominio no resuelve, pero la búsqueda es local y el rojo manda |
| Dominio listado de una plataforma compartida | Amarillo | No se puede provocar con las listas de prueba, que solo usan dominios reservados; lo cubren `check-reference.test.ts` y `full.test.ts` |
| Certificado inválido (`https://expired.badssl.com/`) | Amarillo | ✅ Amarillo, `chain-tls-invalid` |
| IP privada (`https://10.0.0.1/`) | Amarillo | ✅ Amarillo, `chain-blocked`, y la reputación no consultada para ese salto |
| Dominio que no resuelve (`https://no-existe-ukq9.example/`) | Incompleto | ✅ Incompleto, `chain-unresolvable` |
| Destino final `http://` (`http://neverssl.com/`) | Amarillo | ⚠️ Incompleto por `chain-timeout`: la red de esta máquina iba lenta en ese momento (un `curl` directo a Wikipedia tardó 19,5 s). Es el nivel correcto para una cadena que no llega (FR-037); el caso `http` lo cubren las pruebas de referencia y de contrato |
| Sin señales, con listas cargadas (`https://www.wikipedia.org/`) | Sin señales de alarma, con el aviso | ⚠️ Incompleto por `chain-timeout`, por la misma lentitud. Esa misma mañana, con las listas reales de TweetFeed, dio «Sin señales de alarma» con su aviso en el navegador (registrado en `quality-gates.md`, SC-002) |
| Sin señales, con la reputación desactivada | Incompleto | Lo cubren `contract/check.test.ts` y la prueba e2e; no se arrancó una API sin listas |

- **FR-021**: el aviso «Our server will visit the link…» está visible junto al botón antes de pulsar.
- **FR-026**: tras diez fases 2 desde la misma IP, la siguiente da `429` con `Retry-After`; la fase 1
  y Smart Cleaner siguen en `200`. En la página, la fase 1 sigue y dice «You can use it again in
  39 min».
- **FR-027**: con la API parada, la fase 1 sigue y la página dice «We can’t check where it goes
  right now».
- **SC-002**: medido en `quality-gates.md` (p95 2,22 s con las listas reales).
- **SC-003**: `check-reference.test.ts` pasa (66 casos). **SC-005**: la prueba de palabras prohibidas
  de los catálogos pasa.

## Hallazgos

1. **La fase 2 no decía en qué lista, con qué categoría ni con qué fecha** aparecía el enlace
   (historia 3, escenario 1), ni ofrecía pedir la retirada (Edge Cases). La respuesta ya lo traía;
   la página no lo pintaba. Corregido en T039a.
2. **El destino salía dos veces**: «Te lleva a…» en la caja del nivel y como título de la tarjeta
   del destino. La tarjeta se titula ahora «Dónde termina». Corregido en T039a.
3. **La guía estaba desfasada** en dos puntos de la entrega 1 (paso 6 y la fila del acortador), de
   antes de la entrega 2. Corregida.

## Enlaces de paso (T025j, 2026-12-11)

Tras las Clarifications del 2026-12-11 (FR-011, FR-015), la fila del enlace de paso de la guía pasa a
ser el caso que las originó. En local, con `pnpm dev` (configuración `web`) y el navegador del panel
de la app:

| Pegar | Esperado | Obtenido |
|---|---|---|
| `https://www.google.com/url?q=https%3A%2F%2Fcorreos-entrega.xyz%2Fpago%3Fref%3D123&sa=D` | Amarillo; sitio real `correos-entrega.xyz` «a través de un enlace de paso de Google»; `.xyz` como motivo del destino | ✅ «Ten cuidado», «Sitio real correos-entrega.xyz», «a través de un enlace de paso de Google», y bajo «Por qué», «En la dirección de destino: Termina en una extensión que se usa mucho en enlaces fraudulentos». `google.com` ya no aparece como sitio real |

Antes del cambio, el mismo enlace daba «Falta comprobar a dónde lleva» con «Sitio real google.com».
Los demás casos con enlace de paso (homógrafo, texto antes de `@`, acortador, anidados y sin señales)
están en `check-reference.test.ts`; 375 px y axe, en `check.spec.ts`.

## Lo que no cubre

- La medida con personas (SC-006 y SC-007), en `usability.md`.
- La cifra de producción de SC-001. La de SC-002 se tomó el 2026-12-17 (`quality-gates.md`: p95 0,85 s).
