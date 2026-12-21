# Feature Specification: El seguimiento dentro del fragmento

**Feature Branch**: `018-fragment-tracking`

**Created**: 2026-12-20

**Status**: Draft

**Input**: User description: "Candidata T4 del compendio de seguimiento
(`docs/compendio-seguimiento-enlaces.md`, técnica 7): Smart Cleaner quita también los parámetros de
seguimiento catalogados que van dentro del fragmento de la URL (por ejemplo
`https://example.com/#utm_source=x&utm_medium=y` o `#xtor=RSS-1`), solo cuando el fragmento tiene
forma de consulta `clave=valor&…` y solo con nombres del catálogo de reglas, igual que en la consulta y
con los mismos modos `safe`/`max`. El riesgo: las aplicaciones de una sola página usan el fragmento
como ruta (`#/ruta?x=1`, `#!/…`), y un fragmento de texto (`#:~:text=`) no es seguimiento y se
conserva. Lo no catalogado se conserva (001 FR-013). Enmienda la 001 (FR-010, Smart Cleaner no tocaba
el fragmento) y quizá precisa Explain URL y URL Diff; sin red, sin herramientas ni endpoints nuevos.
Explicar qué se quitó y de dónde (consulta o fragmento)."

## Alcance de esta especificación

| Qué pasa hoy | Qué cambia |
|---|---|
| Smart Cleaner no mira lo que va detrás de `#`: `https://example.com/#utm_source=boletin&utm_medium=email` sale «limpio» con el seguimiento intacto | Si el fragmento tiene **forma de consulta**, los parámetros **del catálogo** se quitan como en la consulta, cada uno con su regla, su motivo y **dónde estaba** |
| Explain URL describe el fragmento entero, sin decir que lleva seguimiento | Describe cada parámetro catalogado del fragmento con su plataforma, como en la consulta |
| URL Diff, con «ignorar parámetros de seguimiento», solo los ignora en la consulta | Los ignora también en un fragmento con forma de consulta |

El origen, con sus ejemplos, está en `docs/compendio-seguimiento-enlaces.md` (técnica 7 y candidata
T4 del anexo A), que esta spec no sustituye.

**Por qué**: mover el identificador al fragmento **esquiva las listas de limpieza**, que miran la
consulta, y además no llega al servidor, así que solo lo lee el JavaScript de la página. Hay
herramientas de analítica que lo admiten a propósito (Google Analytics, con su opción para leer las
`utm_*` del fragmento; AT Internet / Piano, con `#xtor=`). Es la última candidata sin hacer de ese
compendio, y la única de las que cambian lo que hace Smart Cleaner.

**Esta spec enmienda la 001** (Smart Cleaner, FR-010 y FR-014; Explain URL, FR-051; URL Diff, FR-041)
y, de paso, lo que de Smart Cleaner usa la fase 1 de **Smart Check** (011). No añade herramientas,
endpoints, reglas del catálogo ni peticiones de red.

**Lo que no cambia**:

- **Solo se quita lo catalogado** (001 FR-013). Lo que no está en el catálogo se conserva, también
  en el fragmento.
- **El catálogo es el mismo**: las mismas reglas, con su alcance por dominio, su modo y sus
  excepciones funcionales, valen igual en la consulta y en el fragmento. No hay reglas «solo para el
  fragmento».
- **Todo ocurre en el navegador** (001 FR-006): el enlace no sale del dispositivo.
- **El seguimiento no cambia el nivel de Smart Check** (compendio, anexo B).

**Queda fuera**:

- **El fragmento usado como ruta** de una aplicación de una sola página (`#/producto/42`,
  `#!/inicio`, `#/buscar?utm_source=x`). Aunque lleve parámetros detrás de un `?`, es la ruta de la
  aplicación, y tocarla puede romperla. Se conserva entero.
- **El fragmento de texto** (`#:~:text=…`) y cualquier fragmento que contenga la directiva `:~:`. No es
  seguimiento: dice qué frase señalaba quien compartió el enlace, y la persona decide si lo comparte.
- **El identificador en la ruta o en el subdominio** (técnica 7): sin nombre, no hay lista.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Limpiar el seguimiento que va en el fragmento (Priority: P1)

Una persona recibe en un boletín un enlace `https://example.com/articulo#utm_source=boletin&utm_medium=email&utm_campaign=dic`
y lo pega en Smart Cleaner para compartirlo sin rastreo. Obtiene `https://example.com/articulo`, y la
lista de lo quitado dice, para cada parámetro, su regla, su motivo y que estaba **en el fragmento**.

**Why this priority**: es todo el valor de la candidata. Hoy el resultado dice que no había nada que
quitar, y la persona comparte el enlace con el seguimiento dentro.

**Independent Test**: limpiar en modo `safe` URLs con parámetros catalogados en el fragmento y
comprobar la salida y la lista de lo quitado.

**Acceptance Scenarios**:

1. **Given** `https://example.com/articulo#utm_source=x&utm_medium=y`, **When** se limpia en `safe`,
   **Then** la salida es `https://example.com/articulo`, sin `#`, y hay dos elementos quitados, cada
   uno con su regla, su motivo y la marca de que estaba en el fragmento.
2. **Given** `https://example.com/articulo#xtor=RSS-1`, **When** se limpia en `safe`, **Then** se
   quita `xtor` con la regla `tracking.xtor`.
3. **Given** `https://example.com/?utm_source=a#utm_source=b&seccion=3`, **When** se limpia, **Then**
   se quitan los dos `utm_source`, uno de la consulta y otro del fragmento, y la salida es
   `https://example.com/#seccion=3`: `seccion` no está en el catálogo y se conserva en su sitio.
4. **Given** un parámetro quitado del fragmento, **When** la persona elige conservarlo (001 FR-014),
   **Then** vuelve al fragmento en su posición original y el resto sigue limpio.
5. **Given** un parámetro del catálogo acotado a un dominio (como `si` en los dominios donde es
   seguimiento) en el fragmento de otro dominio, **When** se limpia, **Then** se conserva, igual que
   en la consulta.

---

### User Story 2 - No romper los enlaces que usan el fragmento para otra cosa (Priority: P1)

Una persona limpia enlaces normales: un ancla (`#instalacion`), una aplicación de una sola página
(`#/carrito?utm_source=x`, `#!/perfil`), un fragmento de texto (`#:~:text=frase`) o el enlace
compartible del propio producto (`#u=…`). Smart Cleaner no cambia ninguno.

**Why this priority**: tiene la misma prioridad que la historia 1, porque es su condición. Un
limpiador que rompe enlaces deja de usarse. Lo no catalogado y lo que no tiene forma de consulta se
conserva siempre.

**Independent Test**: limpiar un conjunto de URLs legítimas con fragmento y comprobar que ninguna
cambia.

**Acceptance Scenarios**:

1. **Given** `https://example.com/docs#instalacion`, **When** se limpia, **Then** no cambia.
2. **Given** `https://app.example.com/#/carrito?utm_source=x`, **When** se limpia, **Then** no cambia:
   el fragmento empieza por `/` y es una ruta.
3. **Given** `https://example.com/#!/perfil`, **When** se limpia, **Then** no cambia.
4. **Given** `https://example.com/articulo#:~:text=frase%20exacta` o
   `https://example.com/#utm_source=x:~:text=frase`, **When** se limpia, **Then** no cambia: el
   fragmento contiene la directiva `:~:`.
5. **Given** `https://example.com/#seccion&utm_source=x`, **When** se limpia, **Then** no cambia: una
   de las partes no tiene la forma `nombre=valor`.
6. **Given** `https://example.com/#access_token=…&token_type=bearer&expires_in=3600`, **When** se
   limpia, **Then** no cambia: ninguno de esos nombres está en el catálogo.

---

### User Story 3 - Verlo explicado y compararlo (Priority: P2)

Una persona pega en Explain URL un enlace con `utm_*` en el fragmento y ve cada parámetro del
fragmento descrito como seguimiento, con su plataforma, como los de la consulta. En URL Diff compara
dos enlaces que solo se diferencian en el seguimiento del fragmento y, con «ignorar parámetros de
seguimiento», los ve equivalentes.

**Why this priority**: Explain URL y URL Diff tienen que decir lo mismo que Smart Cleaner sobre el
mismo enlace. Sin esto, Smart Cleaner quita algo que Explain URL no ha señalado.

**Independent Test**: explicar y comparar URLs con seguimiento en el fragmento.

**Acceptance Scenarios**:

1. **Given** `https://example.com/#utm_source=x&seccion=3`, **When** se explica, **Then** `utm_source`
   se describe como parámetro de seguimiento de su plataforma y `seccion` como un parámetro del
   fragmento sin catalogar.
2. **Given** `https://example.com/#utm_source=a` y `https://example.com/#utm_source=b`, **When** se
   comparan con «ignorar parámetros de seguimiento», **Then** son equivalentes.
3. **Given** los mismos enlaces sin esa opción, **When** se comparan, **Then** la diferencia sale en
   el fragmento, como hoy.
4. **Given** un fragmento sin forma de consulta, **When** se explica o se compara, **Then** se trata
   como hoy.

---

### Edge Cases

- **El fragmento queda vacío** al quitar todo: la salida no lleva `#`.
- **Un `#` vacío** de entrada (`https://example.com/#`) se conserva como está si no se quita nada.
- **Codificación**: los nombres se comparan como en la consulta; lo que se conserva queda con su
  codificación original, sin normalizar.
- **Separadores**: solo `&` separa parámetros. Un `;` o un espacio forman parte del valor; si eso
  deja una parte sin `=`, el fragmento no tiene forma de consulta y no se toca.
- **El mismo nombre en la consulta y en el fragmento**: se quitan los dos, cada uno con su lugar.
- **Un envoltorio** (001 FR-011): se desenvuelve primero y el destino se limpia entero, fragmento
  incluido. El destino que una regla de envoltorio lee del fragmento (`fragmentPath`) sigue como hoy.
- **El modo `max`**: sus reglas de parámetros por sitio valen también en el fragmento, con la misma
  vista previa (001 FR-012). Las reglas que reducen la ruta a su forma canónica no miran el
  fragmento.
- **Un enlace encubierto** cuyo destino va en el fragmento (001 FR-037a): su aviso no cambia.
- **URLs firmadas**: la firma va en la consulta, que el servidor sí recibe, y el catálogo ya no
  toca sus nombres (`packages/rules/tests/signatures.test.ts`). Un fragmento no forma parte de lo que
  se firma.

## Requirements *(mandatory)*

### Functional Requirements

**Qué es un fragmento con forma de consulta**

- **FR-001**: Un fragmento MUST considerarse con forma de consulta solo si: no está vacío; no empieza
  por `/` ni por `!`; no contiene la directiva `:~:`; y, separado por `&`, cada parte tiene la forma
  `nombre=valor` con un nombre no vacío. En cualquier otro caso MUST conservarse entero, sin
  analizar sus partes.

**Smart Cleaner** (enmienda de 001 FR-010, FR-013 y FR-014)

- **FR-010**: En un fragmento con forma de consulta, Smart Cleaner MUST quitar los parámetros que el
  catálogo quitaría en la consulta de esa misma URL: las mismas reglas, con su alcance por dominio,
  su modo (`safe` o `max`) y sus excepciones funcionales.
- **FR-011**: Lo no catalogado del fragmento MUST conservarse, en su orden y con su codificación
  original (001 FR-013). Si no queda nada, la salida MUST ir sin `#`.
- **FR-012**: Cada elemento quitado MUST indicar si estaba en la consulta o en el fragmento, además de
  su regla y su motivo (001 FR-014). La persona MUST poder conservarlo uno a uno, y al conservarlo
  vuelve a su lugar. *(Precisado en el plan, research R4: se conserva por nombre, como hoy en la
  consulta; conservar `utm_source` lo conserva en la consulta y en el fragmento.)*
- **FR-013**: Una URL cuyo fragmento no tiene forma de consulta MUST limpiarse exactamente como antes
  de esta spec.

**Explain URL** (precisa 001 FR-051)

- **FR-020**: En un fragmento con forma de consulta, Explain URL MUST describir cada parámetro: los
  del catálogo, con su plataforma, como en la consulta; el resto, como parámetros del fragmento sin
  catalogar. Un fragmento sin esa forma MUST describirse como hoy.

**URL Diff** (precisa 001 FR-041)

- **FR-030**: Con la opción «ignorar parámetros de seguimiento», URL Diff MUST ignorar también los
  parámetros catalogados de un fragmento con forma de consulta. Sin esa opción, o con un fragmento
  sin esa forma, MUST comparar como hoy.

**Lo que se mantiene**

- **FR-040**: La fase 1 de Smart Check MUST usar el mismo resultado de Smart Cleaner, y lo quitado del
  fragmento MUST NOT cambiar su nivel.
- **FR-041**: Nada de esta spec MUST hacer una petición de red ni registrar URLs (Principio V).
- **FR-042**: El cambio en la respuesta de `/v1/clean` (dónde estaba cada elemento quitado) MUST ser
  compatible hacia atrás: un campo nuevo, sin cambiar el significado de los que existen. Es una
  versión MINOR del contrato.
- **FR-043**: En la misma entrega MUST actualizarse la fila «Parámetros en el fragmento» de la
  técnica 7, la fila «El fragmento» de la sección 0 y la candidata T4 del anexo A de
  `docs/compendio-seguimiento-enlaces.md` (013 FR-005).

### Key Entities

- **Fragmento con forma de consulta**: el fragmento de una URL que cumple FR-001. Se trata como una
  lista ordenada de parámetros `nombre=valor`.
- **Elemento quitado**: el que ya describe Smart Cleaner (tipo, nombre, regla, motivo, modo), con un
  dato más: su lugar, consulta o fragmento.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En un conjunto de al menos 30 URLs con parámetros catalogados en el fragmento, reales o
  con la forma documentada por cada herramienta de analítica, Smart Cleaner quita el 100 % de esos
  parámetros y nada más.
- **SC-002**: En un conjunto de al menos 100 URLs legítimas con fragmento (anclas, aplicaciones de una
  sola página, fragmentos de texto, enlaces compartidos del producto, inicio de sesión con el token
  en el fragmento), Smart Cleaner no cambia ninguna: 0 falsos positivos.
- **SC-003**: Las 219 URLs legítimas que ya usa la 012 dan el mismo resultado de limpieza antes y
  después de la spec, salvo las que tengan parámetros catalogados en el fragmento, que se revisan una
  a una.
- **SC-004**: Limpiar sigue cabiendo en el presupuesto de la 001: la persona ve el resultado en menos
  de 100 ms en el p95, también con fragmento.
- **SC-005**: En las URLs de SC-001, Explain URL señala como seguimiento los mismos parámetros que
  Smart Cleaner quita, y URL Diff, con «ignorar parámetros de seguimiento», da como equivalentes la
  URL original y la limpia.

## Assumptions

- **Forma estricta (FR-001)**: se prefiere no limpiar un fragmento dudoso antes que romper un enlace.
  Por eso un fragmento con alguna parte sin `=` no se toca, aunque lleve `utm_source` en otra parte.
- **Rutas de aplicaciones de una sola página fuera**: un `#/ruta?utm_source=x` conserva el
  seguimiento. Si más adelante se mide que es frecuente, se trata en otra spec, con su propio
  conjunto de URLs.
- **Sin reglas nuevas en el catálogo**: el catálogo no cambia de versión por esta spec. Lo que cambia
  es dónde se aplican sus reglas, que es código del núcleo. El corpus gana casos con fragmento.
- **Informes y lotes**: el elemento quitado gana su lugar en la respuesta. Las columnas del CSV de los
  informes (008) no cambian: `clean_removed` es un recuento, no la lista de lo quitado.
- **Textos**: los nuevos («en el fragmento» y la descripción de un parámetro del fragmento sin
  catalogar) se escriben en español, inglés y alemán, y el alemán va a la lista de revisión de
  014/T040.
