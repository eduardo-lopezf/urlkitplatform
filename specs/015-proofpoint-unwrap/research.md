# Research: Desenvolver los enlaces de Proofpoint URL Defense

Fase 0 del plan de la 015. Cada decisión con su razón y sus alternativas. Lo comprobado contra el
código está a fecha de 2026-12-15 (catálogo de reglas 1.11.0 sin publicar, contrato 1.17.0); lo
comprobado contra terceros cita su fuente.

## R1 — El formato de cada versión

**Decision**: se sigue **el decodificador que publica la propia Proofpoint**, `urldecoder.py` 3.0.1
(2019, «Copyright Proofpoint Inc», GPL v3), enlazado desde su página de ayuda
[How do I decode a rewritten URL?](https://help.proofpoint.com/Threat_Insight_Dashboard/Concepts/How_do_I_decode_a_rewritten_URL%3F).
La página no describe el algoritmo; el script, sí. Lo que dice, por versión:

- **Hosts**: `urldefense.com` y `urldefense.proofpoint.com`, con la versión en el primer segmento de
  la ruta (`/v1/`, `/v2/`, `/v3/`). El script acepta cualquier versión en cualquiera de los dos.
- **Versión 1**: el destino es el valor de `u`, hasta `&k=`. Se decodifica el porcentaje y después
  las entidades HTML (`&amp;` → `&`). No hay sustitución propia.
- **Versión 2**: el destino es el valor de `u`, hasta `&d=` o `&c=`. Primero `-` → `%` y `_` → `/`;
  después se decodifica el porcentaje y luego las entidades HTML. Así `https-3A__example.net_a-2Db`
  da `https://example.net/a-b`.
- **Versión 3**: `v3/__<URL>__;<sustituidos>!<datos del servicio>$`.
  - Si la URL empieza por `esquema:/` seguido de algo que no es `/`, se le añade la segunda barra.
  - La URL se decodifica del porcentaje **antes** de sustituir.  - Cada `*` de la URL es un byte que Proofpoint quitó, y `**X` es una tira de ellos. Los bytes
    quitados van, en orden, en `<sustituidos>`: base64 con el alfabeto de URL (`-` y `_`), sin
    relleno.
  - `*` toma un byte. `**X` toma tantos como diga `X` en la tabla `A`=2, `B`=3 … `Z`=27, `a`=28 …
    `z`=53, `0`=54 … `9`=63, `-`=64, `_`=65, sin dividir. Cuenta **bytes UTF-8**: el script de
    Proofpoint cuenta caracteres, y un enlace real lo contradice (abajo). El resultado entero se
    decodifica como UTF-8 al final, porque una tira puede partir un carácter.
  - No hay decodificación de entidades HTML.

Los ejemplos de la [API de decodificación](https://help.proofpoint.com/Threat_Insight_Dashboard/API_Documentation/URL_Decoder_API)
de Proofpoint encajan con esto: el de v2 da
`https://media.mnn.com/assets/images/2016/06/jupiter-nasa.jpg.638x0_q80_crop-smart.jpg`, y el de v3,
`…/search?q=a*test&gs=ps__;Kw!…$`, da `…/search?q=a+test&gs=ps` (`Kw` es `+`).

**Rationale**: FR-002 pide el formato «tal como Proofpoint lo documenta», y el único documento suyo
que lo concreta es ese script. Las dos implementaciones públicas que se consultaron discrepan entre sí
y con él en la tabla de `**X`: un *gist* (`OVlasiuk/urldec.py`, GPL v3) divide el valor entre dos, y
[cardi/proofpoint-url-decoder](https://github.com/cardi/proofpoint-url-decoder) (CC0) lo cuenta en
bytes UTF-8. Con `**D` darían 2 caracteres, 5 bytes y, según Proofpoint, 5 caracteres. Los enlaces
reales dan la razón a cardi (abajo).

**Comprobado el 2026-12-15 con enlaces reales** ([R6](#r6--la-comprobación-contra-enlaces-reales),
`validation/real-links.md`):

- **El orden del porcentaje en la v3** es el del script: Proofpoint sustituye todo `%` del destino
  por `*`, así que no queda ninguno literal y decodificar antes no cambia ningún destino real.
  Decodificar después sí estropearía los `%XX` del propio destino.
- **La tabla de `**X`** tiene los valores del script, sin dividir (`**A` 2, `**D` 5, `**_` 65, en
  las pruebas de cardi), pero **en bytes UTF-8**: un enlace real con «í» (`**A` y `w60`, incidencia 7
  de cardi) solo se lee así. Es el único punto en que el script de Proofpoint se equivoca y se le
  corrige.
- **El `$` final no se exige**: un archivo de correo lo deja fuera del vínculo con el destino entero,
  y el `$` puede ir sin sustituir dentro del destino. Delimitan `__;` y el `!` de los sustituidos.
- **Una sola barra tras `https:`** es frecuente en enlaces reales: la reparación es necesaria.

**Alternatives considered**:

- *Usar la API de decodificación de Proofpoint*: envía el enlace a un tercero y pide credenciales de
  cliente. Lo prohíben FR-002 y el Principio V.
- *Seguir el código de cardi* (CC0, sin problema de licencia): discrepa del de Proofpoint. Gana el del
  fabricante, y los enlaces reales deciden.

## R2 — Cuándo una decodificación es «coherente» (FR-003)

**Decision**: un enlace de Proofpoint solo se desenvuelve si **todo** esto se cumple. Si falla algo,
el destino «no se puede leer» (FR-011):

1. El texto tiene la forma completa de su versión: `u` presente y no vacío (v1 y v2); en v3, `__`,   `__;` y el `!` que cierra los sustituidos. El `$` final no se exige (abajo).
2. Las secuencias `%XX` son válidas, y en v3 los sustituidos son base64 de URL válido que da UTF-8
   válido (decodificador estricto, sin reemplazar bytes).
3. En v3, cada `**X` tiene su `X` en la tabla, y **los bytes sustituidos se gastan exactamente**:
   ni faltan para algún `*`, ni sobran al terminar.
4. El resultado es una URL absoluta `http` o `https` que el núcleo analiza sin error.

**Rationale**: el script de Proofpoint no comprueba 1, 3 ni 4: con caracteres de menos produce un
destino cortado, y con bytes de más los ignora. Para quien lo usa a mano basta; aquí un destino
mal leído se mostraría como «el sitio real», justo lo que FR-003 prohíbe. Los cuatro controles son
baratos y no rechazan ningún enlace bien formado.

**Alternatives considered**:

- *Ser tan permisivo como el script*: da destinos parciales sin avisar. Descartado por FR-003.
- *Exigir el `$` final*: era la primera decisión. Los enlaces reales la descartaron: un archivo de
  correo lo deja fuera del vínculo y el destino está entero (`validation/real-links.md`, #18 y #19).
  Un enlace cortado después del `!` tiene el destino completo; uno cortado antes no se lee.

## R3 — Sobre qué texto se decodifica

**Decision**: sobre **el texto tal como llegó** (`ParsedUrl.input`, ya recortado), no sobre `href`
ni sobre las partes analizadas.

- En v3 el destino no cabe en la ruta del enlace: su `?` queda literal, así que su consulta acaba en
  la consulta del enlace de Proofpoint, con los sustituidos y los datos del servicio pegados al
  último parámetro. Se toma todo lo que va desde `/v3/__` hasta el final.
- En v1 y v2 se toma el valor de `u` **sin decodificar** del texto de la consulta, porque la
  sustitución de `-` y `_` va antes del porcentaje.

**Rationale**: `href` es la URL ya normalizada por el estándar WHATWG, que cambia `\` por `/` en la
ruta, quita tabuladores y saltos y codifica caracteres. Cualquiera de esos cambios puede alterar el
destino reconstruido (FR-003). `input` es lo que Proofpoint escribió.

**Alternatives considered**: *usar `path.raw` y la consulta analizada*, como los demás envoltorios.
No sirve para la v3, cuyo destino se reparte entre ruta, consulta y fragmento del enlace exterior.

## R4 — El catálogo: tres reglas de envoltorio con `encoding`

**Decision**: las reglas de envoltorio (`kind: "wrapper"`) ganan un campo opcional `match.encoding`,
con tres valores: `proofpoint-v1`, `proofpoint-v2` y `proofpoint-v3`. Tres reglas nuevas en
`packages/rules/data/wrappers.json`:

| Regla | Hosts | Ruta | Parámetros | `encoding` |
|---|---|---|---|---|
| `wrapper.proofpoint-v1` | `urldefense.com`, `urldefense.proofpoint.com` | `/v1/url` | `u` | `proofpoint-v1` |
| `wrapper.proofpoint-v2` | los mismos | `/v2/url` | `u` | `proofpoint-v2` |
| `wrapper.proofpoint-v3` | los mismos | `/v3/*` | ninguno | `proofpoint-v3` |

Plataforma «Proofpoint URL Defense» y motivo `clean.reason.wrapper`, el de todos los envoltorios. El
esquema permite `params` vacío solo con `encoding: "proofpoint-v3"`, que lleva el destino en la ruta.
Cada regla, su caso en el corpus. Es una versión **MINOR** del catálogo: la siguiente libre al
publicar (1.12.0 si la 1.11.0 sale antes).

**Rationale**: FR-007 separa lo que es dato (qué hosts y rutas son de Proofpoint y qué versión llevan)
de lo que es comportamiento (cómo se lee cada versión). El valor de `encoding` nombra un decodificador
del núcleo; el núcleo no conoce hosts. Una regla por versión deja que el corpus, el *lock* y las
pruebas de firmas de la 1.11.0 traten cada una por separado.

**Hosts que no entran**: `urldefense.us` aparece en el código de cardi, pero no en el de Proofpoint
ni en su documentación. Spec, Edge Cases: solo los que Proofpoint documenta. Entra si
[R6](#r6--la-comprobación-contra-enlaces-reales) encuentra un enlace real y una fuente de Proofpoint.

**Alternatives considered**:

- *Un `kind` nuevo* (`encoded-wrapper`): duplicaría el índice por host, la búsqueda por ruta y su
  sitio en `clean`, Explain y Smart Check, que ya funcionan con envoltorios. Descartado.
- *Una sola regla con la versión deducida de la ruta*: el dato «qué ruta es qué versión» quedaría en
  el código. Descartado por FR-007.
- *Decodificar sin catálogo, por el host*: rompe el Principio X y la regla 2 del proyecto.

## R5 — Qué dice cada herramienta

**Decision**: una sola función del núcleo, `readWrapper(url, catalog)`, reconoce el envoltorio y
devuelve **legible** (regla y destino), **ilegible** (regla) o **nada**. La usan las tres
herramientas, que hoy repiten `matchWrapperRules` cada una a su manera.

- **Smart Cleaner** (FR-001, FR-004, FR-011):
  - Legible: el destino entra en el bucle de envoltorios que ya existe (`unwrapOnce`), con su
    elemento `wrapper` en lo eliminado y la limpieza de siempre después, también para un Safe Links
    que envuelve a Proofpoint o al revés.
  - Ilegible: el enlace sale **tal como llegó**, sin quitar ningún parámetro. En la v3, la consulta
    del enlace exterior es parte del texto codificado, y quitar `utm_source` de ella cambiaría lo que
    Proofpoint envolvió. Precisa FR-011, que admitía «la limpieza que se aplique al propio enlace».
- **Explain URL** (FR-005, FR-010, FR-011):
  - Legible: la parte que lleva el destino se describe con el código nuevo
    `explain.part.wrapper-encoded`, con `{platform}`, `{destination}` y `{domain}`, el dominio
    registrable del destino. En v1 y v2 es el parámetro `u`; en v3, todo lo que va tras `/v3/`, como
    **una sola parte**, sin desglosar la consulta del enlace exterior en parámetros.
  - Ni los datos del servicio (`d`, `c`, `r`, `m`, `s`, `e`, `k` y la cola `!…$` de la v3) ni la
    consulta del enlace exterior se listan como partes. Los avisos que leen la consulta (`payload-*`,
    `secret-*`) tampoco miran esa cola.
  - Ilegible: el aviso informativo nuevo `wrapper-unreadable`, con `{platform}`, y la parte se
    describe como «destino de Proofpoint que no se puede leer», sin su valor.
- **Smart Check, fase 1** (FR-006, FR-011):
  - Legible: igual que un envoltorio del catálogo hoy (011 research R11). `wrapped` con la
    plataforma, el destino y su dominio, y el destino pasa por las filas de la fase 1.
  - Ilegible: la fila nueva `wrapper-unreadable` de `levels.json` (información, punto «destino
    oculto», herramienta Redirect Inspector, como `shortener`). El punto «sitio real» dice que no se
    sabe a dónde lleva (`check.item.real-domain.unreadable`), no «el sitio real es urldefense.com».
  - El nivel sale «falta comprobar a dónde lleva» sin tocar `checkLevel`: en la fase 1 todo lo que no
    es rojo ni amarillo lo es.
- **Smart Check, fase 2, y Redirect Inspector**: sin cambios. Siguen el enlace tal como llegó
  (FR-006, Assumptions).

**Rationale**:

- Una función para las tres cumple «la misma regla que Smart Cleaner» de 001 FR-051a y 011 FR-013, y
  evita que una lea un destino que otra no.
- En v3 la consulta del enlace exterior mezcla la del destino con los datos del servicio. Listarla
  como parámetros enseñaría la firma entera (FR-010), y daría avisos `secret-token` y
  `payload-repeated-param` sobre algo que no es la consulta de nadie.

**Alternatives considered**:

- *Reutilizar `explain.part.param.wrapper-destination`* (FR-005 decía «el mismo código»): su texto no
  lleva el destino, que en Proofpoint no se lee en el valor. El código nuevo es su variante con el
  destino decodificado. Se corrige FR-005.
- *Un aviso en Smart Cleaner para el enlace ilegible*, como `clean.notice.cloaked-link`: la spec no lo
  pide. Queda para otra decisión.

## R6 — La comprobación contra enlaces reales

**Decision**: antes de implementar los decodificadores (Assumptions de la spec, como 013 T030), se
reúne un conjunto de **al menos 20 enlaces reales**, las tres versiones, y se anota en
`validation/real-links.md`:

- **Origen**: enlaces de Proofpoint publicados en sitios públicos (archivos de listas de correo,
  gestores de incidencias, foros), donde quien los pegó dejó el contexto. Solo se guardan los que
  llevan a páginas públicas. Por cada uno: su fuente, su versión y su destino esperado.
- **Destino esperado**: el que da el script de Proofpoint ejecutado en local como referencia, sin
  incorporarlo al repositorio, y comprobado a mano contra el contexto. Descargarlo se pide antes a la
  persona.
- **Lo que tiene que cubrir**: caracteres sustituidos con `*` y con `**X`, consulta, fragmento, un
  `%XX` en el destino y caracteres no ASCII (SC-001). Si no aparece algún caso, se dice.
- **Lo que decide**: el orden del porcentaje en la v3, la tabla de `**X` y el `$` final
  ([R1](#r1--el-formato-de-cada-versión), [R2](#r2--cuándo-una-decodificación-es-coherente-fr-003)).
  Si los enlaces reales contradicen el script de Proofpoint, ganan los enlaces y se corrige esta
  investigación.
- **Los ≥ 10 mal formados** de SC-002 se obtienen de los reales: cortados en cada parte, con un
  sustituido de más y de menos, con base64 inválido y con `u` vacío.

El conjunto queda como prueba del núcleo, `packages/core/tests/fixtures/proofpoint.json`.

**Rationale**: no hay especificación pública del formato, y las tres implementaciones discrepan. Sin
enlaces reales, SC-001 solo probaría que el código hace lo que el código dice.

**Alternatives considered**: *generar los enlaces con una cuenta de Proofpoint*. No hay cuenta, y
sería un servicio de terceros con datos del proyecto. Si la persona tuviera acceso, sus enlaces
valdrían igual.

## R7 — Versiones

**Decision**:

- **Catálogo**: MINOR, tres reglas, el campo `encoding` en el esquema y la fila `wrapper-unreadable`
  de `levels.json`.
- **Contrato `/v1`**: 1.18.0, MINOR. Crece `SIGNAL_IDS` con `wrapper-unreadable`; ningún campo
  cambia de forma.
- **Códigos nuevos** del núcleo: `explain.part.wrapper-encoded`, `explain.signal.wrapper-unreadable`,
  `check.reason.wrapper-unreadable` y `check.item.real-domain.unreadable`. Sus textos van en es, en y
  de, y los de `de` entran en la lista de revisión de la 014 (T040).

**Rationale**: es el mismo patrón que la 012, en la que cada aviso nuevo fue una MINOR del contrato.
`wrapped` no se vuelve anulable en sus campos, que sería romper a un cliente tipado: el enlace
ilegible se dice con la condición y el punto de la lista.

## R8 — Licencia y rendimiento

**Decision**:

- **Licencia**: ninguna línea del script de Proofpoint (GPL v3) ni del *gist* (GPL v3) entra en el
  repositorio (FSL-1.1-ALv2). Se implementa el formato descrito en [R1](#r1--el-formato-de-cada-versión),
  con pruebas propias y los enlaces reales de [R6](#r6--la-comprobación-contra-enlaces-reales).
- **Rendimiento**: cada decodificador recorre el texto una vez. Frente al análisis que Smart Cleaner y
  la fase 1 ya hacen, no se nota (SC-005), y se mide con las pruebas de tiempo que ya existen.

**Rationale**: un formato no tiene autor; su implementación concreta, sí. Copiarla mezclaría
licencias.
