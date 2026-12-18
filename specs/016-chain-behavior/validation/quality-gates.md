# Puertas de calidad de la 016

## Antes de empezar (T002, 2026-12-17)

`pnpm lint && pnpm typecheck && pnpm boundaries && pnpm test`, en local con Node v26.5.0: todo en
verde. 149 ficheros de prueba y 3144 pruebas pasan (15 ficheros y 102 pruebas saltadas, las que
necesitan `DATABASE_URL`, `REDIS_URL`, Mailpit o Stripe). Catálogo 1.12.0, contrato `/v1` 1.19.0.

## Etapa A (T022, 2026-12-17)

En local con Node v26.5.0, todo en verde:

| Puerta | Resultado |
|---|---|
| `pnpm lint` | Sin avisos |
| `pnpm typecheck` | Sin errores |
| `pnpm boundaries` | Sin infracciones (268 módulos) |
| `pnpm test` | 3177 pruebas pasan, 102 saltadas (antes, 3144): las 6 de `domains` en `inspect.test.ts`, las 23 del corpus de SC-001 y las nuevas de Smart Check y del contrato |
| `PW_CHANNEL=chrome pnpm test:e2e` | 470/470, las dos nuevas en escritorio y a 320 px, con axe |
| `pnpm build && pnpm size` | Bien; `/es/check/` 122,03 kB y `/es/inspect/` 114,03 kB comprimidos, por debajo de 150 |

Las pruebas nuevas del núcleo fallaron antes de implementar: 6 en `inspect.test.ts`, 22 en el corpus y
1 en `check/full.test.ts`, todas porque faltaba `domains`.

Lo que cambió fuera de lo previsto en las tareas:

- `specs/001-mvp-url-toolkit/contracts/openapi.yaml`: `RedirectChain` exige `domains`, porque el arnés
  de contrato de la API valida contra ese documento, como en la 013.
- La instantánea de `apps/api/tests/contract/anonymous-unchanged.test.ts` gana la clave `domains`; el
  resto de la forma de las respuestas anónimas no cambia.
- Las cadenas escritas a mano en las pruebas del núcleo y de la API ganan `domains`, que su tipo exige.
- Dos pruebas de Smart Check que comparan el destino entero lo esperan con `domains`.

`pnpm lhci` no se ejecutó en esta etapa; el quickstart lo deja para el cierre (T060). La comprobación
con un enlace real del quickstart (§ etapa A, pasos 2 y 3) no se hizo: la cubren las pruebas de
integración del adaptador, que ya corren en `pnpm test`, y las e2e con resultados simulados.
