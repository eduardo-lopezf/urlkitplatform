# Implementation Plan: Desenvolver los enlaces de Proofpoint URL Defense

**Branch**: `015-proofpoint-unwrap` | **Date**: 2026-12-15 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/015-proofpoint-unwrap/spec.md`

## Summary

Smart Cleaner, Explain URL y la fase 1 de Smart Check leen **sin red** el destino de los enlaces de
Proofpoint URL Defense, versiones 1, 2 y 3, y dicen cuándo no se puede leer.

- **El formato** es el del decodificador que publica Proofpoint ([R1](./research.md)). La v3 cambia
  caracteres del destino por `*` y los guarda aparte en base64. Solo se desenvuelve si la lectura es
  coherente de principio a fin ([R2](./research.md)); si no, el enlace es «ilegible» y nunca se
  muestra un destino parcial.
- **El catálogo** reconoce los hosts y las rutas, con tres reglas de envoltorio y un campo nuevo,
  `encoding`, que nombra el decodificador del núcleo ([R4](./research.md)). MINOR.
- **El núcleo** gana los decodificadores y una función, `readWrapper`, que usan las tres herramientas
  ([R5](./research.md)). Decodifica el texto tal como llegó, porque el destino de la v3 se reparte
  entre la ruta, la consulta y el fragmento del enlace ([R3](./research.md)).
- **Antes de implementar**, se comprueba contra al menos 20 enlaces reales
  ([R6](./research.md)): tres detalles del formato dependen de ellos.

Sin endpoint, tabla, dependencia ni página nuevos. El contrato `/v1` crece en un aviso, en la 1.18.0
([R7](./research.md)).

## Technical Context

**Language/Version**: TypeScript estricto; Node.js ≥ 24. Sin Python.

**Primary Dependencies**: ninguna nueva. Base64 de URL y UTF-8 estricto con lo que ya dan el navegador
y Node (`atob`, `TextDecoder` con `fatal: true`), sin `Buffer`, porque el núcleo corre en los dos.

**Storage**: ninguno. Los lotes y el historial guardan resultados que pueden nombrar el envoltorio
nuevo; sin migración.

**Testing**:

- Vitest, núcleo primero y en rojo antes de implementar (Principio VI):
  - `packages/core/tests/unit/proofpoint.test.ts`: cada versión, los cuatro controles de R2 y
    el conjunto real ([R6](./research.md)).
  - `clean.test.ts`, `explain/wrapper.test.ts` y `check/local.test.ts`: legible, ilegible, anidado con Safe
    Links y host parecido, con un catálogo sintético.
- Catálogo: esquema (incluido `params` vacío solo con `proofpoint-v3`), *lock*, corpus y la prueba de
  firmas de la 1.11.0.
- Contrato: `apps/api/tests/contract/explain.test.ts` con el aviso nuevo y la regeneración de
  `openapi.json` y del SDK.
- Referencia de Smart Check (`apps/api/tests/fixtures/check/reference.json`): un legible con destino
  engañoso y un ilegible.
- Falsos positivos de la 012 (`explain-legit.test.ts`): las tasas no cambian (SC-003).
- e2e: Smart Cleaner, Explain URL y Smart Check con un enlace de Proofpoint, sin petición de red
  (SC-004), y axe sin regresiones.
- Manual, en `validation/real-links.md`: los enlaces reales y lo que deciden ([R6](./research.md)).

**Target Platform**: la misma. Todo corre en el núcleo, en el navegador (Smart Cleaner, Explain URL,
fase 1) y en el servidor (`/v1`, lotes).

**Project Type**: aplicación web (monorepo existente).

**Performance Goals**: un recorrido lineal del enlace. Smart Cleaner y la fase 1 de Smart Check siguen
en sus objetivos de la 001 y la 011 (SC-005).

**Constraints**:

- Núcleo puro, sin red, reloj ni texto para personas (regla 1 del proyecto). El catálogo se inyecta
  (regla 2).
- Ninguna parte del enlace sale del navegador ni del servidor para leerlo (FR-002, Principio V).
- Los datos del servicio no se muestran ni se registran (FR-010).
- Ninguna línea del decodificador de Proofpoint, GPL v3, entra en el repositorio ([R8](./research.md)).

**Scale/Scope**:

- 3 reglas de catálogo, 1 campo de esquema, 1 fila de `levels.json`.
- 1 aviso nuevo en el contrato y 4 códigos de mensaje.
- 0 endpoints, 0 páginas, 0 tablas.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo lo cumple el plan | Estado |
|---|---|---|
| I. Herramientas modulares | Ninguna herramienta nueva. Smart Cleaner, Explain URL y Smart Check comparten `readWrapper`, como ya compartían las reglas de envoltorio | ✅ |
| II. Corrección según estándares | No hay norma: el formato es el del fabricante, en su propio decodificador ([R1](./research.md)), y se comprueba con enlaces reales ([R6](./research.md)). El destino se analiza con el analizador WHATWG de siempre | ✅ |
| III. Minimalismo funcional | Sin controles ni páginas. Textos nuevos en sitios que ya existen: una parte y un aviso de Explain URL, una condición y un punto de Smart Check | ✅ |
| IV. API-first y SaaS | MINOR compatible del contrato `/v1`, con el patrón de la 012; `catalogVersion` dice si un resultado ya conoce Proofpoint (FR-008); SDK regenerado | ✅ |
| V. Privacidad y seguridad | Sin red para leer el destino; nada se envía a Proofpoint ni a nadie. Los datos del servicio no se devuelven ni se registran. Las fases que siguen el enlace no cambian | ✅ |
| VI. Calidad con pruebas | Núcleo primero; enlaces reales y sus versiones rotas como datos de prueba; referencia de Smart Check; falsos positivos de la 012 | ✅ |
| VII. Simplicidad | Se amplía la regla de envoltorio con un campo en vez de un tipo nuevo ([R4](./research.md)); una función sustituye tres búsquedas parecidas ([R5](./research.md)) | ✅ |
| VIII. Adaptadores delgados | `apps/api/src/routes` no se toca. Todo lo decide el núcleo | ✅ |
| IX. Fronteras explícitas | La frontera catálogo → núcleo gana `encoding`, y el contrato público un valor de enumerado. Los dos en [contracts/](./contracts/) | ✅ |
| X. Datos declarativos versionados | Hosts, rutas y versiones son datos con su caso en el corpus; MINOR. Ningún código publicado cambia de significado | ✅ |
| Restricciones (rendimiento, i18n) | Coste lineal y despreciable; textos en es, en y de, con la prueba de mismas claves y la lista de revisión de la 014 | ✅ |

**Resultado de la puerta (antes de la fase 0)**: PASA, sin infracciones que justificar.

**Revisión tras la fase 1**: PASA. La fase 0 hizo dos precisiones a la spec, ya incorporadas:

- **FR-005** pedía «el mismo código» que el destino de un envoltorio hoy. Ese texto no lleva el
  destino, que en Proofpoint no se lee en el valor: va con un código nuevo, su variante con el destino
  decodificado ([R5](./research.md)).
- **FR-011** admitía «la limpieza que se aplique al propio enlace» en uno ilegible. En la v3, la
  consulta del enlace forma parte del texto codificado, y limpiarla cambiaría lo que Proofpoint
  envolvió: sale tal como llegó ([R5](./research.md)).

Y deja tres detalles del formato a los enlaces reales, antes de implementar los decodificadores
([R6](./research.md)): el orden del porcentaje en la v3, la tabla de `**X` y el `$` final. T004 los
decidió el 2026-12-15: el porcentaje como el script de Proofpoint; `**X` con sus valores, pero en bytes
y no en caracteres, porque un enlace real lo contradice; y el `$` no se exige
(`validation/real-links.md`).

## Project Structure

### Documentation (this feature)

```text
specs/015-proofpoint-unwrap/
├── plan.md              # Este fichero
├── research.md          # Fase 0: R1–R8
├── data-model.md        # Fase 1
├── quickstart.md        # Fase 1
├── contracts/           # Fase 1
│   ├── catalog-data.md     # Esquema, tres reglas de wrappers.json y la fila de levels.json
│   └── api-contract.md     # /v1 1.18.0 y los cuatro códigos nuevos
├── checklists/requirements.md
├── spec.md
├── validation/          # real-links.md, en la implementación
└── tasks.md             # /speckit-tasks, no lo crea /speckit-plan
```

### Source Code (repository root)

Solo se muestran los ficheros nuevos (`+`) o modificados (`~`), con la historia entre corchetes.

```text
packages/
├── core/
│   ├── src/
│   │   ├── codes.ts                      ~ [US1,US2] los cuatro códigos nuevos
│   │   └── tools/
│   │       ├── clean/
│   │       │   ├── catalog.ts            ~ [US1] WrapperRule.encoding, WrapperEncoding
│   │       │   ├── proofpoint.ts         + [US1] decodeProofpoint(version, text)
│   │       │   ├── wrapper.ts            + [US1] readWrapper(url, catalog)
│   │       │   └── clean.ts              ~ [US1] unwrapOnce usa readWrapper; ilegible, sin cambios
│   │       ├── explain/
│   │       │   └── index.ts              ~ [US2] parte wrapper-encoded, aviso wrapper-unreadable,
│   │       │                               sin partes ni avisos de consulta sobre la cola de la v3
│   │       └── check/
│   │           ├── local.ts              ~ [US2] realDomain del enlace ilegible
│   │           └── level.ts              ~ [US2] check.item.real-domain.unreadable
│   └── tests/
│       ├── fixtures/proofpoint.json      + [US1] enlaces reales y sus versiones rotas (R6)
│       └── unit/
│           ├── proofpoint.test.ts        + [US1]
│           ├── clean.test.ts             ~ [US1]
│           ├── explain/wrapper.test.ts   + [US2]
│           └── check/local.test.ts       ~ [US2]
├── rules/
│   ├── schema/rule.schema.json           ~ [US1] match.encoding; params vacío solo con v3
│   ├── build/compile.ts                  ~ [US1] compila encoding y rechaza uno desconocido
│   ├── data/wrappers.json                ~ [US1] wrapper.proofpoint-v1, -v2, -v3
│   ├── data/check/levels.json            ~ [US2] fila wrapper-unreadable
│   ├── package.json, catalog.lock.json   ~ versión MINOR y lock
│   └── tests/corpus/urls.json            ~ [US1] cuatro casos
├── contracts/
│   ├── src/v1/explain.ts                 ~ [US2] SIGNAL_IDS
│   ├── src/openapi.ts                    ~ 1.18.0 y su descripción
│   └── openapi.json                      ~ regenerado
├── sdk/src/generated/openapi.ts          ~ regenerado
└── i18n/src/{es,en,de}.json              ~ [US1,US2] cuatro textos cada uno

apps/
├── api/tests/
│   ├── contract/explain.test.ts          ~ [US2] aviso nuevo
│   ├── contract/reputation.test.ts       ~ versión del catálogo
│   └── fixtures/check/reference.json     ~ [US2] legible engañoso e ilegible
└── web/
    ├── src/results/ExplainResult.vue     ~ [US2] si pinta el destino de la parte nueva aparte
    └── tests/e2e/…                       ~ [US1,US2] Proofpoint sin red

specs/001-mvp-url-toolkit/contracts/openapi.yaml  ~ enumerado de Signal
specs/014-swiss-german-ui/validation/translation-review.md  ~ cuatro claves de
docs/compendio-acortadores-redirecciones.md   ~ fila de la técnica 7.2 y candidata R7 (FR-012)
```

**Structure Decision**: el monorepo existente, sin paquetes ni carpetas de primer nivel nuevas. Los
decodificadores van en `tools/clean/`, junto a `matchWrapperRules`, porque desenvolver es de Smart
Cleaner y las otras dos herramientas ya importan de ahí.

## Complexity Tracking

Sin infracciones de la constitución que justificar.
