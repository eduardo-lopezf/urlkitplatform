# Quickstart: validar el final de una cadena de redirecciones

Guía para comprobar la 013 de punta a punta. Qué se espera exactamente de cada respuesta está en
[contracts/chain-contract.md](./contracts/chain-contract.md); aquí solo se dice cómo verlo.

## Requisitos

```bash
pnpm install
docker compose up -d          # Valkey, PostgreSQL y Mailpit de desarrollo
pnpm dev                      # web en 4321, API en 8787
```

Para los escenarios contra la red hace falta una página de prueba que se controle. La forma más
sencilla es un servidor local de pocas líneas que responda con las cabeceras de cada caso. Como la
protección SSRF bloquea `localhost` (es correcto que lo haga), esos casos se comprueban en la prueba
de integración, que inyecta su servidor como se hace ya en `apps/api/tests/integration/inspect.test.ts`.
Contra la API arrancada, solo con URLs públicas.

## 1. Puertas de calidad

```bash
pnpm lint && pnpm typecheck && pnpm boundaries && pnpm test
pnpm vitest run packages/core/tests/unit/inspect.test.ts
pnpm vitest run packages/core/tests/unit/check/full.test.ts
pnpm vitest run apps/api/tests/integration/inspect.test.ts
pnpm --filter @urlkit/sdk generate && git diff --stat packages/sdk/src/generated
pnpm test:e2e
```

Esperado: todo en verde; las pruebas de Redirect Inspector que ya existían pasan sin modificarse,
salvo las que describían el script calculado como destino final (SC-005).

## 2. US1 — página de verificación

**En la prueba de integración**: un servidor local que responde `403` con `cf-mitigated: challenge` y
un HTML con un script que asigna a `location`.

- Redirect Inspector: `stopReason: "challenge"`, `final: null`, el último salto con
  `error.code: "inspect.challenge"`, `params.provider: "Cloudflare"` y `rule: "challenge.cloudflare"`.
  El script de la página **no** cambia el motivo (research R5).
- Smart Check, fase 2: nivel `incomplete`, motivo `chain-challenge`, y la última dirección y su
  dominio visibles como texto.
- Security Analysis: parte `redirects` en `incomplete` con `inspect.challenge`.
- HTTP Headers y Metadata: sin cabeceras ni metadatos, con `error.code: "inspect.challenge"`.

**Con la misma página, pero una `302` con `Location` y la marca**: se sigue la redirección; la marca
no detiene nada (Edge Cases).

**Contra la red real** (registro en `validation/challenges.md`, fecha y resultado):

1. Una respuesta real de Cloudflare con la marca. Forzarla en un nombre propio del proyecto con una
   regla de WAF de tipo *Managed Challenge* durante la prueba, y quitarla al terminar.
2. AWS WAF, si se dispone de un recurso propio con una regla `Challenge` o `CAPTCHA`. Sin captura, la
   marca no entra (research R3).

## 3. SC-003 — páginas legítimas con widget

Al menos 20 páginas de acceso o formularios públicos con Turnstile, reCAPTCHA o hCaptcha embebidos,
que hoy llegan a su destino. Para cada una, `/v1/inspect`: `stopReason` sigue siendo `final`.
Registro en `validation/challenges.md` (URL por dominio, nunca la URL completa en una traza).

## 4. US3 — script calculado

**Prueba unitaria** con un `fetchHop` falso cuyo `200` lleva `<script>location = atob("…")</script>`:
último salto `javascript` sin `location`, `stopReason: "computed-redirect"`, `final: null`.
Con `location.href = "https://example.net/"` (literal): se sigue, como hoy.
Con la asignación calculada dentro de `addEventListener("click", …)`: `stopReason: "final"`, como hoy.

## 5. R1 — cabecera `Refresh`

**Pruebas unitarias** (SC-001, al menos 10 casos): `0; url=…`, `0;URL='…'`, `0,url=…`, `8; url=…`,
con espacios y mayúsculas, relativa (`url=/otra`), hacia `javascript:` (bloqueada), hacia la misma
URL (bucle), `Refresh: 5` sin dirección (no hay salto), en un `404` (se sigue), en un `204` (no se
sigue), con `Location` en un `301` (manda `Location`), y con cabecera y `meta` contradictorios (manda
la de retraso menor; con el mismo retraso, el `meta`: T039).

**Navegadores** (registro en `validation/refresh.md`): servir dos páginas desde una máquina propia,
una con `Refresh` y `meta refresh` contradictorios, y otra `404` con `Refresh`, y abrirlas en Chrome,
Firefox y Safari actuales. Esperado, según research R1 corregido: gana el retraso menor, con el mismo
retraso el `meta`, y el `404` redirige. Si
algún navegador difiere, manda lo mayoritario y se anota.

## 6. Cierre

- `docs/compendio-acortadores-redirecciones.md`: las filas 4.4, 5.2 y 5.4 dicen «Sí», el anexo A
  marca R1 y R2 como hechas, y el anexo B deja de listar las tres excepciones (FR-005).
- `CLAUDE.md`: estado de la 013.
