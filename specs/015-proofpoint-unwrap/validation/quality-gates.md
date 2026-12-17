# Puertas de calidad de la 015

## SC-001 y SC-002: enlaces reales y rotos

`packages/core/tests/unit/proofpoint.test.ts` recorre los 30 enlaces reales de
`packages/core/tests/fixtures/proofpoint.json` (22 de la v3, 6 de la v2 y 2 de la v1; de dónde sale
cada uno, en [real-links.md](./real-links.md)) y sus 19 versiones rotas. Los 30 se desenvuelven al
destino exacto y ninguno de los 19 da un destino: **se cumplen**.

## SC-003: nada más cambia (T026)

**Fecha**: 2026-12-16, en local, catálogo 1.12.0.

**Método**: el mismo catálogo con dos núcleos, el del último commit (`00cd2f4`) y el actual, sobre
las 528 entradas del corpus (`packages/rules/tests/corpus/urls.json`) y de las URLs legítimas de la
012 (`apps/api/tests/fixtures/explain/legit.json`). Para cada una se comparan Smart Cleaner en modo
`safe` y `max`, Explain URL y la fase 1 de Smart Check, sin `catalogVersion`.

En la primera pasada cambiaron siete entradas: las cuatro nuevas del corpus y tres más
(`signal-012-secret-token`, `cdn-002` y `cdn-015`), que ganan `secret-token`. Esas tres no son de la
015: vienen de la precisión de `secret-token` del catálogo 1.11.0 (012 research R7, 2026-12-15),
también sin commitear, que el núcleo del último commit no tiene. Con esa parte en la base, solo
cambian los cuatro casos de Proofpoint del corpus (`wrapper-proofpoint-v1`, `-v2`, `-v3` y
`-unreadable`).

La medida de falsos positivos de la 012 tampoco se mueve: `secret-token` sigue en 14 de 219
(6,4 %), y `cdn-002` y `cdn-015` ya estaban entre esos 14 el 2026-12-14. El resto de señales de la
etapa C, igual. `explain-legit.test.ts` pasa con sus límites.

**Resultado: se cumple.**

## SC-004: sin red

Las e2e de Smart Cleaner (Q1 y Q3), Explain URL (Q9 y Q10) y Smart Check (Q11 y Q12) comprueban que
el enlace no sale de la página, y la pasada del quickstart en `/en/` y `/de/` no vio ninguna
petición externa. En el núcleo, la fase 1 no recibe adaptadores de red. **Se cumple.**

## SC-005: tiempos (T027)

**Fecha**: 2026-12-16, en local, sobre la web compilada servida con `apps/web/scripts/serve-dist.mjs`.

**Método**: el de 011/T047. Chrome instalado con Playwright, emulación de Moto G4 y la CPU frenada ×4
por CDP. El cronómetro empieza en un evento `paste` sobre el campo y termina en el primer fotograma
en que el resultado es visible: `#clean-output` en Smart Cleaner y `section.level` en Smart Check.
Cada muestra es una página nueva, 20 por fila. El enlace v3 lleva dos sustituidos:
`https://urldefense.com/v3/__https://example-banco.top/acceso?id=7*token=abc*20def__;JiU!!…$`. La
referencia es la misma dirección sin envolver, con un `utm_source`.

| Página | Enlace | Mediana | p95 | Máximo |
|---|---|---|---|---|
| `/es/clean` | Proofpoint v3 | 70 ms | 88 ms | 89 ms |
| `/es/clean` | Referencia | 69 ms | 79 ms | 83 ms |
| `/es/check` | Proofpoint v3 | 76 ms | 85 ms | 90 ms |
| `/es/check` | Referencia | 72 ms | 82 ms | 86 ms |
| `/es/` (inicio) | Proofpoint v3 | 77 ms | 94 ms | 96 ms |

**Resultado: se cumple**: todas por debajo de los 100 ms de la 001 y de la 011. Desenvolver añade
entre 3 y 9 ms al p95 frente a la referencia.

## Quickstart completo (T030)

**Fecha**: 2026-12-16, contrato 1.18.0, catálogo 1.12.0. Los escenarios por la API pasaron por la API
en proceso (`testApp()`, `?lang=es`), con la misma implementación que la página. Q13 usa el
adaptador de cadena de `testApp()`, que no sale a la red y devuelve como primer salto lo que recibe.

| Escenario | Resultado |
|---|---|
| Q1 | `https://example.net/acceso`; `removed` con `urldefense.com` y «Proofpoint URL Defense» |
| Q2 | `https://google.com/search?q=a+test&gs=ps` |
| Q3 | `https://example.net/acceso?id=7`; `removed` con el envoltorio y `utm_source` |
| Q4 | `https://example.net/acceso` |
| Q5 | `https://example.net/acceso`, con Safe Links y Proofpoint en `removed` |
| Q6 | Igual a la entrada, `removed` vacío |
| Q7 | Igual a la entrada, `removed` vacío |
| Q8 | Igual a la entrada: no es Proofpoint |
| Q9 | Una parte `explain.part.wrapper-encoded` con `destination` `https://example.net/acceso` y `domain` `example.net`; ningún `AbCd` ni `EfGh` |
| Q10 | El aviso `wrapper-unreadable`, `info`, con su texto y `platform` «Proofpoint URL Defense» |
| Q11 | Amarillo; `realDomain` y `wrapped.domain` `example-banco.top`; `destination:abuse-tld` y `link:wrapper`. El dominio pegado solo da `link:abuse-tld` y amarillo |
| Q12 | `pending`; `realDomain` `null`; `link:wrapper-unreadable`; el punto `real-domain` con `check.item.real-domain.unreadable` y su texto; ningún `urldefense` |
| Q13 | Fase 2; la cadena empieza en Q1 tal como se envió |

**En la web** (pasos 1–4):

1. Smart Cleaner con Q1 y Q3 en `/es/`, `/en/` y `/de/`: el destino, sin peticiones externas.
2. Smart Check con Q11 en la página de inicio de `/es/`, `/en/` y `/de/`: «Ten cuidado» (y su
   traducción), con `example-banco.top` como sitio real y la plataforma.
3. Q6 en Smart Check y en Explain URL, en los tres idiomas: el texto dice que no se puede leer.
4. Los textos nuevos salen traducidos en `/en/` y `/de/`.

**Hallazgo del paso 3, corregido**: Explain URL seguía pintando su caja «Sitio real» con
`urldefense.com` para un enlace ilegible, contra FR-011. Ahora, con el aviso `wrapper-unreadable`,
`apps/web/src/results/ExplainResult.vue` no pinta la caja; la prueba e2e (Q10 en `/es/`, `/en/` y
`/de/`) falló antes de corregirlo. Con un enlace legible la caja sigue marcando el host del enlace,
como con Safe Links desde la 001 (US2, escenario 2), y el destino va en la parte.

## Puertas (T031)

**Fecha**: 2026-12-16, en local, Node v26.5.0, Chrome instalado para las e2e (`PW_CHANNEL=chrome`).

| Puerta | Resultado |
|---|---|
| `pnpm lint` | ✅ |
| `pnpm typecheck` | ✅ |
| `pnpm boundaries` | ✅ |
| `pnpm test` | ✅ 3142 pasan, 102 saltadas (sin `DATABASE_URL`, `REDIS_URL` ni Mailpit) |
| `pnpm test:e2e` | ✅ 460 de 460, con axe |
| `pnpm build` | ✅ |
| `pnpm size` | ✅ la página que más pesa, 123,73 kB de 150 |
| `pnpm lhci` | ✅ 14 URLs, 48 pasadas, sin aserciones fallidas, a la primera |

**Resultado: todas en verde.** La 015 queda implementada en local, sin publicar.

## Publicación (2026-12-16)

La persona hizo los commits `f695ce5` (catálogo 1.11.0), `ed81db7` (la 015) y `39d1623`
(011/T048g–T048i) y llevó `main` y `production` a `39d1623`. Comprobado contra el despliegue el
mismo día (registro completo en `specs/001-mvp-url-toolkit/validation/deployment-run.md`):

- `/v1/openapi.json` declara la 1.19.0, que incluye la 1.18.0 de esta feature.
- `POST /v1/check` sin `follow` con un enlace de Proofpoint v3 hacia `example.com` da `pending`,
  `realDomain: "example.com"` y `wrapped` con la plataforma «Proofpoint URL Defense».
- `POST /v1/check` con `follow: true` responde con `catalogVersion` 1.12.0.

El resultado de CI de `39d1623` y la salida de `infrastructure/check-selfhosted.sh` de esta
publicación no se revisaron desde aquí.
