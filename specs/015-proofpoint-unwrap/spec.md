# Feature Specification: Desenvolver los enlaces de Proofpoint URL Defense

**Feature Branch**: `015-proofpoint-unwrap`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "Desenvolver los enlaces de Proofpoint URL Defense
(urldefense.proofpoint.com v2 y urldefense.com v3) en Smart Cleaner, Explain URL, URL Diff y Smart
Check, candidata R7 de docs/compendio-acortadores-redirecciones.md: reconocer el envoltorio y
obtener el destino real sin red, con el formato documentado públicamente."

## Contexto

Muchas organizaciones protegen el correo con Proofpoint, que reescribe cada enlace de un mensaje
para que pase por su servicio antes de llegar al destino. Quien recibe ese correo y pega el enlace
en URL Pocket Knife ve hoy `urldefense.com` o `urldefense.proofpoint.com`, no el sitio al que lleva:

```text
https://urldefense.com/v3/__https://example.net/acceso__;!!AbCd!EfGh$
https://urldefense.proofpoint.com/v2/url?u=https-3A__example.net_acceso&d=…&c=…&r=…&m=…&s=…&e=
```

La 001 ya exige desenvolver los envoltorios de «enlaces seguros» del correo (FR-011), y Outlook Safe
Links está en el catálogo. Proofpoint no: a diferencia de Safe Links, no lleva el destino en un
parámetro tal cual, sino **con una codificación propia**, distinta en cada versión. Es la candidata
R7 del compendio de acortadores y redirecciones (técnica 7.2), y la técnica 7.5 explica por qué
importa: un atacante puede hacer que Proofpoint reescriba su enlace y repartir después la versión
reescrita, cuyo dominio visible es el del proveedor de seguridad.

Esta feature **enmienda la 001** (FR-011 y FR-051a) y **precisa la 011** (FR-013): el mismo
reconocimiento de envoltorios, ampliado a un destino codificado. No añade herramientas ni endpoints.

## Clarifications

### Session 2026-12-15

- Q: ¿Entra URL Diff, que la descripción nombra? → A: **No.** URL Diff no desenvuelve ningún
  envoltorio, tampoco Safe Links: compara las dos URLs tal como llegan (001 FR-040–FR-042), y
  «ignorar parámetros de seguimiento» no quita envoltorios. Que lo hiciera sería otra decisión, que
  afectaría a todos los envoltorios y no solo a Proofpoint.
- Q: Cuando un enlace es claramente de Proofpoint pero su destino no se puede leer (cortado o mal
  formado), ¿qué dicen Explain URL y Smart Check? → A: **Que no se lee.** Explain URL lo describe
  como un envoltorio de Proofpoint cuyo destino no se puede leer, y la fase 1 de Smart Check da
  «falta comprobar a dónde lleva», como con un acortador. Smart Cleaner lo deja como está. Así no
  parece que el sitio real sea `urldefense.com`.
- Q: ¿Entra también la versión 1 (`urldefense.proofpoint.com/v1/url?u=…`)? → A: **Sí.** La 2 la
  sustituyó hace años, pero puede seguir en correos antiguos de un archivo, y su destino va en `u`
  con la codificación normal de una URL.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Limpiar un enlace de Proofpoint (Priority: P1)

Una persona copia un enlace de un correo del trabajo para mandárselo a alguien de fuera o guardarlo.
El enlace empieza por `urldefense.com`. Lo pega en Smart Cleaner y recibe la dirección real, sin el
envoltorio de Proofpoint y sin el seguimiento que el destino traiga, como ya ocurre con Safe Links.

**Why this priority**: es el uso más frecuente y el que hoy falla del todo: el enlace limpio que
sale sigue siendo el de Proofpoint, que además lleva datos de la organización y del mensaje.

**Independent Test**: pegar un enlace de Proofpoint v3 y otro v2 en Smart Cleaner, en modo seguro,
y comprobar que el resultado es el destino exacto, con el envoltorio en la lista de lo eliminado.

**Acceptance Scenarios**:

1. **Given** un enlace `urldefense.com/v3/__https://example.net/acceso?id=7&utm_source=x__;…$`,
   **When** se limpia en modo seguro, **Then** el resultado es `https://example.net/acceso?id=7`, y
   lo eliminado nombra el envoltorio de Proofpoint y `utm_source`.
2. **Given** un enlace `urldefense.proofpoint.com/v2/url?u=https-3A__example.net_acceso&d=…`,
   **When** se limpia, **Then** el resultado es `https://example.net/acceso`.
3. **Given** un enlace v3 cuyo destino tenía caracteres que Proofpoint sustituyó (por ejemplo `?`,
   `&`, `=` o `#`), **When** se limpia, **Then** el destino se reconstruye exactamente con ellos.
4. **Given** un enlace de Safe Links que envuelve uno de Proofpoint (un correo reenviado entre dos
   organizaciones), **When** se limpia, **Then** salen los dos envoltorios y queda el destino.

---

### User Story 2 - Saber a dónde lleva antes de abrirlo (Priority: P2)

Una persona recibe un correo sospechoso con un enlace de Proofpoint. Lo pega en Smart Check o en
Explain URL para saber a qué sitio lleva de verdad, sin abrirlo y sin que salga nada a la red.

**Why this priority**: es el caso de la técnica 7.5 del compendio, el envoltorio usado para blanquear
un enlace. Depende de lo mismo que la historia 1 (reconocer y decodificar), así que se entrega con
ella, pero se comprueba aparte porque las dos herramientas lo dicen de otra manera.

**Independent Test**: pegar un enlace de Proofpoint cuyo destino es un dominio engañoso y comprobar
que Smart Check y Explain URL nombran ese dominio como el real, con sus señales, sin ninguna
petición de red.

**Acceptance Scenarios**:

1. **Given** un enlace de Proofpoint cuyo destino es `https://example-banco.top/acceso`, **When** se
   pega en Smart Check, **Then** el sitio real que muestra es `example-banco.top`, la fase 1 evalúa
   ese destino como evalúa hoy el de un envoltorio del catálogo (011 FR-013), y no se hace ninguna
   petición de red.
2. **Given** el mismo enlace, **When** se pega en Explain URL, **Then** la explicación dice que es un
   envoltorio de Proofpoint y cuál es su destino, con su dominio registrable, como hoy con Safe Links
   (001 FR-051a).
3. **Given** un enlace de Proofpoint, **When** se pide la fase 2 de Smart Check o se pasa por
   Redirect Inspector, **Then** se sigue **el enlace tal como llegó**, como hoy: desenvolverlo sin red
   no cambia lo que se sigue con red.

---

### Edge Cases

- **Enlace de Proofpoint mal formado o incompleto** (cortado al copiarlo antes de que acabe el destino o sus caracteres sustituidos en la v3,
  con caracteres sustituidos de más o de menos, `u` vacío o ausente en v2): **no se desenvuelve**.
  Nunca se muestra un destino adivinado o parcial. Smart Cleaner lo deja tal como llegó; Explain URL y
  Smart Check dicen que es de Proofpoint y que su destino no se puede leer (FR-011).
- **El destino decodificado no es una URL http(s) absoluta**: no se desenvuelve, igual que hoy con el
  parámetro de destino de cualquier envoltorio (001 FR-051a).
- **El destino es otro envoltorio o un acortador**: se sigue desenvolviendo lo que el catálogo
  conozca, como con cualquier envoltorio anidado (001 FR-011); un acortador se queda como acortador.
- **Proofpoint con otros hosts**: solo se reconocen los hosts y rutas que Proofpoint documenta para
  cada versión; un dominio parecido (por ejemplo, `urldefense.com.example.net`) no es Proofpoint.
- **Un enlace de Proofpoint dentro de un texto** (Smart Check acepta un mensaje entero): se trata
  como cualquier enlace del texto.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Smart Cleaner MUST reconocer los enlaces de Proofpoint URL Defense de las versiones 1
  (`urldefense.proofpoint.com/v1/url`), 2 (`urldefense.proofpoint.com/v2/url`) y 3
  (`urldefense.com/v3/`) y desenvolverlos en modo seguro,
  como cualquier envoltorio de «enlaces seguros» del correo (enmienda 001 FR-011).
- **FR-002**: El destino MUST obtenerse **sin red**, decodificando el formato propio de cada versión
  tal como Proofpoint lo documenta. Ninguna parte del enlace se envía a Proofpoint ni a otro servicio
  para decodificarlo (Principio V).
- **FR-003**: El destino reconstruido MUST ser **exactamente** el que Proofpoint envolvió, incluidos
  los caracteres que la versión 3 sustituye y codifica aparte. Si la decodificación no es coherente
  (faltan o sobran caracteres, codificación inválida, final ausente), el enlace MUST NOT
  desenvolverse.
- **FR-004**: Después de desenvolver, el destino MUST pasar por la misma limpieza que cualquier otro
  (seguimiento, envoltorios anidados y, en modo máximo, reglas por sitio), y lo eliminado MUST
  nombrar el envoltorio de Proofpoint con su plataforma y su motivo, como los demás envoltorios.
- **FR-005**: Explain URL MUST describir el enlace como un envoltorio de Proofpoint con su destino y el
  dominio registrable del destino, sin red. Como el destino no se lee en el valor, va con un código propio, variante del que hoy describe el destino de un envoltorio (enmienda 001 FR-051a, que hoy exige que el destino esté en claro en un parámetro; plan, research R5).
- **FR-006**: La fase 1 de Smart Check MUST tratar un enlace de Proofpoint como un envoltorio del
  catálogo: mostrar sin red el destino y su dominio registrable, y evaluar ese destino (precisa 011
  FR-013). La fase 2 MUST seguir siguiendo el enlace tal como llegó (011 FR-021).
- **FR-007**: Qué hosts y rutas son de Proofpoint y a qué versión corresponden MUST ser **datos del
  catálogo de reglas**, con su identificador, plataforma y motivo, y su caso en el corpus (Principio
  X). Añadirlos es una versión MINOR del catálogo. Cómo se decodifica cada versión es comportamiento
  del producto, no un dato que cambie con el catálogo.
- **FR-008**: Los resultados que dependen del catálogo MUST seguir declarando su versión, de modo que
  quien integra la API sepa si un resultado ya conoce Proofpoint.
- **FR-009**: Lotes, historial e informes MUST recibir el cambio sin trabajo propio: guardan y
  presentan lo que devuelven las herramientas.
- **FR-010**: Los datos que lleva el envoltorio además del destino (identificadores de la
  organización, del mensaje o de quien lo recibe) MUST NOT mostrarse enteros en Explain URL ni en
  Smart Check, ni registrarse en ningún caso (Principio V). En Smart Cleaner desaparecen con el
  envoltorio.
- **FR-011**: Un enlace con host y ruta de Proofpoint cuyo destino no se puede leer (FR-003) MUST
  NOT presentarse como si `urldefense.com` o `urldefense.proofpoint.com` fuera el sitio real. Explain
  URL MUST decir que es un envoltorio de Proofpoint cuyo destino no se puede leer, y la fase 1 de
  Smart Check MUST darle el nivel «falta comprobar a dónde lleva», como a un acortador conocido (011
  FR-013 y FR-014). Smart Cleaner MUST devolverlo tal como llegó, sin quitar ningún parámetro: en la versión 3 la consulta del enlace forma parte del texto codificado (plan, research R5).
- **FR-012**: El compendio de acortadores y redirecciones MUST actualizar en la misma entrega la fila
  de cobertura de la técnica 7.2 y la candidata R7 (013 FR-005).

### Key Entities

- **Envoltorio de Proofpoint**: un enlace reescrito por Proofpoint URL Defense. Tiene una versión
  (1, 2 o 3), un destino codificado y datos propios del servicio (organización, mensaje, firma).
- **Regla de envoltorio con destino codificado**: la entrada del catálogo que reconoce el host y la
  ruta de una versión y dice cómo se lee su destino. Se suma a las reglas de envoltorio actuales, cuyo
  destino va en claro en un parámetro.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 100 % de un conjunto de al menos 20 enlaces de Proofpoint de forma real (las tres
  versiones, con y sin caracteres sustituidos, con consulta, fragmento y caracteres no ASCII en el destino) se
  desenvuelve al destino exacto.
- **SC-002**: El 100 % de un conjunto de al menos 10 enlaces de Proofpoint mal formados o
  incompletos se queda sin desenvolver: ninguno produce un destino distinto del que se envolvió.
- **SC-003**: Ninguna URL del corpus actual ni de las 219 URLs legítimas de la 012 cambia de
  resultado en Smart Cleaner, Explain URL o Smart Check.
- **SC-004**: Desenvolver un enlace de Proofpoint no hace ninguna petición de red, ni desde la web ni
  desde la API.
- **SC-005**: El tiempo de Smart Cleaner y de la fase 1 de Smart Check sobre un enlace de Proofpoint
  sigue dentro de los objetivos que ya tienen (001 y 011).

## Assumptions

- **Formato**: el de la documentación pública de Proofpoint y su propio decodificador. Antes de
  implementarlo se comprueba contra enlaces reales de las tres versiones, como se hizo con la marca de
  Cloudflare en la 013 (T030).
- **Redirect Inspector no cambia**: ya sigue los enlaces de Proofpoint con red, y seguirlos es otra
  cosa que leerlos sin red.
- **Mimecast y las plataformas de envío** (técnica 7.3) no entran: su destino es opaco y no se puede
  leer sin red (compendio, R7).
- **URL Diff no entra** (Clarifications).
- **Contrato `/v1`**: si el catálogo necesita un tipo de regla nuevo o la respuesta un valor nuevo,
  es una versión MINOR del contrato; el plan decide si hace falta.
