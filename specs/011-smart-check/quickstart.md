# Quickstart: validar Smart Check (011)

**Feature**: [spec.md](./spec.md) | **Contrato**: [api-check.md](./contracts/api-check.md) |
**Tabla**: [levels-catalog.md](./contracts/levels-catalog.md)

Guía para comprobar de punta a punta que la funcionalidad cumple la spec. No contiene
implementación. El registro de cada ejecución va en `specs/011-smart-check/validation/`.

## Requisitos

- `pnpm install`, Node ≥ 24 y las puertas en verde (`pnpm lint`, `pnpm typecheck`, `pnpm boundaries`,
  `pnpm test`).
- Para la entrega 2: `docker compose up -d` (Valkey) y `REPUTATION_SNAPSHOT_DIR` apuntando a
  `apps/api/tests/fixtures/reputation/`, o `REPUTATION_SOURCES` con fuentes reales.

## Entrega 1: fase 1, sin red

1. `pnpm dev` y abrir `http://localhost:4321/es/`.
2. Pegar cada caso y comprobar el nivel y la lista breve:

   | Pegar | Nivel esperado | Además |
   |---|---|---|
   | `Su paquete está retenido: https://paypal.com@pagos.example/v?utm_source=sms.` | Rojo | Dominio real `pagos.example` frente a `paypal.com`; seguimiento 1 con versión limpia; el punto final no forma parte del enlace |
   | `javascript:alert(1)` | Rojo | Se muestra como texto, nunca como enlace |
   | `https://xn--pypal-4ve.com/` (homógrafo) | Rojo | Recomienda Explain URL |
   | `https://192.0.2.10/login` | Amarillo | — |
   | `https://bit.ly/abc` | Falta comprobar a dónde lleva | Destino oculto; recomienda Redirect Inspector y, desde la entrega 2, ofrece el botón «Comprobar a dónde lleva» |
   | `https://www.google.com/url?q=https%3A%2F%2Fcorreos-entrega.xyz%2Fpago%3Fref%3D123&sa=D` (enlace de paso) | Amarillo | Sitio real `correos-entrega.xyz` «a través de un enlace de paso de Google», sin red; la extensión `.xyz` como motivo «En la dirección de destino» (FR-011, FR-015) |
   | `www.ejemplo.com/pago` dentro de un texto | Falta comprobar a dónde lleva | Dice que se completó con `https://` |
   | `https://a.example/ https://b.example/` | — | Recomienda URL Diff, sin comprobar |
   | Un texto con tres enlaces | — | Lista de enlaces para elegir |
   | Un texto sin enlaces | — | `check.no-links` |

3. En las herramientas de desarrollo del navegador, pestaña Red: ninguna petición contiene el enlace
   mientras se pega (SC-004). La prueba e2e lo vigila igual.
4. Seguir una recomendación de red (Redirect Inspector): la herramienta se abre con el enlace puesto
   y no se ejecuta sola (FR-042).
5. Repetirlo en `/es/check` y en `/en/check`, a 320 px y a 375 px (FR-072), en modo claro y oscuro.
6. API: `curl -s localhost:8787/v1/check -H 'content-type: application/json' -d '{"url":"https://bit.ly/abc"}'`
   da `200` con `phase: "local"` y `level: "pending"`. (En la entrega 1, `"follow": true` daba
   `400 check.follow-unavailable`; desde la entrega 2 hace la fase 2.)
7. Puertas: `pnpm test:e2e` (con axe), `pnpm build && pnpm size` (la página de inicio por debajo de
   150 KB, SC-009) y `pnpm lhci`.
8. SC-001: medir con Lighthouse en móvil emulado (CPU ×4) el tiempo desde pegar hasta ver el nivel.
   Se registra en `validation/quality-gates.md`.

## Entrega 2: fase 2, con red

1. Con la API local y las listas de prueba, pulsar «Comprobar a dónde lleva» con:

   | Enlace (servidor de pruebas local o caso de la lista de prueba) | Nivel esperado |
   |---|---|
   | Redirige a una URL listada | Rojo, con lista, categoría, fecha y cómo pedir la retirada |
   | Dominio listado que está en `shared-platforms.json` | Amarillo |
   | Destino final `http://` | Amarillo |
   | Certificado inválido | Amarillo |
   | Redirige a una IP privada | Amarillo |
   | Dominio que no resuelve | Incompleto |
   | Sin señales, con listas cargadas | Sin señales de alarma, con el aviso fijo |
   | Sin señales, con la reputación desactivada | Incompleto |

2. Antes de pulsar, el aviso de FR-021 está visible junto al botón.
3. Con el límite agotado (11 fases 2 en una hora como anónimo), el resultado de la fase 1 sigue
   visible y se dice cuándo volver. Las demás herramientas siguen funcionando.
4. Con la API parada, la fase 1 sigue funcionando y el botón explica que no está disponible.
5. SC-002: 95 % de fases 2 en menos de 5 s contra enlaces reales, medido como en la 010.
6. SC-003: `pnpm vitest run apps/api/tests/unit/check-reference.test.ts` recorre el conjunto de referencia
   (60 casos o más) sin fallos.
7. SC-005: la prueba de palabras prohibidas de los catálogos de idioma pasa.

## Con personas

SC-006 y SC-007 se miden con el grupo A de la sesión de usabilidad, junto a 001/T103 y 002/T098b. El
protocolo y los enlaces de prueba van en `validation/usability.md`.
