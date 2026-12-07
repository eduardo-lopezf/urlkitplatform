# Feature Specification: Versión 3 de URLkit, cuarta parte — cuentas y autoservicio

**Feature Branch**: `006-user-accounts`

**Created**: 2026-11-19

**Status**: Draft

**Input**: User description: "Cuentas (v3): que una persona pueda crear una cuenta en la web, iniciar
sesión, tener su organización y gestionar por sí misma sus claves de API y ver su consumo, sin
depender del operador. Base para el historial y los pagos posteriores." El alcance procede de la
hoja de ruta del `README.md` (v3: historial opcional con cuenta y API de pago), de lo que la 003
dejó fuera a propósito (registro, autoservicio de claves, correos, consulta del consumo por el
cliente) y de `docs/privacidad.md` («Qué cambiará en las próximas versiones»).

## Alcance de esta especificación

Cubre **solo las cuentas y el autoservicio**: crear una cuenta en la web, entrar y salir, tener una
organización propia, crear y revocar sus claves de API y ver su consumo, y borrar la cuenta. Es la
base sobre la que se especificarán después el historial y los pagos.

Quedan fuera, para especificaciones posteriores: historial de análisis, pagos y facturación, cambio
de plan por el cliente, informes, avisos al terminar un lote, reputación de sitios y una interfaz web
para los lotes. El SDK no gana métodos de cuenta en esta parte.

**Lo que no cambia**:

- Las diez herramientas siguen funcionando **sin cuenta**, con los mismos límites anónimos. Tener
  cuenta no cambia cómo funcionan ni lo que se guarda al usarlas.
- Las páginas de las herramientas siguen sin cookies, sin identificadores y sin llamar a la API para
  las cuatro herramientas locales.
- La API se sigue usando con claves (`Authorization: Bearer`), tal como define la 003; la cuenta
  solo es otra forma de obtenerlas y gestionarlas.
- El operador conserva su herramienta de administración y puede seguir creando organizaciones y
  claves por su cuenta.

**Orden de entrega**: primero crear la cuenta y entrar (sin eso no hay nada que probar); después,
gestionar las claves propias; por último, ver el consumo y borrar la cuenta.

## Clarifications

### Session 2026-11-19

- Q: ¿Cómo entra una persona en su cuenta? → A: Con un enlace o código de un solo uso enviado a su
  correo, sin contraseña. La plataforma no guarda contraseñas.
- Q: ¿Cuántas personas gestionan una organización? → A: Una. Cada cuenta tiene su organización y es
  su única dueña; los equipos con varias cuentas quedan para más adelante.
- Q: ¿Qué plan recibe una organización que se registra sola? → A: Un plan de prueba nuevo, con
  límites mayores que los anónimos y menores que los de `organization`. El operador puede pasarla a
  `organization` (o a otro plan) cuando quiera.
- Q: ¿El correo para entrar lleva un código, un enlace o las dos cosas? → A: Las dos. Vale
  cualquiera, y usar una anula la otra. El enlace lleva a una página que pide confirmar; abrirlo sin
  confirmar no gasta ni el enlace ni el código.
- Q: ¿Se borran solas las cuentas que nadie usa? → A: Sí, tras 24 meses sin entrar ni usar ninguna
  de sus claves, con un aviso por correo 30 días antes. El borrado es el mismo que el que pide la
  persona (FR-040).
- Q: ¿Puede una persona cambiar la dirección de correo de su cuenta? → A: Sí, desde la cuenta. La
  dirección nueva se verifica con un código, la antigua recibe un aviso y todas las sesiones se
  cierran.
- Q: ¿Puede una organización con el plan de prueba crear lotes? → A: Sí, con límites pequeños: lotes
  de hasta 50 entradas, 200 entradas al día y un lote a la vez.

### Session 2026-11-24

- FR-052 y SC-003 precisados por la 007 (historial personal): la petición de guardar en el
  historial que la persona confirma es la única de una página de herramienta que lleva la sesión.

### Session 2026-11-27

- FR-011, FR-040 y FR-042 precisados por la 009 (planes de pago).

### Session 2026-12-05

- Los correos a una misma dirección tienen también un tope diario (research R9): con solo el
  horario, cualquiera podía enviar 120 correos al día a otra persona.
- Un aviso de inactividad que el servidor de correo no acepta se reintenta cada día hasta la fecha
  del borrado (FR-042, research R10): antes se daba por enviado y la cuenta se borraba sin aviso.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Crear una cuenta y entrar (Priority: P1)

Una desarrolladora quiere usar la API de URLkit con límites mayores que los anónimos. Entra en la
web, crea una cuenta con su dirección de correo y, al terminar, tiene una organización propia con un
plan asignado. Más tarde vuelve, entra en su cuenta y sale cuando termina. Nunca ha tenido que
escribir al equipo de URLkit.

**Why this priority**: es la base de todo lo demás. Sin cuenta no hay organización propia, ni claves
de autoservicio, ni consumo que mostrar.

**Independent Test**: una persona crea una cuenta con un correo que controla, entra, ve el nombre y
el plan de su organización, sale, y al volver a entrar sigue viéndolos; mientras tanto, las páginas
de las herramientas no reciben ninguna cookie.

**Acceptance Scenarios**:

1. **Given** una persona sin cuenta, **When** pide crear una con una dirección de correo, **Then** la
   plataforma comprueba que controla esa dirección antes de dar la cuenta por creada.
2. **Given** una cuenta recién creada, **When** la persona entra por primera vez, **Then** ve su
   organización, con el plan asignado a las cuentas nuevas, sin intervención del operador.
3. **Given** una cuenta existente, **When** la persona entra y después sale, **Then** su sesión deja
   de ser válida al momento, también en otras pestañas.
4. **Given** una persona con la sesión abierta, **When** usa cualquiera de las diez herramientas en
   la web, **Then** la herramienta funciona exactamente igual que sin cuenta, y su página no envía ni
   recibe ninguna cookie ni identificador.
5. **Given** una dirección de correo que ya tiene cuenta, **When** alguien intenta crear otra con
   ella, **Then** la plataforma no revela si la dirección tiene cuenta.

---

### User Story 2 - Gestionar las claves propias (Priority: P2)

Con la cuenta creada, la desarrolladora crea una clave para su integración, la copia (se le muestra
una sola vez) y la usa en la API. Meses después crea otra para rotarla y revoca la antigua. Todo
desde su cuenta, sin pedírselo a nadie.

**Why this priority**: es el valor que justifica la cuenta: acceso a la API sin depender del
operador. Depende de la historia 1.

**Independent Test**: desde la cuenta se crea una clave, una petición a la API con ella se atribuye a
la organización con los límites de su plan; se revoca, y poco después la API la rechaza.

**Acceptance Scenarios**:

1. **Given** una persona con sesión, **When** crea una clave, **Then** ve la clave completa una sola
   vez, con su identificador corto, y puede copiarla con un clic.
2. **Given** claves creadas, **When** la persona las lista, **Then** ve el identificador corto, la
   fecha de creación y el estado de cada una, nunca la clave completa.
3. **Given** una clave en uso, **When** la persona la revoca, **Then** la API la rechaza en menos de un
   minuto, como cuando la revoca el operador (003, FR-013).
4. **Given** una organización, **When** intenta tener más claves activas que el máximo permitido,
   **Then** se le pide que revoque alguna antes de crear otra.
5. **Given** una clave creada desde la cuenta, **When** se usa en la API, **Then** se comporta
   exactamente igual que una creada por el operador: mismos límites, mismas cabeceras y mismos
   errores.

---

### User Story 3 - Ver el consumo y borrar la cuenta (Priority: P3)

La desarrolladora quiere saber cuánto ha usado cada herramienta para decidir si le basta su plan.
Desde su cuenta ve el consumo por día, herramienta y clave. Un año después deja de usar URLkit y
borra su cuenta: su dirección de correo y su acceso desaparecen, y sus claves dejan de funcionar.

**Why this priority**: completa el autoservicio y cumple el derecho a borrar los propios datos, pero
crear la cuenta y las claves ya es útil sin ello.

**Independent Test**: tras hacer peticiones con dos claves, la persona ve en su cuenta los mismos
recuentos que ve el operador; borra la cuenta, sus claves dejan de funcionar y su dirección de correo
ya no está en la plataforma.

**Acceptance Scenarios**:

1. **Given** una organización con consumo, **When** la persona lo consulta, **Then** ve los usos por
   día, herramienta y clave de los últimos 13 meses, iguales a los que ve el operador, sin ninguna
   URL ni dirección IP.
2. **Given** una persona con sesión, **When** pide borrar su cuenta y lo confirma, **Then** su
   dirección de correo y sus sesiones desaparecen, su organización queda desactivada y todas sus
   claves dejan de funcionar en menos de un minuto.
3. **Given** una organización con lotes en curso, **When** se borra la cuenta, **Then** los lotes se
   detienen y se borran como los de cualquier organización desactivada (005, FR-026).
4. **Given** una cuenta borrada, **When** alguien crea más tarde una cuenta con la misma dirección,
   **Then** obtiene una cuenta y una organización nuevas, sin nada de la anterior.

---

### Edge Cases

- **Enlaces o códigos caducados o usados**: cualquier paso de verificación de correo caduca y sirve
  una sola vez; uno caducado o usado se rechaza con un mensaje que permite pedir otro.
- **Un filtro de correo abre el enlace** antes que la persona: no gasta nada, porque abrir el enlace
  solo muestra la confirmación (FR-002).
- **Código escrito mal**: tras unos pocos intentos fallidos, ese código queda anulado y hay que pedir
  otro, para que no se pueda adivinar.
- **Intentos repetidos**: crear cuentas o pedir accesos en masa desde un mismo origen se limita, sin
  bloquear el uso anónimo de las herramientas.
- **Sesión robada o equipo compartido**: la persona puede cerrar todas sus sesiones a la vez; una
  sesión sin actividad caduca sola.
- **Organización desactivada por el operador**: la persona puede entrar y ver su cuenta y su
  consumo, pero no crear claves; la cuenta le dice que la organización está desactivada.
- **Organización creada por el operador antes de esta parte**: el operador puede vincularla a una
  cuenta, y desde entonces la persona la gestiona como si la hubiera creado ella.
- **El servicio de correo no responde**: crear la cuenta o entrar no es posible mientras tanto, con
  un aviso claro; las herramientas, la API y las sesiones abiertas siguen funcionando.
- **Cambio de correo con una sesión robada**: la dirección antigua recibe el aviso y puede escribir al
  operador; la persona no pierde la cuenta en silencio (FR-007).
- **Aviso de inactividad que no llega** (dirección que ya no existe): la cuenta se borra igual en su
  fecha; el aviso es una cortesía, no una condición. Si es el servidor de correo el que no lo
  acepta, se reintenta cada día hasta esa fecha.
- **Dirección de correo con mayúsculas o espacios**: dos formas de escribir la misma dirección son la
  misma cuenta.

## Requirements *(mandatory)*

### Functional Requirements

**Cuentas y acceso**

- **FR-001**: Una persona MUST poder crear una cuenta en la web con una dirección de correo, y la
  plataforma MUST comprobar que la controla antes de dar la cuenta por creada.
- **FR-002**: El acceso a la cuenta MUST hacerse con un correo a la dirección de la cuenta que lleva
  a la vez un código de 6 cifras y un enlace, sin contraseña. El código se escribe en la página donde
  se pidió el acceso; el enlace lleva a una página que pide confirmar la entrada. Cualquiera de los
  dos abre la sesión, y usar uno MUST anular el otro. Abrir el enlace sin confirmar MUST NOT gastar
  ni el enlace ni el código. Crear la cuenta y verificar el correo es el mismo paso que entrar por
  primera vez. La plataforma MUST NOT guardar contraseñas.
- **FR-003**: La persona MUST poder salir, y salir MUST invalidar su sesión al momento. MUST poder
  cerrar todas sus sesiones a la vez. Una sesión sin actividad MUST caducar sola.
- **FR-004**: Ni la creación de la cuenta ni el acceso MUST revelar si una dirección de correo ya
  tiene cuenta.
- **FR-005**: Los pasos de verificación por correo MUST caducar en un plazo corto y servir una sola
  vez.
- **FR-006**: Crear cuentas y pedir accesos MUST tener límites de uso, separados de los de las
  herramientas.
- **FR-007**: La persona MUST poder cambiar la dirección de correo de su cuenta desde la propia
  cuenta. La dirección nueva MUST verificarse como en FR-002 antes de sustituir a la antigua; la
  antigua MUST recibir un aviso del cambio, y todas las sesiones de la cuenta MUST cerrarse. Una
  dirección que ya tiene cuenta MUST NOT poder usarse, sin revelar que la tiene (FR-004).

**Organización y plan**

- **FR-010**: Cada cuenta nueva MUST tener una organización, creada con ella, de la que es la única
  dueña. Una organización MUST tener como mucho una cuenta en esta parte; las organizaciones con
  varias cuentas quedan para más adelante.
- **FR-011**: Las organizaciones creadas con una cuenta MUST recibir un plan de prueba nuevo, con
  límites mayores que los anónimos y menores que los de `organization` en cada herramienta, definido
  como el resto de planes en datos versionados. El plan de prueba MUST admitir lotes con límites
  pequeños: como mucho 50 entradas por lote, 200 entradas al día y un lote a la vez (005, FR-031). El
  operador MUST poder cambiarles el plan como a cualquier organización (003, FR-022). El cliente MUST
  NOT poder cambiar de plan en esta parte. Hasta la 009, que añade el cambio al plan de pago por
  autoservicio.
- **FR-012**: El operador MUST poder vincular una organización existente (creada con la herramienta
  de administración) a una cuenta, y desactivar o reactivar las organizaciones con cuenta como
  cualquier otra (003, FR-001).

**Claves de autoservicio**

- **FR-020**: La persona MUST poder crear, listar y revocar las claves de su organización desde su
  cuenta, con las mismas reglas que las de la 003: la clave completa se muestra una sola vez, solo se
  guarda en una forma que no permite reconstruirla, y revocar es definitivo (003, FR-003–FR-006).
- **FR-021**: Una clave creada desde la cuenta MUST comportarse en la API exactamente igual que una
  creada por el operador.
- **FR-022**: Una organización MUST tener un máximo de claves activas a la vez, fijado en los datos
  versionados del plan.
- **FR-023**: La revocación desde la cuenta MUST surtir efecto en todas las instancias de la API en
  menos de un minuto (003, FR-013).

**Consumo**

- **FR-030**: La persona MUST poder ver el consumo de su organización por día, herramienta y clave,
  de los últimos 13 meses: los mismos recuentos que ve el operador (003, FR-030), sin URLs, consultas
  ni direcciones IP.
- **FR-031**: La persona MUST poder ver los límites de su plan y lo que le queda en la ventana en
  curso de cada herramienta.

**Borrado**

- **FR-040**: La persona MUST poder borrar su cuenta desde la propia cuenta, con una confirmación
  explícita. Al borrarla, su dirección de correo y sus sesiones MUST desaparecer, su organización
  MUST quedar desactivada y sus claves MUST dejar de funcionar en menos de un minuto. Si la
  organización tiene una suscripción de pago activa, se cancela antes al momento (009, FR-024).
- **FR-041**: Los recuentos de consumo de una organización con la cuenta borrada MUST conservarse solo
  como números sin vínculo con ninguna persona, y borrarse a los 13 meses como el resto (003,
  FR-033).
- **FR-042**: Una cuenta que pase 24 meses sin que nadie entre en ella ni use ninguna de sus claves
  MUST borrarse sola, igual que en FR-040. Treinta días antes, la plataforma MUST avisar por correo
  a su dirección; entrar en la cuenta o usar una de sus claves antes de esa fecha cancela el borrado.
  Si la organización tiene una suscripción de pago activa, se cancela antes al momento (009, FR-024).

**Privacidad y separación**

- **FR-050**: Lo único que la plataforma MUST guardar de una persona es su dirección de correo, la
  fecha de alta, la de su última actividad, sus sesiones activas y lo necesario para los pasos de
  verificación. La dirección anterior a un cambio MUST NOT conservarse. Ningún dato de
  perfil más es obligatorio.
- **FR-051**: Tener cuenta MUST NOT cambiar lo que se guarda al usar las herramientas: las
  herramientas MUST NOT asociar ningún uso a una cuenta salvo a través de las claves de API, como hoy.
- **FR-052**: Las páginas de las herramientas MUST NOT enviar ni recibir cookies ni identificadores,
  con sesión o sin ella, salvo la petición de guardar en el historial que la persona acaba de
  confirmar (007, FR-002), que lleva la sesión solo a la cuenta. Solo las páginas de la cuenta MAY usar el mínimo necesario para mantener la
  sesión, sin seguimiento ni terceros.
- **FR-053**: Las direcciones de correo, los códigos o enlaces de verificación y los datos de sesión
  MUST NOT aparecer en logs, trazas, métricas ni informes de error.
- **FR-054**: `docs/privacidad.md` MUST describir qué se guarda de una cuenta, durante cuánto tiempo,
  quién lo ve, qué proveedor envía los correos y qué recibe, y cómo borrar la cuenta, antes de abrir
  las cuentas al público. Su apartado «Cookies e identificadores» MUST reflejar lo que usen las
  páginas de la cuenta.
- **FR-055**: Los correos MUST limitarse a lo imprescindible para el acceso y la seguridad de la
  cuenta (incluido el aviso de borrado por inactividad, FR-042): sin boletines ni mensajes
  comerciales en esta parte.
- **FR-056**: El núcleo de herramientas MUST NOT conocer cuentas, sesiones ni organizaciones
  (Principios IV y VIII).

**Interfaz**

- **FR-060**: Las páginas de la cuenta MUST seguir el sistema de diseño, estar en español e inglés y
  cumplir WCAG 2.2 AA, funcionar con teclado y desde 320 px, como el resto de la web (Principio III).
- **FR-061**: Las páginas de las herramientas MAY mostrar un enlace a la cuenta, pero MUST NOT pedir
  crear una ni interrumpir la tarea para sugerirlo.

### Key Entities

- **Cuenta**: una persona que entra en la web. Tiene una dirección de correo verificada (que puede
  cambiar, FR-007), la fecha de alta, la de su última actividad (para FR-042) y su organización. No
  tiene más datos de perfil.
- **Sesión**: una entrada activa de una cuenta en un navegador. Caduca sola sin actividad y se puede
  cerrar.
- **Verificación**: un correo con un código y un enlace de un solo uso, que se anulan entre sí, con
  caducidad corta. Es la única forma de entrar: no hay contraseñas.
- **Organización** (de la 003): gana el vínculo con la cuenta que la gestiona. Las creadas por el
  operador pueden no tenerlo.
- **Clave de API** (de la 003): sin cambios; puede crearla la cuenta o el operador.
- **Plan** (de la 003): gana el máximo de claves activas. Hay un plan nuevo, el de prueba, para las
  organizaciones creadas con una cuenta (FR-011).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Una persona sin cuenta pasa de abrir la web a hacer su primera petición correcta a la
  API con una clave propia en menos de 5 minutos, sin ayuda.
- **SC-002**: El 100 % de las pruebas de contrato, de extremo a extremo y de privacidad existentes de
  las herramientas pasan sin cambios después de activar las cuentas.
- **SC-003**: Cero cookies e identificadores en las páginas de las herramientas, con sesión o sin
  ella, salvo la petición de guardar en el historial confirmada (FR-052), verificado por pruebas automáticas.
- **SC-004**: Una clave revocada desde la cuenta, o de una cuenta borrada, se rechaza en el 100 % de
  las peticiones hechas un minuto después.
- **SC-005**: El consumo que ve la persona coincide con el que ve el operador en el 100 % de los casos
  de una prueba con recuentos conocidos.
- **SC-006**: Cero direcciones de correo, códigos de verificación o datos de sesión en logs, trazas e
  informes de error, verificado por pruebas automáticas.
- **SC-007**: Tras borrar una cuenta, a petición de la persona o por inactividad, su dirección de
  correo no aparece en ningún almacenamiento de la plataforma, verificado por una prueba automática.
- **SC-008**: Las páginas de la cuenta cumplen el presupuesto de rendimiento y las auditorías de
  accesibilidad automáticas del resto de la web.

## Assumptions

- **Depende de la 003 y la 005**: las cuentas usan sus organizaciones, claves, planes, recuentos y
  la parada de lotes de organizaciones desactivadas, sin cambiar su comportamiento.
- **Un servicio de envío de correo**: hace falta para verificar direcciones y para cada acceso
  (FR-002). El proveedor se elige en el plan y entra en la tabla de proveedores de
  `docs/privacidad.md` (FR-054); es la primera vez que la plataforma envía correos.
- **Sin pagos**: más allá del plan de prueba inicial, el plan de cada organización lo sigue decidiendo
  el operador (FR-011); la especificación de pagos lo cambiará después.
- **Límites del plan de prueba**: los de lotes los fija FR-011; los de cada herramienta se fijan en el
  plan de implementación, entre los anónimos y los de `organization`. Todos pueden ajustarse
  después, porque los planes son datos versionados.
- **Equipos más adelante**: una organización con varias cuentas (invitaciones, papeles) se
  especificará aparte, sin cambiar las claves ni la cuota, que ya son de la organización.
- **Sin datos de facturación ni de perfil**: nombre, empresa o dirección postal llegarán, si hacen
  falta, con los pagos.
- **Plazos por defecto**: la verificación por correo caduca en 15 minutos; una sesión sin actividad
  caduca a los 30 días; el máximo inicial de claves activas por organización es 5. Se ajustan en el
  plan, porque los dos últimos son datos versionados.
- **La web sigue siendo estática** para las herramientas; cómo se sirven las páginas de la cuenta y
  dónde vive la sesión se decide en el plan, de acuerdo con FR-052 y el Principio VII.
- **Despliegue**: esta parte se valida primero en local; su despliegue va con el resto de la
  plataforma (001/T111–T114).
