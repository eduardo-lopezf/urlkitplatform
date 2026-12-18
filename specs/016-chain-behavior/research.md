# Research: Lo que dice el recorrido de una cadena

Fase 0 de la 016. Cada decisión, con su razón y lo que se descartó. Las referencias al código son las
del 2026-12-17 (contrato `/v1` 1.19.0, catálogo 1.12.0).

## R1 — Dónde se decide: `inspect()` en el núcleo, con lo que ya entrega el adaptador

**Decision**: las tres señales se calculan en `packages/core/src/tools/inspect/logic.ts`, dentro de
`inspect()`, a partir de lo que `fetchHop` ya devuelve (`HopResponse`: estado, `Location`, HTML de los
`2xx` y cabeceras desde la 013). El adaptador (`apps/api/src/inspect/fetch-hop.ts`) no cambia.

**Rationale**:

- Es la regla 3 del proyecto: interpretar una cadena es lógica del núcleo.
- `inspect()` es el único punto por el que pasan Redirect Inspector, la sonda de cadena de la v2
  (`apps/api/src/probes/chain.ts`), URL Reputation, la fase 2 de Smart Check y `batch-worker`, así que
  todos reciben las señales sin tocarlos uno a uno.
- Las cabeceras ya llegan al núcleo en `HopResponse.headers` (013 research R4), para todas las
  respuestas y no solo los `2xx`: R6 no necesita nada del adaptador.

**Alternatives considered**:

- *Calcular R4 en la web a partir de los saltos*: funcionaría en Redirect Inspector, pero Smart Check y
  los clientes de la API lo tendrían que repetir, y la API no lo devolvería. Descartado.
- *Que el adaptador entregue un booleano `setCookie`*: más estrecho que pasar las cabeceras, pero ya se
  pasan enteras y añadir un campo a la frontera no aporta nada. Descartado.

## R2 — R4: qué se cuenta

**Decision**: `domains` es el número de valores distintos de `siteOf(hop.url)` sobre **todos** los
saltos de la cadena, en el orden en que se pidieron. `siteOf` es la función que ya decide la marca
`domain-change` (dominio registrable, o el host si no lo hay, como en una IP). Un salto bloqueado
cuenta, porque su URL está en la lista de saltos. El `Location` del último salto de un bucle no se
cuenta por separado: es una URL ya visitada.

**Rationale**:

- Usar `siteOf` garantiza que el recuento y las marcas no se contradigan: con `n` marcas
  `domain-change` en una cadena sin vueltas a un dominio anterior, `domains` es `n + 1`.
- Contar valores distintos, y no cambios, hace que `a → b → a` dé 2 (edge case de la spec).

**Alternatives considered**:

- *Contar las marcas `domain-change`*: da 2 en `a → b → a`, que es el número de cambios, no de sitios.
  Descartado.
- *Contar solo los saltos hasta el destino, sin el bloqueado*: escondería justo el salto al que no se
  dejó ir. Descartado.

## R3 — R4: dónde se muestra y con qué umbral

**Decision**: el campo viaja siempre (entero ≥ 1). La web lo muestra solo cuando es 2 o más: en
Redirect Inspector junto al resumen («Pasa por 3 sitios distintos»), y en Smart Check dentro de «Dónde
termina». HTTP Headers, Metadata y Security Analysis no lo muestran: ya pintan la cadena a su manera y
el recuento no cambia su análisis.

**Rationale**: con 1 no hay nada que notar (FR-002, FR-003). Los clientes de la API reciben siempre el
número, sin tener que distinguir «ausente» de «1».

**Alternatives considered**: *omitir el campo cuando es 1*: obliga a cada cliente a tratar el ausente.
Descartado.

## R4 — R6: forma del bucle por cookie en el contrato

**Decision**: un motivo de fin nuevo, `cookie-loop`, en `StopReason`, y un código en el último salto,
`inspect.cookie-loop`, como hizo la 013 con `challenge` y `computed-redirect`. La cadena con
`cookie-loop` lleva `final: null`.

**Rationale**:

- Smart Check decide el nivel por condiciones de la cadena (`chainConditions`, `levels.json`); un motivo
  propio se traduce en una condición propia sin mirar códigos de error.
- Security Analysis (`security/index.ts`) y URL Reputation (`reputation/index.ts`) ya tratan como
  «incompleto» todo lo que no es `final`, o tienen una lista explícita a la que se añade.
- La 013 ya añadió dos valores a `StopReason` en una MINOR (1.14.0), y el contrato avisa de que los
  clientes deben aceptar valores que no conocen.
- `final: null`: un bucle por cookie no llegó a ninguna página que sea el destino, igual que
  `challenge`. Hoy `loop` devuelve como `final` la última URL pedida; mantenerlo para `cookie-loop`
  daría a Smart Check un «destino» que no lo es.

**Alternatives considered**:

- *Mantener `loop` y añadir solo el código en el salto*: un cliente que ya trata `loop` seguiría
  correcto, pero Smart Check tendría que leer el código del último salto para cambiar el nivel, y el
  texto de fin de la web también. Dos sitios con lógica especial en lugar de ninguno. Descartado.
- *Una marca por salto `sets-cookie`*: devolvería al cliente un dato sobre cookies que no necesita y
  que FR-013 prefiere no exponer. Descartado.

## R5 — R6: qué es «el bucle» y qué cuenta como cookie

**Decision**:

- `seen` pasa de `Set` a `Map<loopKey, índice del salto>`. Cuando el destino resuelto ya se visitó, el
  bucle son los saltos desde ese índice hasta el actual, ambos incluidos.
- Una respuesta «fijó una cookie» si alguna de sus cabeceras se llama `set-cookie`, sin distinguir
  mayúsculas, sea cual sea su valor (también vacío). No se lee el valor.
- Si alguna respuesta del bucle fijó una cookie y todos sus saltos son redirecciones HTTP (`permanent`,
  `temporary` o `refresh-header`), el fin es `cookie-loop`; si no, `loop`, como hoy. La condición de
  los saltos HTTP se añadió el 2026-12-17, tras T039 (ver abajo).
- El núcleo lo guarda solo en una variable local de `inspect()`: no entra en `Hop` ni en
  `RedirectChain`.

**Rationale**:

- El caso típico (compendio, 3.4) es un sitio que responde `302` a sí mismo con `Set-Cookie`. El bucle
  `A → A` tiene un solo salto, y ese salto la fijó.
- Limitarlo a las respuestas del bucle evita el falso caso de la spec (escenario 4 de la US2): una
  cookie fijada antes del bucle no lo explica.
- Mirar solo el nombre cumple FR-013 sin más: no hay valor que filtrar porque no se lee.

**Alternatives considered**:

- *Cualquier `Set-Cookie` en toda la cadena*: más casos, pero da «exige cookies» a bucles que nada
  tienen que ver con la cookie de un salto anterior. Descartado.
- *Exigir además que el bucle sea a la misma URL*: deja fuera `A → B → A` con la cookie en `B`, que la
  spec incluye. Descartado.
- *Cualquier tipo de salto en el bucle* (la decisión inicial): T039 solo encontró en 85 sitios reales
  un bucle por cookie, `www.chase.com`, y era de dos redirecciones por script de elección de idioma
  (`/` → `/espanol` → `/`), que un navegador no ejecuta juntas. En un salto por script la cookie no
  vuelve en una redirección, así que decir «exige cookies» explica peor que «bucle». Descartado el
  2026-12-17 por decisión de la persona.

## R6 — R3: qué salto «se comporta como un acortador»

**Decision**: un salto lleva la marca `shortener-like` cuando cumple todo esto:

1. Es una redirección HTTP con destino: `hop.type` es `permanent` o `temporary`, es decir, `301`, `302`,
   `303`, `307` o `308` con `Location`. La spec citaba cuatro; el `303` se añade porque Redirect
   Inspector lo sigue igual y algunos acortadores lo usan (precisión de FR-020).
2. Lleva la marca `domain-change`: el destino es de otro dominio registrable.
3. Su host no está en `catalog.shorteners`, con la misma normalización que `isShortener` (sin `www.`):
   uno listado ya se reconoce por su nombre (spec, aclaraciones).
4. Su ruta es **corta**:
   - tiene 1 o 2 segmentos no vacíos (`/abc`, `/r/abc`), nunca la raíz;
   - mide como mucho **24** caracteres sin la barra inicial, sin contar la consulta ni el fragmento;
   - ningún segmento contiene un punto (no es un fichero, como `/index.html`);
   - el primer segmento no es una etiqueta de idioma o región (`es`, `en-us`, `pt-BR`: de 2 a 3 letras
     y un sufijo opcional de 2 a 4), que es la redirección de idioma del edge case de la spec. Solo el
     primero (precisado al implementar, 2026-12-17): mirar todos rechazaba `/r/abc`, el caso de un
     acortador con prefijo.
5. Vale para **cualquier salto** de la cadena (FR-021, decisión de la persona).

La consulta no cuenta: un enlace corto compartido a menudo lleva `utm_*` añadidos.

**Rationale**:

- La raíz excluida quita el falso positivo más común, el alias de dominio (`marca.com` → `marca.es`),
  que es una redirección legítima de dominio entero, no un enlace corto.
- Los 37 acortadores de la lista son la muestra de cómo son sus rutas: `bit.ly/3xAmPlE` (7),
  `tinyurl.com/2p8k4zfx` (8), `t.co/aBcDeFgHiJ` (10), `wa.me/5215512345678` (13), `youtu.be/…` (11). Los
  de marca usan palabras (`go.example.com/oferta`) o un prefijo (`exm.pl/r/abc`). 24 caracteres y dos
  segmentos cubren todos con margen.
- Los umbrales son una heurística, no un estándar: viven en código como constantes nombradas, con una
  prueba que los fija, como `TOKEN_ENTROPY` de la 012. Si SC-004 no se cumple, se ajustan con la medida
  registrada, como allí.

**Alternatives considered**:

- *Solo el primer salto*: lo que proponía el compendio. La persona decidió cubrir todos (spec,
  aclaraciones).
- *Mirar si la ruta «parece aleatoria» (entropía, mezcla de mayúsculas y cifras)*: deja fuera los de
  marca con palabras, que son justo los que la lista no conoce. Descartado.
- *Leer el cuerpo del `3xx` para comprobar que está vacío*: el analizador no lo lee (001 FR-033) y casi
  todos los servidores mandan un cuerpo mínimo igual. La spec lo deja fuera (Assumptions).
- *Umbrales como datos del catálogo*: no son reglas revisables por sitio, sino la definición de una
  señal; cambiarlos es cambiar el código de la señal. Descartado, como en la 012 (research R2).

**Resultado (2026-12-17)**: medida con enlaces reales (T054), la regla no cumple SC-004: 30 de 35
acortadores no listados (86 %), pero también 19 de 29 enlaces legítimos (66 %). Los falsos positivos son
cambios de dominio o alias que conservan la ruta (`twitter.com/nasa` → `x.com/nasa`), con la misma forma
que un acortador. Ninguna constante los separa, y «no marcar si el destino repite un segmento de la
ruta» deja los acortadores en el 51 %. La etapa C se retiró de la 016 y este código no está en el árbol.

## R7 — Smart Check: condiciones y efectos

**Decision**: dos filas nuevas en `packages/rules/data/check/levels.json` y dos valores nuevos de
`ChainCondition`:

| Fila | Cuándo | Efecto | Apartado | Herramienta | Etapa |
|---|---|---|---|---|---|
| `chain-cookie-loop` | `{ "chain": "cookie-loop" }` | `incomplete` | `destination` | `inspect` | B |
| `shortener-like` | `{ "chain": "shortener-like" }` | `info` | `hidden-destination` | `inspect` | C |

`chainConditions` añade `cookie-loop` cuando `stopReason` lo es, y `shortener-like` cuando algún salto
lleva la marca. R4 no entra en la tabla: no es una condición sino un dato, y nunca cambia el nivel
(FR-003). `destination` de `CheckResult` gana `domains`.

**Rationale**: es como se añadieron `chain-challenge` y `chain-computed-redirect` (013). `incomplete`
para el bucle por cookie es la decisión de la persona (spec, FR-012). `info` para R3, en el mismo
apartado que el acortador listado de la fase 1 (`shortener`), porque dice lo mismo: el enlace ocultaba
su destino.

**Alternatives considered**: *mostrar R3 solo en Redirect Inspector*: en Smart Check la fase 2 ya
muestra el destino, pero saber que el primer enlace era un acortador ayuda a entender por qué la fase 1
no avisó. La spec lo pide (FR-023).

## R8 — Versiones y entrega

**Decision**:

| Etapa | Contrato `/v1` | Catálogo de reglas | Por qué |
|---|---|---|---|
| A (R4) | 1.20.0 | sin cambio | `RedirectChain.domains` y `CheckResult.destination.domains`, campos nuevos |
| B (R6) | 1.21.0 | 1.13.0 | `StopReason` + `cookie-loop`, código `inspect.cookie-loop`; fila de `levels.json` |
| C (R3) | 1.22.0 | 1.14.0 | `HopFlag` + `shortener-like`; fila de `levels.json` |

Las versiones son las siguientes libres en el momento de escribir; si otra feature toma una antes, cada
etapa usa la siguiente MINOR libre. `URLkit-Report-Format` no cambia: el CSV no gana columnas y `stop`
solo recibe un valor nuevo, como en la 013. Los resultados guardados no se recalculan (FR-033): la web
trata `domains` como opcional al pintar una entrada del historial o un lote.

**Rationale**: cada etapa se publica sola (spec, «Etapas»), y cada una solo añade campos y valores,
como las tres etapas de la 012.

**Alternatives considered**: *una sola MINOR al final*: obligaría a esperar a R3, la etapa con más
riesgo, para publicar R4. Descartado.
