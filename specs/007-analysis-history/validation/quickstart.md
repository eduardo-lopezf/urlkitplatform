# Validación: escenarios del quickstart (007/T045)

**Fecha**: 2026-11-26. **Contra**: la API del perfil `selfhosted` en el 8787, reconstruida con el
código de la 007 (migración `0004-history` aplicada al arrancar, datos de desarrollo intactos), con
`SMTP_URL` hacia Mailpit; y la web de `pnpm --filter @urlkit/web dev` en el 4321. Las cuentas se
crearon entrando de verdad (código leído en Mailpit) y se borraron al terminar.

Los escenarios de API se ejecutaron con un script desechable (fuera del repositorio) que solo usa
la API pública, Mailpit, la CLI y `psql`; los de la web, en el navegador.

| # | Escenario ([quickstart.md](../quickstart.md)) | Resultado |
|---|---|---|
| 1 | Security Analysis con sesión: «Guardar en el historial» abre el aviso | ✅ «Se guardará en tu historial la URL completa…», con «Confirmar» y «Cancelar». Hasta ahí, ninguna petición a `/v1/account/history` |
| 2 | Confirmar | ✅ `POST /v1/account/history` → 201; «Guardado en tu historial.» con el resultado en pantalla. Por API: guardar un Security Analysis real de `https://example.com/` → 201 |
| 3 | Guardar un resultado de Smart Cleaner | ✅ por API → 201; el aviso de que la URL sale del navegador lo cubre la e2e |
| 4 | Analizar sin guardar | ✅ cubierto por `privacy.spec.ts` (ninguna petición con `Authorization` ni lectura de la sesión) |
| 5 | Sin sesión | ✅ cubierto por `history-save.spec.ts` |
| 6 | El mismo `id` dos veces | ✅ la segunda responde 200 y el historial tiene una sola entrada |
| 7 | Historial lleno | ✅ cubierto por las pruebas de contrato (`history.full` con `max: 1000`); en la pila real no se cambió `plans.json` |
| 8 | Abrir la entrada guardada | ✅ el resultado vuelve idéntico, texto a texto, con `catalogVersion` 1.3.0; en la web, la fecha, la entrada y la versión encima del resultado |
| 9 | La misma entrada en `/en/account/history` | ✅ «Findings», «Medium severity», «Low severity»; «Saved · Nov 26, 2026» |
| 10 | «Volver a analizar» | ✅ abre `/en/security#u=…` con la URL en el campo y **no** analiza: la única petición a `/v1/security` es la del análisis original |
| 11 | `javascript:alert(1)` en una entrada | ✅ cubierto por `history.spec.ts` (texto, sin enlace activo, sin edición) |
| 12 | Filtrar por `Example.COM` y por herramienta | ✅ por API: `domain=Example.COM` encuentra las dos entradas de `www.example.com`; `tool=security`, una. En la web, `https://tienda-ejemplo.example/x` en «Dominio» deja solo esa entrada |
| 13 | Descargar | ✅ `Content-Disposition: attachment; filename="urlkit-history-2026-11-26.json"`, con las dos entradas |
| 14 | Borrar una y borrar todas | ✅ 204 y después `404 history.not-found`; `DELETE` con `delete-all` → `{ "deleted": 1 }` |
| 15 | Borrar la cuenta | ✅ 204; en PostgreSQL no queda ninguna fila de `history_entries` con la URL marcada |
| 16 | Una clave en el historial | ✅ `401 auth.invalid` |
| 17 | Organización desactivada | ✅ guardar → `403 account.organization-inactive`; consultar y descargar → 200 |
| 18 | `account list` en la CLI | ✅ `"history": 2` y ninguna URL ni dominio |

## Tiempos con un historial casi lleno

Una cuenta sembrada con `seed-history.ts` y completada con filas copiadas en PostgreSQL hasta 979
entradas, contra la API del perfil `selfhosted` (a través del puerto publicado, sin Caddy):

| Operación | Peticiones | p95 |
|---|---|---|
| Listar, 50 por página | 40 | 15,0 ms |
| Abrir una entrada | 40 | 9,6 ms |
| Guardar (bloqueo de la cuenta y recuento incluidos), de 979 a 999 | 20 | 15,5 ms |

Muy por debajo de los 200 ms del plan. Con 999 entradas, el guardado siguiente respondió
`409 history.full`, como debe. La cuenta se borró después, con su historial.

## Privacidad

- Los registros de la API de toda la validación no contienen ninguna de las URLs ni de las
  direcciones usadas (`example.com`, `tienda-ejemplo`, `marca007`, las direcciones de prueba). Los
  eventos son `history.saved`, `tool.run`, `account.*` y `api.listening`.
- La copia y la restauración se comprueban en `apps/api/tests/integration/backup.test.ts` (el
  historial viaja, con el orden de sus claves; los lotes no), ejecutada con `PG_TOOLS`.
- Al terminar, `history_entries` quedó vacía y las cuentas de prueba borradas (sus organizaciones,
  desactivadas, como hace siempre el borrado de una cuenta).

## Lo que encontró

- **Los filtros sobreviven entre cuentas en una misma pestaña** (se guardan en `sessionStorage`). Es
  lo previsto, y el protocolo de SC-007 ya pide borrar los datos del sitio entre participantes, pero
  conviene saberlo: en la validación, la lista salió filtrada por el dominio del ensayo anterior
  hasta pulsar «Quitar filtros».
- **Reconstruir la imagen recrea PostgreSQL** si se pasa `--force-recreate` a un servicio que
  depende de él. En esta máquina hay que pasar `POSTGRES_PORT=5433`, o PostgreSQL no arranca porque
  el 5432 está ocupado (`CLAUDE.md`). Pasó una vez durante esta validación y se resolvió volviendo a
  levantarlo con el puerto correcto; los datos, que viven en su volumen, no se tocaron.
