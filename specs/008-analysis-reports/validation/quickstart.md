# Validación: escenarios del quickstart (008/T035, T037)

**Fecha**: 2026-11-27. **Contra**: la API del perfil `selfhosted` en el 8787, reconstruida con el
código de la 008 (contrato 1.6.0), con `SMTP_URL` hacia Mailpit; y la web de
`pnpm --filter @urlkit/web dev` en el 4321. La cuenta se creó entrando de verdad (código leído en
Mailpit) y el historial con `seed-history.ts --report`; la organización y la clave del lote, con la
CLI. Todo se borró al terminar.

Los escenarios de API se ejecutaron con un script desechable (fuera del repositorio) que solo usa la
API pública; los de la web, en el navegador.

| # | Escenario ([quickstart.md](../quickstart.md)) | Resultado |
|---|---|---|
| 1 | «Descargar informe» abre la elección de formato y el aviso | ✅ en el navegador, contra la API real: «Formato del informe», «Documento» marcado, el aviso de las URLs completas, «Descargar» y «Cancelar»; ninguna petición de informe hasta confirmar (también en `history-report.spec.ts`) |
| 2 | «Documento» + «Descargar» | ✅ `GET /v1/account/history/report?format=html&lang=es` → 200, tras el preflight CORS (204). Por API: con `domain=https://expired.BADSSL.com/x`, solo las entradas de `badssl.com` y `report_selection` = `domain=badssl.com` |
| 3 | Abrir el documento sin conexión | ✅ cubierto por `history-report.spec.ts`: ninguna petición, ningún `a`, `script`, `img` ni `form`, axe en verde |
| 4 | Imprimirlo o guardarlo como PDF | ⚠️ solo por código: `@page`, la cabecera de la tabla repetida y sin colores necesarios (`report-html.test.ts`). **No se imprimió** ni se miró la vista previa de impresión |
| 5 | Abrir el CSV en una hoja de cálculo | ⚠️ solo por código: BOM, CRLF y RFC 4180 comprobados celda a celda con un analizador en la prueba (`report-csv.test.ts`). **No se abrió** en una hoja de cálculo |
| 6 | Los mismos pasos en inglés | ✅ por API: `<html lang="en">` y «Highlights of Security Analysis»; la web envía `lang=en` (e2e) |
| 7 | Un filtro sin entradas | ✅ por API: `422 report.empty`; en la web, el botón desactivado con su explicación (e2e) |
| 8 | Título o URL hostiles | ✅ cubierto por `report-html.test.ts` y `report-csv.test.ts` con los 15 vectores de `report-vectors.json` |
| 9 | Más entradas que `report.maxEntries` | ✅ cubierto por las pruebas de contrato (`422 report.too-many-entries` con `max` 1000 y `count` 1001); en la pila real no se cambió `plans.json` |
| 10 | El informe del historial con una clave | ✅ `401 auth.invalid` |
| 11 | El informe de un lote en curso | ✅ `409 batch.not-finished` |
| 12 | Un lote terminado, en los dos formatos | ✅ un lote de 1 000 entradas de Smart Cleaner: 200 en los dos formatos, 1 000 filas en orden; `expiresAt` igual antes y después de 40 informes |
| 13 | Un lote cancelado | ✅ las seis entradas que no llegó a analizar, `skipped` |
| 14 | Un lote ajeno, borrado o inexistente | ✅ `404 batch.not-found`; con una sesión en lugar de una clave, `401 auth.invalid` |
| 15 | Nada se escribe | ✅ cubierto por `report-no-copy.test.ts` contra PostgreSQL y Valkey reales (todas las tablas fila a fila; solo cambian contadores del limitador) |
| 16 | Los registros de la API | ✅ 80 eventos `report.generated` con fuente, formato, recuento y resultado, y ninguna URL ni dominio de los usados |
| 17 | El informe 31.º de la hora | ✅ cubierto por las pruebas de contrato (`429 quota.exceeded`, y el historial y los lotes siguen respondiendo) |

## Tiempos (SC-002)

Una cuenta con 1 000 entradas de Security Analysis (las 20 del script, copiadas en PostgreSQL) y un
lote de 1 000 entradas de Smart Cleaner, contra la API del perfil `selfhosted` a través del puerto
publicado. 20 informes de cada fuente y formato; entre tandas se borró el contador `reports` del
Valkey local, porque el límite es 30 por hora.

| Fuente | Formato | p95 | Máximo | Tamaño |
|---|---|---|---|---|
| Historial | html | 257 ms | 334 ms | 548 KB |
| Historial | csv | 127 ms | 130 ms | 177 KB |
| Lote | html | 151 ms | 166 ms | 482 KB |
| Lote | csv | 144 ms | 145 ms | 226 KB |

Muy por debajo de los 5 s de SC-002.

## Lo que encontró

- **El documento era 20 veces más lento que el CSV** en la primera medición (p95 3,2 s frente a
  0,16 s): `formatDate` creaba un `Intl.DateTimeFormat` por fila. Con uno por idioma, el escritor
  tarda 28 ms con 1 000 filas y el informe completo 257 ms. Estaba dentro de SC-002, pero no tenía
  sentido dejarlo.
- **El script de siembra no escribía el token** en el modo `--report`; corregido. En el intento,
  las peticiones sin sesión agotaron el límite de acceso anónimo (10 por hora) de esta máquina, como
  debe; se borró ese contador del Valkey local para seguir.
- **La caja del formato** tenía el borde por defecto del navegador; ahora sigue el estilo de los
  filtros de la misma página.
- **Queda un lote cancelado de prueba** (seis URLs de sitios públicos) de la organización
  `tiempos-008`, ya desactivada; se borra solo a las 24 horas, como todos.
