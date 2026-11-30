# Research: Versión 3, quinta parte — historial personal

Cada decisión técnica con su razón y sus alternativas. La spec es [spec.md](./spec.md); el plan,
[plan.md](./plan.md). Se apoya en las decisiones de la 003, la 005 y la 006
([research](../006-user-accounts/research.md)), que no cambian salvo donde se dice.

## R1. Qué se guarda: la entrada y el resultado que la página ya tiene

- **Decisión**: la petición de guardar lleva `{ id, tool, input, result }`:
  - `input` es el cuerpo de petición de la herramienta, el mismo que define su endpoint (por
    ejemplo, `{ url, mode, keep }` en clean);
  - `result` es su respuesta 200, tal como la devolvió la API (herramientas de red) o el núcleo en
    el navegador (las cuatro locales, que producen la misma forma);
  - `id` es un UUID que genera la página (R6).

  La API valida `input` con el esquema de petición de la herramienta (`TOOL_REQUESTS`, de la 005) y
  `result` con su esquema de respuesta (`TOOL_RESULTS`, nuevo, al lado de `TOOL_REQUESTS` en
  `packages/contracts`). Una entrada que no los cumple se rechaza con `request.invalid`. Las
  versiones de datos ya van dentro del resultado (`catalogVersion` y las demás que declare cada
  herramienta), así que no se guardan aparte.
- **Razón**:
  - El resultado es una foto de un momento (spec, historia 2): no se puede volver a calcular, porque
    la red cambia. Recalcularlo para «comprobarlo» gastaría una petición saliente por guardado y
    daría otro resultado.
  - El resultado se guarda en códigos y parámetros, no en texto, así que se muestra en el idioma
    actual (FR-011) y sigue el Principio X.
  - Validar con los esquemas del contrato impide guardar algo que la web no sabe mostrar, sin
    lógica nueva: los esquemas ya existen.
- **Lo que no garantiza**: la persona podría alterar el resultado en su navegador antes de
  guardarlo. Es su archivo personal, no una certificación (spec, Assumptions).
- **Alternativas**: guardar solo la URL y volver a analizar al abrir (no es historial, es una lista
  de marcadores, y cuesta peticiones de red); que la API ejecute el análisis y lo guarde en la misma
  petición (obliga a mandar la sesión a las herramientas, que la 006 prohíbe, y haría que guardar
  una herramienta local enviase la URL antes de que la persona lo pida).

## R2. El botón de guardar, en las páginas de las herramientas, sin leer la sesión antes de tiempo

- **Decisión**:
  - Un componente `SaveToHistory.vue` bajo cada resultado. Pulsarlo despliega, en línea, el aviso
    («se guardará la URL completa»; en las locales, también «saldrá de tu navegador») con
    «Confirmar» y «Cancelar». Son dos acciones (SC-001) y ninguna ventana emergente (FR-041).
  - Solo al confirmar, el componente importa dinámicamente `lib/history-save.ts`, que lee el token
    de la sesión y envía la petición a `/v1/account/history`. Antes de confirmar, la página no carga
    ese código, no lee la sesión de `localStorage` y no envía nada.
  - Sin sesión, al confirmar se muestra «Entra en tu cuenta para guardar», con un enlace que abre
    la entrada en otra pestaña. El resultado sigue en pantalla y se puede guardar al volver.
- **Fronteras**: la regla `account-session-only-in-account-islands` de `pnpm boundaries` pasa a
  admitir un importador más, `lib/history-save.ts`, y una regla nueva hace que solo
  `SaveToHistory.vue` importe `history-save.ts`. Una prueba e2e instrumenta `localStorage.getItem`
  y comprueba que ninguna página de herramienta lee la clave de la sesión antes de confirmar
  (SC-002).
- **Cambio en la 006**: FR-052 y SC-003 pasan a decir «salvo en la petición de guardar confirmada».
  La prueba e2e de la 003 y la 006 («ninguna página de herramienta envía `Authorization`») gana esa
  única excepción, con su propia prueba.
- **Cuentas desactivadas**: la web es estática y no sabe si la API tiene cuentas. El botón aparece
  siempre, como el enlace «Cuenta» de la cabecera; si al confirmar la API responde
  `503 account.unavailable`, la página dice que el historial no está disponible. La spec se corrige
  en ese caso límite.
- **Alternativas**: leer la sesión al cargar para mostrar el botón solo con sesión (cada página de
  herramienta leería la sesión en cada visita, justo lo que la 006 evita); guardar desde la página
  de la cuenta pegando un enlace compartible (rompe la foto del momento en las herramientas de red).

## R3. Mostrar una entrada: los resultados, en componentes propios

- **Decisión**: el marcado de cada resultado sale de su isla a un componente
  `apps/web/src/results/<Tool>Result.vue`, con propiedades `result` y `lang`. La isla de la
  herramienta y la página del historial usan el mismo componente. La página del historial lo carga
  con importación dinámica, solo el de la herramienta de la entrada abierta.
- **Razón**: «como se mostró al guardarlo» (FR-011) solo es verificable si se usa el mismo código
  para mostrarlo. Es una extracción, no un rediseño: las pruebas e2e actuales de las herramientas
  deben pasar sin cambios (SC-006).
- **Presupuesto**: las páginas de las herramientas no ganan JS por la extracción; ganan el botón
  (unos pocos KB, sin dependencias). La más pesada hoy es Smart Cleaner, con 123,55 KB de 150. La
  página del historial carga su isla y un componente de resultado cada vez.
- **Alternativas**: mostrar la entrada en la página de la herramienta (esa página tendría que leer
  la sesión para pedir la entrada); una vista genérica del JSON (no es «como se mostró»).

## R4. Almacenamiento: una tabla, con la cuenta como dueña

- **Decisión**: migración `0004-history` con la tabla `history_entries` (detalle en
  [data-model.md](./data-model.md)). Clave foránea a `accounts.id` con `ON DELETE CASCADE`: borrar
  la cuenta, a petición o por inactividad, borra su historial sin código nuevo (FR-022). Entrada y
  resultado en `json`, no `jsonb`: como `batch_items.result` de la 005, conserva el orden de las
  claves del resultado, y el filtro nunca mira dentro de ellos.
- **Dominio para filtrar**: el servicio lo calcula al guardar con `analyzeHost` del núcleo sobre la
  URL principal de la entrada (`url`; `a` en diff; `target` en tls y dns, los mismos campos de
  `ITEM_FIELDS` de la 005), y lo guarda en una columna. El filtro por dominio normaliza lo que
  escribe la persona con la misma función, así que `https://www.Example.com/x` y `example.com`
  encuentran lo mismo.
- **Sin cifrado de columnas**: la clave estaría en el mismo servidor que la base, y la API tiene
  que descifrar para mostrar; protegería poco y complicaría las copias. La protección es la de
  siempre: solo la API toca la base (Principio IX), nada va a registros (R9) y las copias se guardan
  30 días como mucho (R8).
- **Alternativas**: guardar el historial en el navegador (no es «con cuenta» ni sobrevive a cambiar
  de equipo; la hoja de ruta pide cuenta); por organización en lugar de por cuenta (cuando haya
  equipos, el historial de una persona no debe verlo el resto: spec, Key Entities).

## R5. Límites: datos del plan

- **Decisión**: `plans.json` gana, en cada plan, la sección `history`:
  - `trial`: `maxEntries` 1 000 y `maxEntryBytes` 262 144 (256 KB);
  - `organization`: `maxEntries` 10 000 y el mismo tamaño;
  - `anonymous`: sin sección, sin historial.

  Y el grupo nuevo `history-save` del limitador: 60 por hora en `trial` y 300 en `organization`, por
  cuenta. Consultar, descargar y borrar cuentan en el grupo `account` de la 006.
- **El máximo se respeta con dos pestañas** (spec, Edge Cases): al guardar, el servicio bloquea la
  fila de la cuenta (`SELECT … FOR UPDATE`), cuenta sus entradas y solo entonces inserta, en la misma
  transacción.
- **Tamaño**: lo que cuenta es la longitud en bytes de `{ input, result }` serializado. La ruta
  limita el cuerpo con el `maxEntryBytes` mayor de todos los planes más un margen, y el servicio
  aplica el del plan: `413 history.entry-too-large`, con el máximo en los parámetros. Nunca se
  recorta (spec, Edge Cases).
- **Razón**: 256 KB es la cota de la spec (Assumptions). La primera tarea mide el resultado más
  grande de los conjuntos de referencia de la 002 (Security Analysis con el máximo de saltos) y
  confirma que cabe con margen; si no cupiera, se sube el dato del plan antes de implementar.
  1 000 entradas de 256 KB son 256 MB como cota teórica por cuenta. Son datos versionados: se
  ajustan sin cambiar la spec.

## R6. Guardar es idempotente

- **Decisión**: la página genera el `id` de la entrada (UUID v4) al confirmar. Si la API recibe un
  `id` que ya existe en esa cuenta, responde `200` con la entrada guardada en lugar de crear otra; si
  existe en otra cuenta, `409 history.id-conflict`. Un doble clic o un reintento tras un corte de red
  no duplican nada (spec, Edge Cases).
- **Alternativas**: cabecera `Idempotency-Key` (otra cosa que guardar y caducar para lo mismo);
  desactivar el botón mientras se envía (no cubre el reintento tras un corte).

## R7. Las operaciones, en `/v1/account/history`

- **Decisión**: el historial es parte de la API de la cuenta, con la etiqueta `account`, la
  credencial `accountSession` y el CORS de la 006 (R5 y R6 de la 006): una clave no da acceso
  (FR-015). Operaciones en [contracts/api-history.md](./contracts/api-history.md):
  - guardar;
  - listar con filtros y cursor;
  - leer una;
  - descargar todo;
  - borrar una;
  - borrar todas.
- **Lista ligera**: la lista devuelve de cada entrada la herramienta, el dominio, la fecha y la URL
  principal (el «resumen» de FR-010), sin el resultado; el resultado completo se pide al abrirla. Una
  página de 50 entradas pesa unos pocos KB.
- **Descarga**: un único documento JSON, `{ exportedAt, entries: [...] }`, que la API escribe por
  partes leyendo de la base con un cursor, para no tener el historial entero en memoria. Cuenta como
  una petición del grupo `account`.
- **El SDK**: la etiqueta `account` no es `tools`, así que sigue sin métodos nuevos; sus tipos se
  regeneran (006, R5).

## R8. Copias de seguridad

- **Decisión**: el historial **sí** entra en la copia diaria de PostgreSQL, a diferencia de los
  lotes. Es lo que la persona quiere conservar: perderlo en una restauración sería perder lo que
  pidió guardar. `infrastructure/README.md` cambia en dos sitios:
  - la copia ya no está «sin ninguna URL»: lleva las del historial;
  - el plazo máximo de 30 días pasa a cubrir también lo borrado del historial (FR-023).

  Recomienda además cifrar las copias que salen del servidor, sin imponer una herramienta: es una
  decisión del operador. (Precisado el 2026-11-28, 001/T110b: `infrastructure/backup.sh` las cifra
  siempre y aplica los 30 días de FR-023.)
- **Prueba**: `backup.test.ts` comprueba que el historial viaja en la copia y los lotes no.
- **Alternativas**: excluirlo como los lotes (una restauración borraría historiales sin aviso).

## R9. Lo que nunca va a un registro

- **Decisión**: la ruta de guardar no registra el cuerpo (como ninguna ruta), y las trazas llevan
  como mucho la herramienta y el dominio registrable. Las pruebas de privacidad guardan entradas con
  URLs marcadas y las buscan en los registros, las trazas y el servicio de errores, también cuando la
  validación falla y cuando la entrada es demasiado grande (FR-031, SC-005). La CLI del operador
  muestra cuántas entradas tiene cada cuenta y nada más (FR-030).

## R10. Pruebas

- **Decisión**:
  - Pruebas primero en `apps/api/src/history/`: validación con `TOOL_RESULTS`, cálculo del dominio,
    máximo de entradas, tamaño e idempotencia, con un `HistoryStore` en memoria.
  - Integración con PostgreSQL real:
    - migración arriba y abajo;
    - dos guardados simultáneos con una sola plaza libre: solo uno entra;
    - borrar una entrada, todas, la cuenta y la cuenta por inactividad, y después buscar la URL
      marcada en todas las tablas (SC-004);
    - copia de seguridad (R8).
  - Contrato: las operaciones de `/v1/account/history` cumplen el esquema publicado; para cada una de
    las diez herramientas, el resultado de su endpoint se guarda y se lee idéntico (SC-003); una
    clave no vale en el historial.
  - e2e con Playwright y `/v1/account` simulado con `page.route`, como en la 006:
    - guardar en cada herramienta;
    - sin confirmar, ninguna petición con `Authorization` ni lectura de la sesión (SC-002);
    - abrir una entrada y «Volver a analizar»;
    - filtros, descarga y borrado;
    - axe en las páginas nuevas.
  - Las e2e de las diez herramientas pasan sin cambios tras extraer sus resultados (R3, SC-006).
