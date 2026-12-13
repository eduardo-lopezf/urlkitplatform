# Feature Specification: Alemán estándar suizo en la interfaz web y selector de idioma con banderas

**Feature Branch**: `014-swiss-german-ui`

**Created**: 2026-12-13

**Status**: Draft

**Input**: User description: "Quiero añadir idioma alemán suizo. Para esto quiero que pongas una
pequeña imagen de la bandera de Suiza que al darle clic cambie el idioma a alemán suizo; para inglés
pon la bandera de Reino Unido y para español pon la bandera de México. De igual manera, si el idioma
preferente del navegador está en cualquier variante de alemán, presenta al usuario el texto en alemán
suizo. Además, cuando pase el ratón sobre la bandera de Suiza muestra «Schwiizerdütsch», sobre la de
Reino Unido «English» y sobre la de México «Español»."

## Alcance de esta especificación

Añade un **tercer idioma a la interfaz web**, el alemán estándar suizo (de-CH), y cambia el selector
de idioma por **tres banderas**. No añade herramientas ni endpoints.

| Qué | Hoy | Con esta spec |
|---|---|---|
| Idiomas de la web | Español (`/es/`) e inglés (`/en/`) | Además, alemán estándar suizo (`/de/`) |
| Raíz del sitio | `es*` → `/es/`; cualquier otro → `/en/`; sin JavaScript, `/en/` | Además, `de*` → `/de/` |
| Selector de idioma | Un botón que lleva «al otro idioma» | Tres banderas, siempre visibles: Suiza, Reino Unido y México |
| Página 404 | Bilingüe | Trilingüe |

**Esta spec enmienda la 001** (FR-007: «La interfaz MUST estar disponible en español e inglés…»).
Tras ella, FR-007 dice español, inglés y alemán estándar suizo **en la interfaz web**. La constitución
habla de «idiomas iniciales: español e inglés», así que un idioma más no la contradice. Su Principio X
(el mismo conjunto de claves en todos los idiomas) se aplica también al alemán.

**Lo que no cambia**:

- **La API no gana idioma.** El parámetro `?lang` de `/v1` sigue admitiendo solo `es` y `en`, y su
  contrato no cambia. Los correos de las cuentas, los informes HTML y CSV y la página de pago alojada
  siguen en español o inglés.
- **Los códigos de mensaje no cambian** (Principio X). Solo se añaden textos.
- **Sin cookies ni almacenamiento para recordar el idioma**: el idioma lo dice la URL, como hoy.
- **Sin recursos de terceros**: las banderas son imágenes propias servidas por el sitio, y la política
  de seguridad de contenidos no cambia.

**Queda fuera**:

- El dialecto suizoalemán escrito (Schwiizerdütsch), por no tener ortografía estándar.
- El alemán en la API, los correos, los informes y la página de pago, para una spec posterior si se
  decide.
- Otros idiomas, y recordar la elección entre visitas.

## Clarifications

### Session 2026-12-13

Decisiones tomadas por la persona al pedir esta spec:

- Q: ¿Dialecto suizoalemán o alemán estándar suizo? → A: **Alemán estándar suizo** (de-CH), la norma
  escrita en Suiza: «ss» en lugar de «ß» y las convenciones suizas de fechas y números. La bandera
  suiza mantiene el rótulo «Schwiizerdütsch» que pidió la persona (FR-011).
- Q: ¿Hasta dónde llega el alemán? → A: **Solo la interfaz web**. La API, los correos y los informes
  quedan en español o inglés (FR-020 a FR-023).
- Q: ¿Qué prefijo de URL? → A: **`/de/`**, junto a `/es/` y `/en/`. La página declara que su idioma es
  de-CH.
- Q: ¿Qué idioma del navegador lleva al alemán? → A: **Cualquier variante de alemán** (`de`, `de-DE`,
  `de-AT`, `de-CH`, `de-LI`…), según el primer idioma preferido del navegador, como ya se decide entre
  español e inglés.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ver la web en alemán al llegar desde un navegador en alemán (Priority: P1)

Una persona con el navegador en alemán (de Alemania, Austria o Suiza) abre `urlpocketknife.com`. Hoy
llega a la versión en inglés. Con esta spec llega a `/de/` y lee toda la interfaz en alemán estándar
suizo: las doce herramientas, sus resultados, avisos y errores, la cuenta, el historial, «Acerca de» y
la página de la API.

**Why this priority**: sin textos en alemán no hay nada que elegir. Es la base de las otras dos
historias.

**Independent Test**: abrir la raíz con un navegador cuyo primer idioma es `de-DE`, comprobar que
lleva a `/de/`, y recorrer cada página en `/de/` sin encontrar un texto de la interfaz en otro idioma.

**Acceptance Scenarios**:

1. **Given** un navegador con `de-CH` (o `de`, `de-DE`, `de-AT`) como primer idioma, **When** abre la
   raíz, **Then** llega a `/de/`.
2. **Given** un navegador con `es-MX` como primer idioma, **When** abre la raíz, **Then** llega a
   `/es/`, como hoy.
3. **Given** un navegador con `fr-FR` como primer idioma y `de` como segundo, **When** abre la raíz,
   **Then** llega a `/en/`: solo cuenta el primero, como hoy.
4. **Given** un navegador sin JavaScript, **When** abre la raíz, **Then** llega a `/en/`, como hoy.
5. **Given** cualquier página en `/de/`, **When** se carga, **Then** todos sus textos de interfaz están
   en alemán, la página declara el idioma de-CH, y las fechas y números siguen el formato suizo.
6. **Given** un resultado de herramienta en `/de/` con avisos y señales, **When** se muestra, **Then**
   cada aviso y cada señal tiene su texto en alemán.

---

### User Story 2 - Cambiar de idioma con las banderas (Priority: P1)

En cualquier página, la persona ve tres banderas pequeñas: Suiza, Reino Unido y México. Al pasar el
ratón por encima de una, ve el nombre del idioma («Schwiizerdütsch», «English» o «Español»). Al
pulsarla, ve la misma página en ese idioma, con lo que hubiera escrito en la herramienta si iba en la
dirección.

**Why this priority**: es lo que la persona pidió de forma explícita y sustituye al selector actual,
que con tres idiomas ya no sirve (solo sabe ir «al otro»).

**Independent Test**: en `/es/clean#u=…`, pulsar la bandera de Suiza y comprobar que se llega a
`/de/clean#u=…` con la misma entrada. Repetir con las otras dos banderas desde los otros idiomas.

**Acceptance Scenarios**:

1. **Given** cualquier página en cualquier idioma, **When** se carga, **Then** se ven las tres
   banderas, y la del idioma actual está marcada de forma visible y anunciada como la actual.
2. **Given** el ratón sobre la bandera de Suiza, del Reino Unido o de México, **When** se detiene
   encima, **Then** se muestra «Schwiizerdütsch», «English» o «Español», respectivamente.
3. **Given** `/es/clean` con una entrada en el fragmento de la dirección, **When** se pulsa la bandera
   de Suiza, **Then** se llega a `/de/clean` con el mismo fragmento.
4. **Given** una persona que usa lector de pantalla o teclado, **When** llega al selector, **Then**
   cada bandera se anuncia con el nombre de su idioma y se activa con el teclado.
5. **Given** una pantalla táctil, sin ratón, **When** la persona busca el idioma, **Then** el nombre
   del idioma está disponible sin pasar el ratón (por su nombre accesible) y cada bandera tiene un
   tamaño que se puede pulsar con el dedo.
6. **Given** una pantalla de 320 px de ancho, **When** se carga cualquier página, **Then** las tres
   banderas caben sin desplazamiento horizontal.

---

### User Story 3 - Las páginas que no existen y los buscadores conocen el alemán (Priority: P3)

Una persona llega a una dirección que no existe y ve la página 404 en los tres idiomas, con un enlace a
la portada de cada uno. Un buscador que indexa `/es/clean` sabe que hay una versión en alemán y otra
en inglés.

**Why this priority**: completa el idioma, pero no impide usarlo.

**Independent Test**: abrir una ruta inexistente y comprobar los tres enlaces; leer las páginas y
comprobar que cada una declara sus dos alternativas.

**Acceptance Scenarios**:

1. **Given** una ruta que no existe, **When** se abre, **Then** responde 404 y ofrece en los tres
   idiomas un enlace a la portada de cada uno.
2. **Given** cualquier página, **When** se lee su cabecera, **Then** declara las otras dos versiones
   con su idioma (de-CH, en, es).

### Edge Cases

- **Textos que llegan de la API o de un correo**: hoy la web elige el idioma de los textos con el
  código que devuelve la API, así que la respuesta no trae texto. Donde la web pide a la API algo en un
  idioma (el correo de acceso, la página de pago, el informe del historial), desde `/de/` lo pide en
  **inglés** (FR-021). La persona que entra desde `/de/` recibe el correo de acceso en inglés.
- **El enlace del correo de acceso**: lleva a la cuenta en el idioma en que se pidió el correo, es
  decir, en `/en/` (FR-022). Tras entrar, la persona puede volver a `/de/` con la bandera, y la sesión
  sigue valiendo, porque no depende del idioma.
- **Un texto que falte en alemán**: no debe pasar (FR-030). Si pasara en producción, se muestra el
  inglés, que es el respaldo actual, nunca el código.
- **Variantes de alemán**: `de-CH`, `de-LI`, `de-DE`, `de-AT`, `de-LU`, `de-BE`, `de-IT` y `de` a secas
  llevan todas a `/de/`. `gsw` (el código ISO del suizoalemán hablado), si un navegador lo anuncia
  primero, también lleva a `/de/`.
- **Un idioma con mayúsculas o guion bajo** (`DE_ch`): se reconoce igual.
- **Smart Check en alemán**: ningún texto puede decir que un enlace es seguro. La prohibición de
  «seguro» y «fiable» (011, SC-005) cubre también sus equivalentes en alemán (FR-031).
- **Datos guardados en el historial**: el historial guarda códigos y resultados, no textos, así que una
  entrada guardada desde `/es/` se muestra en alemán al abrirla desde `/de/`.
- **Enlaces compartidos y «Enviar a»**: un enlace copiado en `/de/` lleva a `/de/`. Quien lo abre ve la
  página en alemán, aunque su navegador esté en otro idioma, y puede cambiarlo con las banderas.

## Requirements *(mandatory)*

### Functional Requirements

**Idioma y páginas**

- **FR-001**: La interfaz web MUST estar disponible en alemán estándar suizo, en `/de/`, con las mismas
  páginas que en `/es/` y `/en/`.
- **FR-002**: Cada página en `/de/` MUST declarar su idioma como de-CH.
- **FR-003**: Los textos en alemán MUST seguir la norma escrita suiza: «ss» en lugar de «ß», y las
  fechas, horas, números e importes con el formato de de-CH.
- **FR-004**: Cada texto de interfaz que hoy existe en español e inglés MUST existir en alemán: los de
  las herramientas, los resultados, los avisos y señales, los errores, la cuenta, el historial, los
  pagos, «Acerca de» y la página de la API.

**Elección en la raíz** (enmienda 001/T035)

- **FR-005**: La raíz MUST llevar a `/de/` cuando el primer idioma preferido del navegador es alemán,
  en cualquier variante, o `gsw`; a `/es/` cuando es español, en cualquier variante; y a `/en/` en
  cualquier otro caso.
- **FR-006**: Sin JavaScript, la raíz MUST llevar a `/en/`, como hoy.
- **FR-007**: La raíz MUST ofrecer enlaces visibles a los tres idiomas para quien no sea redirigido.

**Selector de idioma**

- **FR-010**: Cada página MUST mostrar tres banderas que llevan a esa misma página en cada idioma:
  Suiza a alemán, Reino Unido a inglés y México a español. El orden es fijo y el mismo en los tres
  idiomas.
- **FR-011**: Al pasar el ratón por encima, cada bandera MUST mostrar el nombre de su idioma: «Schwiizerdütsch»
  (Suiza), «English» (Reino Unido) y «Español» (México), siempre en esa forma y con independencia del
  idioma de la página.
- **FR-012**: El nombre accesible de cada bandera MUST ser el mismo texto que muestra al pasar el
  ratón (FR-011), y la bandera MUST declarar su idioma, para que un lector de pantalla lo pronuncie
  bien y quien maneja la web por voz pueda nombrarla por lo que ve.
- **FR-013**: La bandera del idioma actual MUST estar marcada de forma visible, sin depender solo del
  color, y anunciada como la página actual.
- **FR-014**: Al cambiar de idioma, la página MUST conservar el fragmento de la dirección (la entrada
  de la herramienta), como hoy.
- **FR-015**: El selector MUST cumplir WCAG 2.2 AA: contraste del marcado, foco visible, uso con
  teclado y objetivos táctiles de al menos 24 × 24 px. MUST caber a 320 px de ancho sin desplazamiento
  horizontal.
- **FR-016**: Las banderas MUST ser imágenes propias servidas por el sitio, sin recursos externos y
  sin JavaScript. El selector MUST funcionar sin JavaScript.

**Lo que sigue en español o inglés**

- **FR-020**: El contrato de la API (`?lang`) MUST NOT cambiar: sigue admitiendo solo `es` y `en`.
- **FR-021**: Donde la web pide a la API algo en un idioma (el correo de acceso, la página de pago y su
  vuelta, el informe del historial), desde `/de/` MUST pedirlo en inglés.
- **FR-022**: El enlace del correo de acceso pedido desde `/de/` lleva a `/en/`. Es lo esperado y no se
  corrige en esta spec.
- **FR-023**: Los textos de los informes (catálogo aparte) MUST NOT traducirse en esta spec.

**Calidad de los textos**

- **FR-030**: Una prueba MUST impedir que el catálogo alemán tenga claves de menos o de más respecto
  al español y al inglés (Principio X), en lugar de dejar que se cubran en silencio con el inglés.
- **FR-031**: La prueba que impide que Smart Check diga que un enlace es «seguro» o «fiable» MUST
  cubrir el alemán, con al menos «sicher», «vertrauenswürdig», «unbedenklich» y «harmlos», y con «ß»
  prohibida en todo el catálogo alemán.
- **FR-032**: Antes de publicar, una persona nativa o con dominio de de-CH MUST revisar los textos en
  alemán, como mínimo los de Smart Check, Security Analysis, URL Reputation y los errores. La revisión
  y sus correcciones se registran en la carpeta de validación de esta spec.

### Key Entities

- **Idioma de la interfaz**: el que indica la URL (`es`, `en` o `de`). Pasa a ser un conjunto de tres,
  distinto del **idioma de la API**, que sigue siendo de dos. Pasar de uno al otro es explícito:
  `de` → `en`.
- **Catálogo de textos alemán**: el tercer catálogo, con las mismas claves que los otros dos.
- **Bandera**: imagen del país, nombre del idioma al pasar el ratón, nombre accesible e idioma
  declarado, y la dirección a la que lleva.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 100 % de las páginas que existen en `/es/` y `/en/` existe en `/de/`, y ninguna
  muestra un texto de interfaz en otro idioma. Se cuentan como excepción los nombres propios, los de
  las herramientas y los textos que llegan en inglés por FR-021.
- **SC-002**: El 100 % de un conjunto de al menos 8 idiomas de navegador (cuatro variantes de alemán,
  dos de español y dos de otros idiomas) lleva a la versión correcta de la raíz.
- **SC-003**: Desde cualquier página, cambiar a cualquiera de los otros dos idiomas cuesta **un solo
  clic** y conserva la entrada de la herramienta en el 100 % de los casos probados.
- **SC-004**: Todas las páginas en `/de/` pasan la auditoría de accesibilidad AA sin errores, también
  a 320 px.
- **SC-005**: Ninguna página supera su presupuesto de JavaScript por añadir el alemán. El selector no
  añade JavaScript.
- **SC-006**: Ningún texto de Smart Check en alemán contiene las palabras prohibidas por FR-031, y el
  catálogo alemán no contiene «ß».
- **SC-007**: La revisión de FR-032 se completa antes de publicar, sin correcciones pendientes en los
  textos de Smart Check, Security Analysis y URL Reputation.

## Assumptions

- **La traducción inicial la hace Claude** a partir del español y del inglés. La revisión de FR-032 es
  la que da por bueno el texto. Hasta entonces, el alemán puede vivir en local, pero no se publica.
- **Bandera del Reino Unido para el inglés y de México para el español**, por decisión de la persona.
  Se acepta que una bandera nombra un país y no un idioma; el nombre del idioma va siempre en el
  nombre accesible y al pasar el ratón.
- **El orden de las banderas** es Suiza, Reino Unido y México, el de la petición. El plan puede
  ajustarlo si el diseño lo pide, siempre que sea el mismo en todas las páginas.
- **Formato suizo**: se usan las reglas de formato que el navegador ya trae para de-CH; no se
  escriben a mano.
- **Sin cambios en el servidor**: las páginas son estáticas y el alojamiento ya sirve cualquier
  prefijo. La regla de seguridad de cabeceras y la 404 siguen valiendo para `/de/`.
- **Pruebas con personas**: esta spec no añade una prueba de usabilidad propia. La revisión de FR-032
  es la que comprueba la lengua.
