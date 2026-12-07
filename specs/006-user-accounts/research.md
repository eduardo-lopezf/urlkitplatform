# Research: Versión 3, cuarta parte — cuentas y autoservicio

Cada decisión técnica con su razón y sus alternativas. La spec es [spec.md](./spec.md); el plan,
[plan.md](./plan.md). Se apoya en las decisiones de la 003 ([research](../003-api-keys/research.md))
y la 005 ([research](../005-batch-analysis/research.md)), que no cambian.

## R1. La sesión viaja en `Authorization`, no en una cookie

- **Decisión**: al entrar, la API devuelve un **token de sesión** opaco que la página de la cuenta
  guarda en `localStorage` y envía en `Authorization: Bearer` a las operaciones de `/v1/account`.
  La web sigue sin usar ninguna cookie. El token tiene la forma `uks_<id>_<secreto>`, como las
  claves (`uk_`), y se guarda igual: identificador y SHA-256 del secreto (003, R2).
- **Razón**:
  - `docs/privacidad.md` promete «No se usan cookies. Ninguna, tampoco técnicas». Con el token en
    `Authorization` la promesa sigue siendo cierta; solo cambia la frase sobre lo que se guarda en el
    navegador, y solo en las páginas de la cuenta (FR-052).
  - El dominio y el DNS siguen sin decidir, y el despliegue debe poder hacerse sin dominio. Una
    cookie de la API leída desde la web solo funciona si las dos comparten dominio registrable: con
    la web en `*.pages.dev` y la API en otro sitio sería una cookie de terceros, que los navegadores
    bloquean. El token funciona con cualquier par de orígenes.
  - Con el token en `localStorage`, cerrar la sesión en una pestaña la cierra en las demás (evento
    `storage`), como pide la historia 1.
- **Riesgo y cómo se acota**: un script inyectado podría leer `localStorage`. La web no carga
  scripts de terceros y su CSP solo admite los suyos por hash (001/T099), así que no hay por dónde
  entrar. Además, una sesión no es una clave: no sirve en los endpoints de las herramientas, caduca
  sin actividad y la persona puede cerrarlas todas (FR-003).
- **Alternativas**: cookie `HttpOnly` en el dominio de la API (exige compartir dominio registrable
  con la web, y rompe la promesa de «ninguna cookie»); páginas de la cuenta servidas por la propia
  API, con su cookie de primera parte (la API pasaría a renderizar HTML, fuera del sistema de diseño
  de la web); `sessionStorage` (se pierde al cerrar la pestaña, y una sesión de 30 días no tendría
  sentido).

## R2. Entrar: un código y un enlace en el mismo correo

- **Decisión**:
  - `POST /v1/account/sign-in` con la dirección responde **siempre** 202 con un `challengeId`, tenga
    cuenta o no (FR-004). Si no la tiene, la cuenta se crea al verificar.
  - El correo lleva un **código de 6 cifras** y un **enlace** a la página
    `/<lang>/account/sign-in#t=<token>`. El token va en el fragmento, que el navegador no envía: no
    queda en los registros del CDN ni de nadie.
  - El código se envía con el `challengeId` que la página guardó al pedirlo. El enlace abre una
    página con un botón «Entrar»; solo ese botón envía el token del enlace. Un filtro de correo que
    abra el enlace no gasta nada (FR-002).
  - Usar el código o el enlace anula los dos. El reto caduca a los **15 minutos**; tras **5 códigos
    erróneos** queda anulado.
  - Se guardan solo resúmenes SHA-256 del código y del token del enlace, con el número de intentos.
- **Razón**: un código de 6 cifras tiene un millón de valores; con 5 intentos por reto y los límites
  de R9, adivinarlo es inviable. Un resumen rápido basta porque el reto vive 15 minutos.
- **Alternativas**: solo enlace o solo código (descartados en la aclaración); enlace que abre la
  sesión con un `GET` (lo gastan los filtros de correo).

## R3. Envío de correo por SMTP, con Mailpit en desarrollo

- **Decisión**: la API envía los correos por **SMTP** con `nodemailer`, configurado con `SMTP_URL`.
  En desarrollo, Compose añade **Mailpit**, que recibe todo el correo y lo muestra en su web local
  (`http://localhost:8025`); en producción `SMTP_URL` apunta al proveedor que se elija. El código
  es el mismo en los dos sitios: solo cambia `.env`.
- **Razón**:
  - El proveedor de correo está sin elegir, como el VPS y el DNS. SMTP vale para cualquiera, y
    cambiar de proveedor es cambiar una variable.
  - Los códigos no pueden ir a un log ni en desarrollo (FR-053); Mailpit permite verlos sin
    escribirlos en ningún registro.
  - `nodemailer` no tiene dependencias en tiempo de ejecución y lleva más de una década siendo el
    cliente SMTP de referencia en Node.
- **El proveedor** entra en la tabla de proveedores de `docs/privacidad.md`, que dice qué recibe (la
  dirección y el contenido del correo) antes de abrir las cuentas (FR-054). Sin `SMTP_URL`, las
  cuentas están desactivadas fuera de producción y la API no arranca en producción, como con
  `DATABASE_URL` (003, R10).
- **Alternativas**: el cliente HTTP de un proveedor concreto (ata el código a un proveedor aún sin
  elegir); escribir los códigos en la consola en desarrollo (contradice FR-053 y es fácil que llegue
  a producción); un servidor SMTP propio (entregar correo sin acabar en spam exige reputación de IP,
  SPF, DKIM y DMARC: es un servicio, no una pieza).

## R4. Datos de las cuentas en PostgreSQL

- **Decisión**: migración `0003-accounts` con tres tablas en el esquema de `apps/api`:
  `accounts` (dirección normalizada, organización, fechas), `account_sessions` (resumen del token,
  última actividad) y `sign_in_challenges` (retos de acceso y de cambio de correo). Detalle en
  [data-model.md](./data-model.md).
- **Una cuenta, una organización** (FR-010): `accounts.organization_id` es único. La organización se
  crea con la cuenta, con un nombre generado (`cuenta-<8 caracteres>`), porque el nombre de una
  organización es único y la spec no pide otro dato.
- **Dirección normalizada**: en minúsculas y sin espacios alrededor; única. No se intenta reconocer
  alias (`+etiqueta`) ni puntos de proveedores concretos: serían reglas por proveedor.
- **Razón**: mismo dueño del esquema y mismo módulo de base de datos que la 003 (Principio IX). Un
  servicio de identidad aparte añadiría una frontera para tres tablas.
- **Alternativas**: un proveedor de identidad gestionado (manda las direcciones a un tercero y añade
  una dependencia de pago); guardar las sesiones en Valkey (no es duradero en el Compose actual, 005
  research R1).

## R5. Las operaciones de cuenta en `/v1/account`

- **Decisión**: las operaciones de la cuenta son parte del contrato público `/v1`, con la etiqueta
  `account` y el esquema de seguridad `accountSession`, distinto de `apiKey`. Una sesión **no**
  sirve en las herramientas ni en los lotes (allí sería una clave no válida, `auth.invalid`), y una
  clave **no** sirve en `/v1/account` (allí sería `auth.invalid`). Operaciones en
  [contracts/api-account.md](./contracts/api-account.md).
- **Razón**: el Principio IV pide que lo que hace la web esté en la API pública. Separar sesiones y
  claves impide que una sesión robada en el navegador sirva para gastar la cuota de la API, y que
  una clave filtrada sirva para crear más claves.
- **El SDK**: la etiqueta `account` no es `tools`, así que su prueba de cobertura no pide métodos;
  sus tipos se regeneran (005, R12).
- **Alternativas**: un prefijo fuera de `/v1` (sería una API no documentada para lo que hace la
  web); una sola credencial para todo (mezcla dos riesgos distintos).

## R6. CORS y la cabecera `Authorization` desde la web

- **Decisión**: CORS permite `Authorization` y los métodos `DELETE` **solo** en `/v1/account/*` y
  solo desde el origen de la web. En el resto de `/v1` no cambia: las claves siguen sin poder
  enviarse desde un navegador de otro origen (003, R9).
- **La prueba e2e de la 003** («the web never sends an Authorization header») pasa a decir: ninguna
  página de herramienta lo envía, con sesión o sin ella; solo las de la cuenta, y solo a
  `/v1/account` (FR-052, SC-003).
- **Alternativas**: abrir `Authorization` en todo `/v1` (invitaría a poner claves en páginas web).

## R7. Las páginas de la cuenta, en la web estática

- **Decisión**: páginas de Astro como las demás, `/[lang]/account` (con sus subpáginas
  `/[lang]/account/sign-in` para pedir el acceso, escribir el código y confirmar el enlace), con la
  misma ruta en los dos idiomas, como las herramientas, con una isla Vue que habla con `/v1/account`. Solo esas páginas cargan la
  isla y leen el token de `localStorage`; las de las herramientas no cargan nada de la cuenta. El
  enlace «Cuenta» de la cabecera es un enlace normal: no comprueba si hay sesión (FR-061).
- **Presupuesto de JS**: hoy `pnpm size` suma el JS de todas las páginas (144,3 KB de 150) como cota
  superior de lo que carga cada una. La isla de la cuenta no usa ninguna dependencia nueva y debe
  quedarse en unos pocos KB. Si la suma pasara de 150 KB, se mide por página, que es lo que fija la
  constitución («JavaScript inicial < 150 KB comprimido» de una página), en lugar de subir el
  límite.
- **Alternativas**: una aplicación aparte para la cuenta (otro despliegue y otro sistema de diseño);
  servirla desde la API (R1).

## R8. Planes: el de prueba y el máximo de claves

- **Decisión**: `plans.json` gana el plan **`trial`** y, en cada plan, `maxActiveKeys`.
  - `trial`: 1 200 por hora en las herramientas locales; 30 por hora y 150 al día en cada
    herramienta de red; 600 por hora en `batches`; lotes de hasta 50 entradas, 200 al día y uno a la
    vez (FR-011); 5 claves activas.
  - `organization`: 20 claves activas; el resto, sin cambios.
  - `anonymous`: sin claves.
- **Razón**: FR-011 pide límites entre los anónimos y los de `organization`: tres veces los anónimos
  en las herramientas de red y el doble en las locales. Son datos versionados (Principio X): se
  ajustan sin cambiar la spec. 20 claves para `organization` cubren las organizaciones que crea hoy
  el operador sin dejarlo ilimitado.
- **Alternativas**: el mismo límite de claves en todos los planes (no deja diferenciar planes de pago
  después).

## R9. Límites de uso de los accesos

- **Decisión**: dos grupos nuevos del limitador, con el seudónimo diario de la IP de la 001:
  - `account-sign-in`: 10 peticiones de acceso por hora y 30 al día por visitante;
  - por dirección: 5 correos por hora y 10 al día a una misma dirección, contados con un HMAC
    diario de la dirección, como el de la IP, para que nadie pueda llenar el buzón de otra persona.
    El tope diario se añadió el 2026-12-05: sin él eran 120 correos al día, y unos 600 intentos de
    código contra una cuenta.
  - El resto de operaciones de `/v1/account` cuentan en `account`, 600 por hora por cuenta.
- **Razón**: FR-006 pide límites separados de los de las herramientas. El HMAC diario permite contar
  por dirección sin guardarla en Valkey.

## R10. Cambio de correo y borrado

- **Decisión**:
  - **Cambio** (FR-007): `POST /v1/account/email` crea un reto de propósito `email-change` para la
    dirección nueva y le envía un código; al verificarlo, la dirección cambia, se cierran todas las
    sesiones y la dirección antigua recibe un aviso. Una dirección que ya tiene cuenta responde igual
    que una libre, y el código nunca llega a funcionar (FR-004).
  - **Borrado** (FR-040): `DELETE /v1/account`, con la dirección escrita como confirmación, borra la
    fila de la cuenta (y en cascada sus sesiones y retos) y desactiva la organización. Sus claves
    dejan de funcionar en menos de un minuto por la caché de verificación de la 003, y sus lotes se
    cancelan por el barrido de la 005 (FR-026). La organización y sus recuentos quedan, sin ningún
    vínculo con una persona (FR-041), y los recuentos se borran a los 13 meses como siempre.
- **Inactividad** (FR-042): la API revisa una vez al día las cuentas cuya última actividad (último
  acceso o último uso de una de sus claves, según `usage_daily`) tiene más de 23 meses, les envía el
  aviso y anota la fecha; a los 24 meses sin actividad desde entonces, las borra como en FR-040.
  Solo anota el aviso que el servidor de correo acepta; si no lo acepta, lo reintenta en la revisión
  del día siguiente. A los 24 meses, la cuenta cuyo aviso nunca salió se borra igual: el aviso es
  una cortesía y la dirección no se guarda más de lo prometido (precisado el 2026-12-05).

## R11. Lo que nunca va a un registro

- **Decisión**: el registrador gana la redacción de direcciones de correo (como ya hace con URLs,
  IPs y claves), y de los tokens `uks_`. Los códigos nunca se pasan a un campo de registro; las
  pruebas de privacidad buscan las direcciones, los códigos y los tokens en los registros, las
  trazas y el servicio de errores (FR-053, SC-006).

## R12. Pruebas

- **Decisión**:
  - Un `AccountStore` en memoria con la misma interfaz que el de PostgreSQL, y un `Mailer` en memoria
    que guarda los correos enviados, para leer el código en las pruebas sin registrarlo.
  - Integración con PostgreSQL real: migración arriba y abajo, retos, sesiones, cambio de correo,
    borrado (SC-007: la dirección no queda en ninguna tabla) e inactividad con reloj inyectado.
  - Contrato: las operaciones de `/v1/account` cumplen el esquema publicado; una sesión no vale en las
    herramientas ni una clave en la cuenta; las herramientas no cambian (SC-002).
  - e2e con Playwright, con `/v1/account` simulado con `page.route` como el resto de las e2e de la
    web (que no arrancan la API): crear la cuenta, entrar con el código y con el enlace, crear una
    clave; ninguna página de herramienta envía `Authorization` ni lee el token (SC-003). Mailpit se
    usa en la prueba de integración del envío SMTP y en el quickstart (corregido en T002).
  - Accesibilidad y presupuesto de las páginas nuevas con las puertas de siempre (SC-008).
