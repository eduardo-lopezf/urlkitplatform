# Research: informes (008)

Decisiones técnicas de la sexta parte de la v3. Cada una con su razón y las alternativas
descartadas. La spec fija qué; esto fija cómo.

## R1. El informe se genera en la API, en la petición, y no se guarda

**Decisión**: los dos informes, el del historial y el de un lote, los genera la API en la misma
petición que los pide y los devuelve como fichero descargable (`Content-Disposition: attachment`,
`Cache-Control: no-store`). No hay tabla, cola, caché ni fichero temporal: el informe existe solo en
la memoria del proceso mientras se escribe la respuesta. La web lo descarga con `fetch` y un `Blob`,
como ya hace con la exportación del historial (007).

**Razón**:

- La spec lo exige (FR-030) y la persona eligió «solo descarga» (Clarifications).
- El informe de un lote solo puede pedirse por la API (la web no tiene lotes), y el Principio IV
  pide que lo que hace la web esté en la API. Generarlo en un solo sitio da **una sola
  implementación** para los dos y para la web.
- Sin almacenamiento no aparece una tercera tabla con URLs ni un plazo de borrado nuevo.

**Alternativas descartadas**:

- *Generarlo en el navegador desde la lista del historial*: duplicaría el generador para los lotes,
  que no tienen web, y obligaría a descargar las entradas completas una a una.
- *Generarlo en segundo plano con `batch-worker` y avisar*: añade estado, almacenamiento y un plazo
  para algo que tarda menos de 5 s (SC-002).

## R2. Dónde vive cada pieza

**Decisión**:

- `apps/api/src/reports/` (plataforma, no núcleo), sin textos:
  - `rows.ts`: una función por herramienta que, de un resultado del contrato, saca su **fila** (los
    campos de FR-012 y los de R3) en valores, códigos y parámetros. Pura, sin E/S.
  - `summary.ts`: agrega las filas en el **resumen** (FR-011, FR-013). Pura.
  - `service.ts`: lee la fuente (historial con sus filtros o lote), comprueba vacío y máximo, construye
    filas y resumen. Recibe los almacenes por inyección.
- `apps/api/src/presentation/report-html.ts` y `report-csv.ts`: escriben el documento y el CSV con los
  textos de `packages/i18n`. Están en `presentation/` porque es el único módulo que puede importar los
  textos (regla 4 de `CLAUDE.md`).
- `apps/api/src/routes/v1/reports.ts`: las dos rutas, delgadas (Principio VIII).

**Razón**: elegir qué campos de un resultado van en su fila y contarlos no es semántica de URLs: no
decide nada nuevo sobre un enlace, solo **selecciona y cuenta** lo que la herramienta ya dijo, con sus
mismos códigos. Por eso no va en `packages/core`, que no debe conocer los informes (FR-035), y tampoco
en las rutas. Ningún informe crea códigos de hallazgo ni veredictos.

**Alternativa descartada**: *ponerlo en `packages/core`*: el núcleo pasaría a conocer los informes, y
el navegador cargaría código que no usa.

## R3. Qué resume cada herramienta

**Decisión**: cada fila tiene las columnas comunes y las propias de su herramienta, todas tomadas del
resultado sin recalcular nada. El resumen cuenta, para cada herramienta presente, lo que destaca su
columna «clave».

| Herramienta | Columnas propias de la fila | Lo que cuenta el resumen |
|---|---|---|
| `clean` | `output`, `changed`, nº de `removed`, nº de `unwrapped`, `mode` | entradas con cambios; parámetros eliminados en total |
| `parse` | `registrableDomain`, `scheme`, `host`, nº de parámetros | por esquema |
| `inspect` | `final`, nº de saltos, `stopReason`, `flags` | con cambio de dominio; con paso a HTTP; por `stopReason` |
| `diff` | `equivalent`, nº de `differences`, nº de `cosmetic` | equivalentes / distintas |
| `explain` | dominio real, códigos de las señales `caution` | con alguna señal `caution` |
| `headers` | `status`, `finalUrl`, comprobaciones de seguridad que fallan, cookies con hallazgos | con alguna comprobación que falla |
| `metadata` | título efectivo, `finalUrl`, nº de `warnings` | con avisos |
| `tls` | `protocol`, `daysRemaining`, si se bloqueó | caducados; que caducan en 30 días o menos |
| `dns` | `outcome`, `dnssec`, nº de `warnings` | por `outcome`; DNSSEC `bogus` |
| `security` | `finalUrl`, hallazgos por severidad (`high`, `medium`, `low`, `info`), códigos de los `high` | con al menos un hallazgo `high`; total por severidad |

Además, para todas: entradas por herramienta, por dominio registrable (los diez con más entradas y
«otros») y, en los lotes, por estado (`done`, `error`, `skipped`) y por código de error.

**Razón**: SC-007 pide que alguien sin perfil técnico diga cuántas entradas tienen hallazgos de
severidad alta; el resumen lo pone arriba. Todas las cifras salen de las filas, así que FR-013 se
prueba sumando las filas.

**Alternativa descartada**: *volcar el resultado entero en cada fila*: ilegible para personas y
columnas imposibles de mantener estables.

## R4. El documento: una página HTML autocontenida, inerte

**Decisión**: un único `text/html; charset=utf-8` con:

- CSS en línea, sin scripts, sin imágenes, sin fuentes ni recursos externos, sin formularios y **sin
  ningún enlace** (`<a>`): las URLs son texto, partido en cualquier carácter para que no rompa la
  tabla.
- `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`
  dentro del documento, porque el fichero se abre desde el disco; y en la respuesta, además,
  `Content-Security-Policy: sandbox; default-src 'none'; style-src 'unsafe-inline'`.
- Todo valor del resultado pasa por una única función de escape de texto HTML; los atributos solo
  llevan valores fijos.
- `lang` en `<html>`, encabezados en orden, tablas con `<th scope>` y `<caption>`, contraste AA, y CSS
  de impresión (`@page` A4 y carta, sin colores de fondo necesarios para entenderlo, cabecera de la
  tabla repetida en cada página).
- Primero los metadatos (FR-010), después el resumen, después la tabla.

**Razón**: se abre sin conexión en cualquier navegador y se guarda como PDF desde él (Clarifications),
sin dependencias en el servidor (Principio VII). Sin scripts ni enlaces, el contenido hostil no tiene
por dónde actuar (FR-021, SC-005).

**Textos** (precisado en la implementación, T003): los del documento van en un catálogo propio,
`packages/i18n/src/report.{es,en}.json` (`@urlkit/i18n/report`), con su prueba de paridad. La web
carga el catálogo principal entero en cada página; si llevara también estos ~100 textos, todas las
páginas crecerían unos KB para algo que solo escribe la API.

**Alternativas descartadas**: *PDF en el servidor* (descartado por la persona; exigiría una
dependencia pesada); *Markdown* (no se imprime bien sin otra herramienta).

## R5. El CSV

**Decisión**:

- RFC 4180: coma, comillas dobles cuando hace falta, fin de línea CRLF, UTF-8 **con BOM** para que las
  hojas de cálculo más usadas lo abran con los acentos bien.
- **Neutralización de fórmulas** (FR-024): toda celda que empiece por `=`, `+`, `-`, `@`, tabulador o
  retorno de carro gana un apóstrofo delante (`'`), como recomienda OWASP. Se aplica a todas las
  celdas, también a las URLs; la columna lo documenta.
- Cabecera con nombres estables en inglés y `snake_case`. Primero las columnas comunes, después las
  de cada herramienta presente, en el orden fijo de las diez y con el prefijo de la herramienta
  (`security_high`, `inspect_final`…). Para cada código hay una columna `*_codes` y otra `*_text` en el
  idioma pedido.
- Los metadatos de FR-010 que no son de cada fila (fuente, selección, fecha de generación, versión del
  formato) van en columnas propias, repetidas en cada fila: `report_source`, `report_selection`,
  `report_generated_at`, `report_format`. Así el fichero sigue siendo una sola tabla.

**Razón**: una tabla sin líneas de comentario se abre y se filtra en cualquier hoja de cálculo; los
metadatos repetidos sobreviven a ordenar o copiar filas.

**Alternativas descartadas**: *líneas de metadatos al principio* (rompen la importación y los
filtros); *un CSV por herramienta en un ZIP* (otro formato y otra dependencia).

## R6. Selección, máximo, vacío y coherencia

**Decisión**:

- Historial: los mismos filtros que `GET /v1/account/history` (`tool`, `domain`, `from`, `to`), con la
  misma normalización. Se leen en una sola transacción `REPEATABLE READ`, primero el recuento y
  después las entradas, para que el informe refleje un único momento (edge case de la spec).
- Lote: todas sus entradas, en orden de posición, si el lote está `completed` o `cancelled`; si está
  `queued` o `running`, `409 batch.not-finished`. Las entradas `skipped` aparecen como canceladas.
- Vacío: `422 report.empty`. Más entradas que el máximo: `422 report.too-many-entries` con
  `params.max`, sin leer las entradas.
- Se construyen las filas (pequeñas) en memoria y se descartan los resultados completos según se
  leen; luego se escribe el resumen y las filas. Con 10 000 entradas, las filas ocupan unos pocos MB.

**Razón**: el resumen va antes que la tabla, así que hay que tener todas las filas antes de escribir.
Guardar solo las filas mantiene la memoria acotada aunque cada resultado pueda tener 256 KB.

**Alternativa descartada**: *escribir la tabla por partes y el resumen al final*: rompe el orden que
pide la spec (resumen primero) y la lectura impresa.

## R7. Límites: datos del plan

**Decisión**: sección nueva `report` en `plans.json`, `{ "maxEntries": n }`, igual al máximo del
historial del plan (1 000 en `trial`, 10 000 en `organization`), y grupo `reports` en el limitador:
30 por hora. El sujeto es la cuenta para el informe del historial y la organización para el de un lote.
El plan anónimo lleva el grupo solo como valor por defecto, como `history-save`. Un plan sin sección
`report` responde `403 report.unavailable`.

**Razón**: Principio X; la spec deja los valores al plan (Assumptions).

## R8. Ninguna copia

**Decisión**: además de no escribir nada (R1), la respuesta lleva `Cache-Control: no-store` y Caddy
no cachea `/v1`. La prueba de SC-004 cuenta las filas de todas las tablas y las claves de Valkey antes
y después de generar informes, y comprueba que solo cambian los contadores del limitador; también
comprueba que el historial y el lote (incluido `expiresAt`) no cambian.

## R9. Lo que nunca va a un registro

**Decisión**: un evento `report.generated` con `source` (`history` o `batch`), `format`, número de
entradas y `outcome`; nunca la selección, las URLs ni el contenido. Los errores, con su código. La
prueba de privacidad de la 007 se extiende a los informes (SC-006).

## R10. La web

**Decisión**: en `HistoryIsland.vue`, junto a «Descargar» (la exportación JSON de la 007), un botón
«Descargar informe» que abre en línea la elección de formato («Documento» o «CSV») y el aviso de que
el fichero contiene las URLs completas, con «Descargar» y «Cancelar». Usa los filtros que la lista ya
tiene y la sesión que la isla ya usa: no hay reglas nuevas de `pnpm boundaries`. Con el historial vacío
o el filtro sin resultados, el botón no está activo y un texto dice por qué (FR-005).

**Razón**: tres acciones (SC-001), sin ventanas emergentes (Principio III), unos cientos de bytes de
JS más en la página del historial.

## R11. Contrato

**Decisión**: dos operaciones nuevas, que solo añaden (Principio IX):

- `GET /v1/account/history/report`, etiqueta `account`, esquema `accountSession`.
- `GET /v1/batches/{id}/report`, etiqueta `batches`, esquema `apiKey`.

Con `format=html|csv` (obligatorio) y `lang=es|en` (en la cuenta, la web siempre lo envía; en los
lotes, inglés si falta). Las respuestas 200 son `text/html` o `text/csv`; los errores, el cuerpo JSON
de siempre. La versión del formato de informe (`1.0.0`, semver: añadir columnas es MINOR, quitar o
cambiar una es MAJOR) se declara en el documento, en la columna `report_format` y en la cabecera
`URLkit-Report-Format`. El SDK no gana métodos (spec); sus tipos se regeneran.

## R12. Pruebas

**Decisión**:

- Pruebas primero en `reports/`: una prueba por herramienta para `rows.ts`, con resultados reales de
  las fixtures de contrato; `summary.ts` con la propiedad de FR-013 (los totales son la suma de las
  filas).
- Vectores hostiles como datos (`apps/api/tests/fixtures/report-vectors.json`): fórmulas, HTML,
  `javascript:`, `data:`, homógrafos, saltos de línea y comillas; cada uno se comprueba en los dos
  formatos (SC-005).
- Contrato de las dos rutas con las diez herramientas; coherencia documento–CSV–fuente (SC-003);
  integración con PostgreSQL real (instantánea, sin copias, lote sin cambios).
- e2e: descarga desde el historial con filtros, en los dos idiomas y a 320 px; y el documento
  descargado se abre en el navegador y pasa axe (SC-008).
- Tiempos de SC-002 medidos con el perfil `selfhosted`, como en la 007.
