# Quickstart: comprobar el desenvoltorio de Proofpoint

Guía de validación de la 015, para ejecutar cuando esté implementada. Qué hace cada versión:
[research R1](./research.md); qué responde cada herramienta:
[data-model](./data-model.md) y [contracts/api-contract.md](./contracts/api-contract.md).

## Requisitos

```bash
pnpm install
```

```bash
pnpm dev
```

La API escucha en el 8787 y la web en el 4321. Ninguno de los escenarios necesita red hacia fuera:
si alguno la usa, falla SC-004.

## Pruebas automáticas

```bash
pnpm vitest run packages/core/tests/unit/proofpoint.test.ts
```

```bash
pnpm vitest run packages/rules/tests
```

```bash
pnpm test
```

La primera recorre los enlaces reales de `packages/core/tests/fixtures/proofpoint.json` (SC-001) y
sus versiones rotas (SC-002). La segunda comprueba el esquema, el *lock* y el corpus (SC-003). La
tercera incluye la medida de falsos positivos de la 012 sobre las 219 URLs legítimas, que no debe
moverse (SC-003).

## Escenarios por la API

Cada uno con `curl` contra la API local, por ejemplo:

```bash
curl -s localhost:8787/v1/clean -H 'content-type: application/json' -d '{"url":"https://urldefense.com/v3/__https://example.net/acceso__;!!AbCd!EfGh$","mode":"safe"}'
```

| # | Herramienta | Enlace | Resultado esperado |
|---|---|---|---|
| Q1 | `/v1/clean` | `https://urldefense.com/v3/__https://example.net/acceso__;!!AbCd!EfGh$` | `output` `https://example.net/acceso`; `removed` con `wrapper.proofpoint-v3` y la plataforma «Proofpoint URL Defense» |
| Q2 | `/v1/clean` | El ejemplo v3 de la API de Proofpoint: `https://urldefense.com/v3/__https://google.com:443/search?q=a*test&gs=ps__;Kw!-612Flbf0JvQ3kNJkRi5Jg!Ue6tQudNKaShHg93trcdjqDP8se2ySE65jyCIe2K1D_uNjZ1Lnf6YLQERujngZv9UWf66ujQIQ$` | `https://google.com/search?q=a+test&gs=ps` (el `*` era `+`; el `:443` sobra en `https` y el núcleo lo quita al normalizar, como con cualquier URL) |
| Q3 | `/v1/clean` | `https://urldefense.proofpoint.com/v2/url?u=https-3A__example.net_acceso-3Fid-3D7-26utm-5Fsource-3Dx&d=DwMFAg&c=abc&r=def&m=ghi&s=jkl&e=` | `https://example.net/acceso?id=7`; `removed` con el envoltorio y `utm_source` (US1, escenarios 1 y 2) |
| Q4 | `/v1/clean` | `https://urldefense.proofpoint.com/v1/url?u=https://example.net/acceso&k=abc&r=def&m=ghi&s=jkl` | `https://example.net/acceso` |
| Q5 | `/v1/clean` | Un Safe Links cuyo `url` lleva Q1 codificado | `https://example.net/acceso`, con los dos envoltorios en `removed` (US1, escenario 4) |
| Q6 | `/v1/clean` | Q1 cortado justo antes de `__;` (`https://urldefense.com/v3/__https://example.net/acceso`) | `output` igual a la entrada, `removed` vacío (FR-011) |
| Q7 | `/v1/clean` | Q2 con `Kw` cambiado por `KwKw` (un sustituido de más) | Igual a la entrada: no se desenvuelve (research R2) |
| Q8 | `/v1/clean` | `https://urldefense.com.example.net/v3/__https://example.net/__;!!A!B$` | No es Proofpoint: se limpia como cualquier enlace, sin envoltorio |
| Q9 | `/v1/explain` | Q1 | Una parte `explain.part.wrapper-encoded` con `destination` `https://example.net/acceso` y `domain` `example.net`; ninguna parte con `AbCd` ni `EfGh` (FR-010) |
| Q10 | `/v1/explain` | Q6 | El aviso `wrapper-unreadable`, `info`, con `platform` «Proofpoint URL Defense» |
| Q11 | `/v1/check` | `https://urldefense.com/v3/__https://example-banco.top/acceso__;!!AbCd!EfGh$` | `wrapped.domain` `example-banco.top`; las condiciones del destino (`where: "destination"`) como las de ese dominio pegado solo (US2, escenario 1) |
| Q12 | `/v1/check` | Q6 | `level` `pending`; condición `wrapper-unreadable`; el punto `real-domain` con `check.item.real-domain.unreadable` y nunca `urldefense.com` (FR-011) |
| Q13 | `/v1/check` con `follow: true` | Q1 | El primer salto de la cadena es Q1 tal como se envió, no el destino (US2, escenario 3) |

Q13 sí sale a la red, porque es la fase 2. Basta comprobar en la respuesta cuál fue el primer salto.

## En la web

1. Pegar Q1 y Q3 en Smart Cleaner, en `/es/clean/`: sale el destino, con «Proofpoint URL Defense» en
   lo eliminado. El panel de red del navegador no muestra ninguna petición al pulsar (FR-006 de la 001,
   SC-004).
2. Pegar Q11 en la página de inicio (Smart Check, fase 1): el sitio real es `example-banco.top` y el
   nivel no es «sin señales». Sin petición de red hasta pulsar «Comprobar el enlace».
3. Pegar Q6 en Explain URL y en Smart Check: el texto dice que el destino no se puede leer, y en
   ningún sitio dice que el sitio real sea `urldefense.com`.
4. Repetir 1–3 en `/en/` y `/de/`: los textos nuevos están traducidos.

## Tiempos (SC-005)

Las pruebas de tiempo que ya tienen Smart Cleaner (001) y la fase 1 de Smart Check (011) incluyen un
enlace v3 con sustituidos y siguen dentro de su objetivo.

## Puertas

`pnpm lint`, `pnpm typecheck`, `pnpm boundaries`, `pnpm test`, `pnpm test:e2e`, `pnpm build`,
`pnpm size` y `pnpm lhci`, como en cualquier entrega.
