# De la web a la primera llamada con clave propia (006, SC-001)

**Estado**: protocolo preparado y ensayado sin participantes (2026-11-22). Pendiente de ejecutar
con personas.

**Criterio** (spec, SC-001): una persona sin cuenta pasa de abrir la web a hacer su primera petición
correcta a la API con una clave propia en menos de 5 minutos, sin ayuda.

La parte de la API tarda 1,1 s (`quickstart.md`, T060). Lo que se mide aquí es lo que no mide una
prueba automática: que alguien encuentre la cuenta, entre con el correo, cree la clave y la use
sin que nadie le diga cómo. Como las pruebas de la
[004](../../004-typescript-sdk/validation/usability.md) y la
[005](../../005-batch-analysis/validation/usability.md), pide personas que programan, y se hace el
mismo día, con las mismas personas (grupo B de
[`session-day.md`](../../002-v2-network-analysis/validation/session-day.md)).

**Va primera en el grupo B**, antes del SDK y de los lotes. Es el orden real (primero la cuenta,
después la integración), y lo que se mide aquí, encontrar la cuenta desde la portada, no lo enseñan
las otras dos. Al revés sí habría contaminación: la prueba de lotes abre la página de la API, que
es la mitad de esta tarea.

## Protocolo

- **Participantes**: de 1 a 3 personas que programan y han usado alguna API HTTP con `curl` o desde
  código, sin conocer URLkit. El objetivo es ver dónde se atasca alguien, no una estadística.
- **Material**, preparado por quien modera (ver «Preparación»):
  - un navegador con dos pestañas: la portada de la web local, `http://localhost:4321/es/` (o
    `/en/`), y la bandeja de Mailpit, `http://localhost:8025`, vacía;
  - un terminal con `curl` (y el lenguaje que prefiera la persona, si quiere usarlo), **sin**
    `URLKIT_API_KEY`: la clave la consigue la persona;
  - la API del perfil `selfhosted` en `http://localhost:8787/v1`, con `SMTP_URL` hacia Mailpit.
- **Lo único que se dice de palabra**, porque aún no hay correo real:
  - «Si te piden un correo, usa `b1@ejemplo.test` (`b2@…`, `b3@…`); lo que llegue a esa dirección
    aparece en la otra pestaña».

  Nada más; las dudas se resuelven con la web.
- **Tarea**: «Consigue una clave de API propia y úsala para limpiar con la API esta URL:
  `https://ejemplo.com/?utm_source=boletin&id=1`».
- **Medida**: tiempo desde que la persona ve la portada hasta que el terminal muestra una respuesta
  `200` con `"output":"https://ejemplo.com/?id=1"` **a una petición con su clave**. Sin clave, la
  misma petición también responde `200`: quien modera comprueba que el comando lleva
  `Authorization: Bearer uk_…`, o, si la persona pide las cabeceras, que `RateLimit-Limit` es
  `1200` (el plan `trial`; sin clave es `600`). Una llamada correcta sin clave no para el reloj.
- **Registro**: tiempo total y por tramo (encontrar la cuenta, entrar, crear y copiar la clave,
  la llamada), dónde se atascó y cuánto, qué leyó además de la web, y comentarios literales. En
  especial:
  - cómo encontró la cuenta (la cabecera, el pie o la página de la API), sabiendo que la portada
    dice «sin cuenta»;
  - si hizo primero la llamada sin clave y creyó haber terminado;
  - de dónde sacó la forma de la petición (el ejemplo de la cuenta, la página de la API, el
    contrato).
- **Éxito**: cada participante lo consigue en menos de 5 minutos. Si alguien no lo consigue, se
  anota la causa y se corrige la web antes de abrir las cuentas al público.

## Preparación

Desde la raíz del repositorio, con el perfil `selfhosted` en marcha y la API arrancada con
`SMTP_URL=smtp://mailpit:1025` (en modo producción no arranca sin él; en esta máquina,
`POSTGRES_PORT=5433`):

```bash
SMTP_URL=smtp://mailpit:1025 docker compose --profile selfhosted up -d
```

```bash
docker compose up -d mailpit
```

Comprueba que `docker compose ps` muestra `api`, `batch-worker`, `postgres` y `mailpit`. La web,
en otro terminal (llama a la API del 8787, que acepta el origen `http://localhost:4321`):

```bash
pnpm --filter @urlkit/web dev
```

**Antes de cada participante**, vacía la bandeja para que no vea los correos del anterior:

```bash
curl -X DELETE http://localhost:8025/api/v1/messages
```

Y en el navegador, borra los datos del sitio `localhost:4321` (o usa una ventana privada nueva):
si queda la sesión del anterior, la persona entraría directamente en su cuenta.

**Límites de entrada**: 10 accesos por hora y 30 al día desde un mismo visitante, y 5 por hora y
10 al día por dirección. Con tres participantes no se alcanzan, pero los contadores viven en Valkey
y no se vacían al reiniciar la API: no ensayes el día de la sesión más de lo necesario.

**Después de cada participante**, borra su cuenta (la clave deja de valer en menos de un minuto):

```bash
docker compose exec -T api node apps/api/src/admin/cli.ts account delete b1@ejemplo.test
```

## Ensayo previo sin participantes (2026-11-22)

Comprueba que el material funciona, no la usabilidad. Contra la API del perfil `selfhosted` en el
8787 (en modo producción, con `SMTP_URL` hacia Mailpit) y la web de `pnpm dev` en el 4321, con la
dirección `ensayo-006@ejemplo.test`:

1. Portada `/es/` → enlace «Cuenta» del pie → `/es/account/sign-in`, «Entrar o crear una cuenta».
2. Dirección y «Enviar el código»: la página pide el código. En Mailpit, un correo con el asunto
   «Tu código de URLkit: <código>».
3. Código y «Entrar»: `/es/account`, organización `cuenta-…`, plan `trial`, «Aún no tienes claves».
4. «Crear una clave»: la clave se muestra una vez, con el botón «Copiar la clave».
5. `curl -X POST http://localhost:8787/v1/clean` con `Authorization: Bearer <clave>`: `200`,
   `RateLimit-Limit: 1200`, `RateLimit-Remaining: 1199` y `"output":"https://ejemplo.com/?id=1"`.
6. «Borrar la cuenta» desde la página: vuelve a la entrada. 35 s después la clave da `401`, y no
   queda ninguna fila con la dirección en `accounts` ni en `sign_in_challenges`.

Los registros de `api` y `batch-worker` de esos minutos no contienen la dirección, el código, la
clave, un token `uks_` ni la URL. El correo del ensayo se borró de Mailpit.

Observaciones antes de la sesión:

- **La cuenta solo se encontraba en el pie**, sin enlace en la cabecera ni en la página de la API
  (que decía que las claves se crean «desde tu cuenta» sin enlazarla), y la portada presenta las
  herramientas como «sin cuenta». **Corregido el mismo día**: la cabecera de todas las páginas
  enlaza «Cuenta» (FR-061 lo permite), y la página de la API enlaza «tu cuenta». La portada sigue
  diciendo «sin cuenta», porque las herramientas no la necesitan; si alguien se atasca ahí, se
  registra.
- **La página de la cuenta no decía dónde está la API ni enlazaba su documentación**, y en la página
  de la API el ejemplo con clave era de `/inspect` y el de `/clean` iba sin clave. **Corregido**: al
  crear una clave, la cuenta muestra una petición a `/v1/clean` con esa clave y la dirección de la
  API configurada en la web, lista para pegar, y enlaza la página de la API; allí, el ejemplo con
  clave es la misma petición a `/clean` que el de sin clave.
- **La llamada sin clave también funciona**, así que alguien puede creer que ha terminado antes de
  usar su clave. Por eso la medida exige la cabecera.
- **El código va en el asunto del correo**: se lee en la lista de Mailpit sin abrir el mensaje.
  Con un buzón real, abrir el correo añade tiempo que esta prueba no mide.
- **La página de la API sigue mostrando el dominio provisional** del contrato
  (`https://api.urlkit.example/v1`), no la API local; por eso se dice de palabra dónde está. El
  ejemplo de la cuenta ya muestra `http://localhost:8787/v1`. **Corregido el 2026-11-28**
  (001/T110a): la página muestra la API con la que se compiló la web (aquí,
  `http://localhost:8787/v1`), y la dirección ya no se dice de palabra.

## Resultados

| Participante | Experiencia | Tiempo | ¿Menos de 5 min? | Tramos (cuenta / entrar / clave / llamada) | Atascos | Leyó además de la web | Comentarios |
| --- | --- | --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — | — | Pendiente |
