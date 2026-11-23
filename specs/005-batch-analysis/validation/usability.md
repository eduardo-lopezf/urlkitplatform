# Primer lote con la API (005, SC-007)

**Estado**: protocolo preparado y ensayado sin participantes (2026-11-17). Pendiente de ejecutar
con personas.

**Criterio** (spec, SC-007): una persona que integra la API crea su primer lote y recoge sus
resultados en menos de 10 minutos siguiendo solo la documentación de la API.

Como la prueba del SDK ([`004 validation/usability.md`](../../004-typescript-sdk/validation/usability.md)),
pide personas que programan, no los participantes sin perfil técnico de 001/T103 y 002/T098b. Puede
hacerse el mismo día y con las mismas personas que la del SDK; la hoja de resultados común está en
[`session-day.md`](../../002-v2-network-analysis/validation/session-day.md).

## Protocolo

- **Participantes**: de 1 a 3 personas que programan y han usado alguna API HTTP con `curl` o desde
  código, sin conocer URLkit. Como en la 004, el objetivo es ver dónde se atasca alguien, no una
  estadística.
- **Material**, preparado por quien modera (ver «Preparación»):
  - un terminal con `curl` (y el lenguaje que prefiera la persona, si quiere usarlo);
  - la página de la API, `/es/api` o `/en/api` de la web local (`pnpm dev`), abierta aparte; enlaza
    el contrato completo, `/v1/openapi.json`;
  - la API local en `http://localhost:8787/v1`, con el proceso de lotes en marcha;
  - una clave de prueba en la variable de entorno `URLKIT_API_KEY` del terminal.
- **Lo único que se dice de palabra**, porque aún no hay API en producción: «la API está en
  `http://localhost:8787/v1`». Nada más; las dudas se resuelven con la página y el contrato.
- **Tarea principal**: «Con tu clave, limpia en un solo lote estas tres URLs y escribe el resultado
  de cada una: `https://ejemplo.com/?utm_source=boletin&id=1`,
  `https://tienda.example/p?fbclid=abc&ref=home` y `https://blog.example/?utm_medium=x`».
- **Tarea adicional**, si sobra tiempo y sin contar para el criterio: «Borra el lote».
- **Medida**: tiempo desde que la persona abre la página de la API hasta que tiene escritos los
  tres resultados (`https://ejemplo.com/?id=1`, `https://tienda.example/p?ref=home` y
  `https://blog.example/`).
- **Registro**: tiempo, dónde se atascó y cuánto tiempo, si leyó algo además de la página y el
  contrato (el código, una búsqueda), y comentarios literales. En especial: si entendió que la
  respuesta 202 no trae los resultados, y cómo supo que el lote había terminado.
- **Éxito**: cada participante lo consigue en menos de 10 minutos. Si alguien no lo consigue, se
  anota la causa y se corrige la página de la API antes de activar los lotes para terceros.

## Preparación

Desde la raíz del repositorio, con el perfil `selfhosted` en marcha (`docker compose ps` muestra
`api`, `batch-worker` y `postgres`; en esta máquina, `POSTGRES_PORT=5433`):

```bash
docker compose exec -T api node apps/api/src/admin/cli.ts key create BatchUsability
```

La organización de prueba `BatchUsability` ya existe en la base de desarrollo (creada en el
ensayo). La clave se imprime una sola vez: se copia al terminal del participante como
`URLKIT_API_KEY` y no se guarda en el repositorio. Al terminar la sesión, se borran los lotes que
queden (o se dejan vencer a las 24 horas) y se revoca la clave con `key revoke <id>`.

## Ensayo previo sin participantes (2026-11-17)

Comprueba que el material funciona, no la usabilidad. Contra la API del perfil `selfhosted` en el
8787, con el servicio `batch-worker` y una clave de `BatchUsability`, siguiendo los pasos de la
sección «Análisis por lotes» de la página de la API con `curl`:

1. `POST /v1/batches` con `{"tool":"clean","items":[{"url":…},{"url":…}]}` responde `202`, con
   `Location: /v1/batches/<id>` y `RateLimit-Remaining: 9998`.
2. `GET /v1/batches/<id>`, tres segundos después: `completed`, `done: 2`.
3. `GET /v1/batches/<id>/results`: `https://ejemplo.com/?id=1` y `https://tienda.example/p?ref=y`.
4. `DELETE /v1/batches/<id>`: `204`.

Cuatro segundos de principio a fin. Los registros de `api` y `batch-worker` de esos minutos no
contienen ninguna de las URLs. La clave del ensayo quedó revocada.

Observaciones antes de la sesión:

- **El resultado de cada entrada es la respuesta entera de la herramienta**, y la URL limpia está en
  `result.output`. La página lo dice («exactamente lo que daría el endpoint»), pero quien no haya
  usado `/v1/clean` tiene que buscar en el contrato qué campo es. Es el atasco más probable; si
  ocurre, se registra.
- **No hay aviso al terminar**: hay que consultar el estado. Con `clean` termina en un segundo, así
  que la primera consulta ya lo ve terminado; con herramientas de red tardaría más.
- **Las URLs de ejemplo** son de dominios que no existen o que no se visitan: `clean` no hace
  ninguna petición, así que la tarea no depende de la red.

## Resultados

| Participante | Experiencia | Tiempo | ¿Menos de 10 min? | Atascos | Leyó además de la página y el contrato | Comentarios |
| --- | --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — | Pendiente |
