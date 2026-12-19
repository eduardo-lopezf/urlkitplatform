# Quickstart: El formulario que se envía al cargar

Cómo comprobar de punta a punta que la 017 funciona. Los campos y textos esperados están en
[contracts/chain-contract.md](./contracts/chain-contract.md); las reglas, en
[data-model.md](./data-model.md) y [research.md](./research.md).

## Requisitos

- `pnpm install`, Node ≥ 24, y `docker compose up -d` (Valkey; PostgreSQL y Mailpit para el
  historial).
- `pnpm dev`: web en el 4321 y API en el 8787.
- Para las comprobaciones reales: la API local con salida a internet y `REPUTATION_SNAPSHOT_DIR`
  apuntando a `apps/api/tests/fixtures/reputation/`, para que Smart Check no dé «incompleto» por la
  reputación.

## Puertas de calidad

```bash
pnpm lint && pnpm typecheck && pnpm boundaries && pnpm test
```

```bash
PW_CHANNEL=chrome pnpm test:e2e
```

```bash
pnpm build && pnpm size && pnpm lhci
```

Esperado: todo en verde, o el fallo aceptado de `/es/account/sign-in/` descrito en `CLAUDE.md`. Las
pruebas nuevas del núcleo se ven en rojo antes de implementar (Principio VI).

## 1. Detección (SC-001)

```bash
pnpm vitest run packages/core/tests/unit/inspect-form.test.ts
```

Esperado: las 12 variantes que cuentan (`getElementById`, `document.forms[0]`, `document.forms.n`,
`querySelector`, variable, `requestSubmit()`, `<body onload>`, `window.onload`, `DOMContentLoaded`,
`setTimeout`, `action` relativo con `<base>`, `action` vacío) dan `form-submit` con el método y la
dirección esperados; las 8 que no cuentan (`onclick`, función que solo se define, `target` a un marco,
`target="_blank"`, `method="dialog"`, `$("#f").submit(function…)`, formulario sin script, formulario
dentro de `<noscript>`) llegan a su destino como hoy.

## 2. Redirect Inspector y Smart Check, por la API

Con una página de prueba servida en local que envía un formulario a `https://example.net/recoger`
(el servidor de pruebas de `apps/api/tests/integration/inspect.test.ts` tiene una ruta para ello):

```bash
curl -s -X POST http://localhost:8787/v1/inspect -H 'content-type: application/json' \
  -d '{"url":"http://127.0.0.1:<puerto>/form-post"}'
```

Esperado: `stopReason: "form-submit"`, `final: null`, último salto `type: "form-submit"`, `method:
"POST"`, `location: "https://example.net/recoger"`. Ninguna petición a `example.net`.

```bash
curl -s -X POST http://localhost:8787/v1/check -H 'content-type: application/json' \
  -d '{"url":"http://127.0.0.1:<puerto>/form-post","follow":true}'
```

Esperado: `level: "incomplete"`, el motivo `chain-form-submit`, `destination.formDomain:
"example.net"`, `catalogVersion: "1.14.0"`.

## 3. Privacidad de los campos (SC-005)

```bash
pnpm vitest run apps/api/tests/integration/form-privacy.test.ts
```

Esperado: los nombres y valores de los campos ocultos de la página de prueba no aparecen en las
respuestas de `/v1/inspect` y `/v1/check`, en el historial, en el informe ni en el registro capturado.

## 4. La web

En `/es/inspect` y `/es/check` (y en `/en/` y `/de/`), con la URL de prueba del paso 2: Redirect
Inspector muestra el salto «Envío de formulario (detectado, no enviado)» con `POST` y la dirección, y
el texto de fin; Smart Check, el título «La página envía un formulario al abrirse» y el dominio
`example.net` como texto plano.

## 5. Reputación de la dirección del formulario (FR-022)

Con una lista de prueba de `apps/api/tests/fixtures/reputation/` que contenga la dirección del
formulario: Smart Check da **rojo**, no «incompleto», y `reputation.hops` incluye esa dirección al
final.

## 6. Sitios reales (SC-003) y orden en navegadores

- `validation/real-forms.md`: al menos 30 páginas reales con formularios que envía la persona, ninguna
  en `form-submit`; al menos 10 autoenviadas legítimas, con su resultado ([research R9](./research.md)).
- `validation/browser-order.md`: en Chrome y Safari, una página con `meta refresh` de retraso 0 y un
  formulario autoenviado, y otra con asignación literal a `location` y formulario: a dónde llega cada
  navegador ([research R3](./research.md)).

## 7. Tiempo (SC-007)

```bash
node apps/api/scripts/reference-check.ts --timing http://localhost:8787 --limit 10 --only check
```

Esperado: p95 por debajo de 5 s, como en la 011.
