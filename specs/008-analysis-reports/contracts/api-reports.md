# Contract: informes

Dos operaciones nuevas de la API pública, declaradas en `packages/contracts/src/v1/reports.ts` con Zod,
como el resto de `/v1` (Principio IX). Ningún endpoint existente cambia. Decisiones en
[research.md](../research.md); estructuras en [data-model.md](../data-model.md).

## Comunes

- **Respuesta 200**: el fichero, con `Content-Disposition: attachment; filename="<nombre>"`,
  `Cache-Control: no-store`, `URLkit-Report-Format: 1.0.0` y las cabeceras `RateLimit-*`.
  - `format=html`: `text/html; charset=utf-8`, con `Content-Security-Policy: sandbox; default-src
    'none'; style-src 'unsafe-inline'`.
  - `format=csv`: `text/csv; charset=utf-8; header=present`, con BOM.
- **Nombres de fichero**: `urlkit-history-report-<AAAA-MM-DD>.<html|csv>` y
  `urlkit-batch-<id>-report.<html|csv>`.
- **Errores**: el cuerpo JSON de siempre (`ApiError`), nunca un informe parcial.
- **Límites**: grupo `reports` (data-model.md), con `429 quota.exceeded`.
- **Plan sin informes**: `403 report.unavailable`.

## `GET /v1/account/history/report`

Etiqueta `account`, esquema `accountSession` (006). Una clave `uk_` es `401 auth.invalid` (FR-032).

Consulta: `format` (obligatorio), `lang` (obligatorio), `tool`, `domain`, `from`, `to` (como
`GET /v1/account/history`).

| Estado | Cuándo | Cuerpo |
|---|---|---|
| 200 | Informe generado | El fichero |
| 400 | Consulta mal formada | `request.invalid` |
| 401 | Sin sesión, sesión caducada o una clave | `auth.invalid` / `auth.missing` (006) |
| 403 | El plan no tiene informes | `report.unavailable` |
| 422 | La selección no tiene entradas | `report.empty` |
| 422 | La selección tiene más entradas que `report.maxEntries` | `report.too-many-entries`, con `message.params.max` y `message.params.count` |
| 429 | Límite `reports` | `quota.exceeded` |
| 503 | Base de datos no disponible | Como en la 006 |

Con la organización desactivada, el informe sigue funcionando (spec, edge cases).

## `GET /v1/batches/{id}/report`

Etiqueta `batches`, esquema `apiKey` (003). La autenticación y la organización, como en el resto de
`/v1/batches` (005).

Consulta: `format` (obligatorio), `lang` (opcional; `en` si falta).

| Estado | Cuándo | Cuerpo |
|---|---|---|
| 200 | Lote `completed` o `cancelled` | El fichero |
| 400 | Consulta mal formada | `request.invalid` |
| 401 / 403 | Como en la 005 | Como en la 005 |
| 403 | El plan no tiene informes | `report.unavailable` |
| 404 | El lote no existe, es de otra organización, se borró o caducó | `batch.not-found` |
| 409 | El lote está `queued` o `running` | `batch.not-finished` |
| 422 | El lote tiene más entradas que `report.maxEntries` | `report.too-many-entries` |
| 429 | Límite `reports` | `quota.exceeded` |

Un lote siempre tiene al menos una entrada, así que nunca responde `report.empty`. Generar el informe
no cambia el lote ni su `expiresAt` (FR-004).

## Códigos nuevos (`packages/contracts/src/errors.ts`)

| Código | Estado | Significado |
|---|---|---|
| `report.empty` | 422 | La selección no tiene ninguna entrada |
| `report.too-many-entries` | 422 | La selección supera el máximo de entradas por informe del plan |
| `report.unavailable` | 403 | El plan de la organización no tiene informes |
| `batch.not-finished` | 409 | El lote todavía se está procesando |

Cada código tiene su texto en `packages/i18n` (es y en), con la prueba de paridad.

## Documento (`format=html`), formato 1.0.0

En este orden, todo en el idioma pedido:

1. Título («Informe de URLkit»), fuente, selección, fecha de generación, número de entradas, versión
   del formato y versiones de datos (con el aviso si hay más de una).
2. Aviso fijo: el documento contiene las URLs completas analizadas.
3. Resumen (data-model.md, «Resumen»), en tablas pequeñas con `<caption>`.
4. Tabla de entradas: nº, herramienta, fecha, URL, dominio, resultado resumido (las columnas propias
   de la herramienta en texto) o error, versión.

Garantías (research R4): sin `<script>`, sin `<a>`, sin `<img>`, sin `<form>`, sin recursos externos;
CSP en `<meta>`; todo el contenido de los resultados escapado; CSS de impresión.

## CSV (`format=csv`), formato 1.0.0

Columnas comunes, en este orden:

| Columna | Contenido |
|---|---|
| `position` | Nº de la fila (1…) |
| `tool` | Identificador de la herramienta |
| `at` | Fecha ISO 8601 (UTC) |
| `url` | URL de entrada (vacía si la entrada del lote no era válida) |
| `domain` | Dominio registrable (vacío si no lo hay) |
| `status` | `done`, `error` o `skipped` |
| `error_code` / `error_text` | Código del error y su texto |
| `catalog_version` | La versión que declara el resultado |

Después, las columnas de cada herramienta presente, en el orden fijo de las once, con su prefijo
(research R3). Una columna de mensajes da dos: `<nombre>_codes` y `<nombre>_text`. La lista cerrada
es `ROW_COLUMNS` de `apps/api/src/reports/rows.ts`:

| Herramienta | Columnas |
|---|---|
| `clean` | `clean_output`, `clean_changed`, `clean_removed`, `clean_unwrapped`, `clean_mode` |
| `parse` | `parse_registrable_domain`, `parse_scheme`, `parse_host`, `parse_params`, `parse_warnings_codes`, `parse_warnings_text` |
| `inspect` | `inspect_final`, `inspect_hops`, `inspect_stop`, `inspect_flags` |
| `diff` | `diff_equivalent`, `diff_differences`, `diff_cosmetic` |
| `explain` | `explain_real_domain`, `explain_cautions_codes`, `explain_cautions_text` |
| `headers` | `headers_status`, `headers_final`, `headers_failing`, `headers_failing_headers`, `headers_cookie_findings` |
| `metadata` | `metadata_title`, `metadata_final`, `metadata_warnings_codes`, `metadata_warnings_text` |
| `tls` | `tls_protocol`, `tls_days_remaining`, `tls_problems_codes`, `tls_problems_text`, `tls_blocked_codes`, `tls_blocked_text` |
| `dns` | `dns_outcome`, `dns_dnssec`, `dns_warnings_codes`, `dns_warnings_text` |
| `security` | `security_final`, `security_high`, `security_medium`, `security_low`, `security_info`, `security_high_findings_codes`, `security_high_findings_text` |
| `reputation` | `reputation_final`, `reputation_listed`, `reputation_not_consulted`, `reputation_matches_codes`, `reputation_matches_text` |

Al final, repetidas en cada fila: `report_source`, `report_selection`, `report_generated_at`,
`report_format`.

Reglas: RFC 4180, CRLF, UTF-8 con BOM; las listas dentro de una celda se separan con `; `; toda celda
que empiece por `=`, `+`, `-`, `@`, tabulador o retorno de carro lleva un `'` delante (FR-024).

`reputation_listed` y `reputation_not_consulted` son **recuentos**: saltos con alguna fuente que
los da por listados, y fuentes que no se pudieron consultar. No son veredictos, así que un destino
que la protección SSRF bloqueó sale con los dos a `0`, porque no hubo ningún salto que buscar; lo que
distingue ese caso es `reputation_final` vacío (comprobado en producción, 001/T113).

**Compatibilidad**: añadir una columna es MINOR del formato; quitar una, renombrarla o cambiar su
significado es MAJOR y sigue la deprecación del contrato (Principio X). Las columnas de `reputation`
(010) son la subida que llevó el formato de **1.0.0 a 1.1.0**; los ejemplos de «Comunes» y de los
documentos citan todavía 1.0.0, y el servidor envía `URLkit-Report-Format: 1.1.0`.

## Web (`apps/web`)

- En `/[lang]/account/history`, junto a «Descargar», el botón «Descargar informe». Abre en línea la
  elección «Documento» / «CSV», el aviso de que el fichero lleva las URLs completas, y «Descargar» y
  «Cancelar». Pide `GET /v1/account/history/report` con los filtros de la lista, `lang` de la página y
  la sesión; guarda el fichero con un `Blob`.
- Con la lista vacía (sin entradas o sin resultados para el filtro), el botón está desactivado y un
  texto lo explica. Los errores del servidor se muestran con su texto, como el resto de la isla.

## CLI del operador

Sin cambios: los informes no se guardan, así que no hay nada que listar ni borrar.
