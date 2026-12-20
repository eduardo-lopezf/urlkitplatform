# Borrador de las condiciones del servicio (009/T047f)

**Estado**: borrador de Claude, del 2026-12-17. **No es un texto aprobado ni asesoramiento
jurídico.** Sale de lo que la spec de la 009 y `docs/privacidad.md` dicen que hace el producto, y de
nada más. Antes de publicarlo (T047g) hacen falta:

- los datos marcados **[PENDIENTE]**, que da la persona responsable;
- una revisión jurídica de todo el texto, y en especial de lo marcado **[REVISIÓN JURÍDICA]**:
  consumo, impuestos, limitación de responsabilidad y ley aplicable dependen de quién vende, desde
  dónde y a quién;
- que el precio de la sección 3 sea el mismo en Stripe que en `plans.json` (29 USD, decidido el
  2026-12-19).

Actualizado el 2026-12-19: vende una **persona física** residente en México, no una empresa. Lo que la
ley mexicana exige por eso, con sus fuentes, está en [seller.md](./seller.md).

Cuando esté aprobado, se traduce al inglés y al alemán estándar suizo, se escribe en
`apps/web/src/pages/[lang]/terms.astro` y se pone `TERMS_EFFECTIVE` (FR-072, FR-073). Las notas para
quien revise van en cursiva y no forman parte del texto.

---

## Condiciones del servicio de URL Pocket Knife

En vigor desde el [PENDIENTE: fecha].

### 1. Quién presta el servicio

URL Pocket Knife lo presta [PENDIENTE: nombre completo, como figura en el RFC], persona física con
actividad empresarial, con domicilio en [PENDIENTE: domicilio físico], México, y teléfono [PENDIENTE:
teléfono]. «URL Pocket Knife» es el nombre del servicio, no el de una sociedad. Para cualquier
cuestión, aclaración o reclamación sobre estas condiciones o sobre tu suscripción puedes llamar a ese
teléfono o escribir a [PENDIENTE: correo de contacto].

_Nota: el domicilio físico y el teléfono son obligatorios antes de la compra (LFPC, art. 76 Bis,
fracción III). El RFC no hace falta aquí por esa norma; va en las facturas. Este repositorio es
público: no escribas los datos en este borrador hasta haber decidido cuáles se publican._

### 2. A qué se aplican

Estas condiciones se aplican al **plan de pago** de URL Pocket Knife, que contrata una persona con
cuenta para su organización.

Las herramientas de la web y la API sin clave siguen siendo **gratuitas y sin cuenta**, con sus
límites de siempre, y no necesitan aceptar estas condiciones. Tener una cuenta tampoco obliga a pagar:
toda cuenta nueva tiene el plan de prueba, sin coste.

_Nota: las herramientas gratuitas y la cuenta sin pago no tienen hoy condiciones propias; la 009 solo
cubre el plan de pago. Si la revisión jurídica pide condiciones generales para todo el servicio, eso
es una enmienda aparte._

### 3. Qué incluye el plan y cuánto cuesta

El plan de pago cuesta **29 dólares estadounidenses (USD) al mes, impuestos incluidos**. Es el
importe que se te cobra, sea cual sea tu país; la página de pago y la factura dicen qué parte es
impuesto.

A cambio, tu organización tiene los límites ampliados del plan de pago: más análisis por hora y por
día en la API, lotes más grandes, más claves activas, un historial más grande e informes más
grandes. Los límites vigentes de cada plan se muestran en tu cuenta y en la documentación de la API.
Al llegar a un límite, la API responde que se ha alcanzado, como en el plan de prueba: **nunca se
cobra nada extra por uso**.

_Nota: los límites no se copian aquí para que el texto no se quede atrás cuando cambien los datos de
`plans.json`; la sección 8 dice cómo se avisa si se reducen._

### 4. Cómo se paga

El pago se hace en las páginas de **Stripe**, nuestro proveedor de pagos. Tu tarjeta, tus datos de
facturación y tus datos fiscales se introducen allí: URL Pocket Knife no los recibe ni los guarda.
Stripe calcula los impuestos y emite un recibo o factura de cada cobro, que puedes ver y descargar
desde «Gestionar la suscripción» en tu cuenta. Si necesitas un CFDI, [PENDIENTE: cómo pedirlo y en qué
plazo]. Qué compartimos con Stripe y qué guarda se explica en la
página de privacidad.

La suscripción se cobra **por adelantado cada mes**, desde el día en que la contratas, hasta que la
canceles: es un **cobro automático recurrente** de 29 USD, el mismo día de cada mes. Recibirás un aviso
por correo al menos **cinco días naturales** antes de cada renovación, y puedes cancelar sin
penalización. El plan de pago se activa cuando Stripe confirma el pago.

[REVISIÓN JURÍDICA: si el precio debe mostrarse también en pesos a clientes en México, y qué impuestos
aplica quien vende desde México a clientes de otros países, en particular a consumidores de la Unión
Europea.]

### 5. Cancelar

Puedes cancelar en cualquier momento desde «Gestionar la suscripción». Al cancelar **conservas el
plan de pago hasta el final del periodo ya pagado**; después tu organización vuelve al plan de
prueba y no se te vuelve a cobrar. Hasta esa fecha puedes reanudar la suscripción.

[REVISIÓN JURÍDICA: si cancelar en cualquier momento con efecto al final del periodo pagado cumple la
cancelación «de manera inmediata» de la LFPC, art. 76 Bis, fracción IX.]

Volver al plan de prueba **no borra nada**: tus claves, tu historial y tus informes siguen ahí. Lo que
supere los límites del plan de prueba sigue funcionando, pero no puedes crear más hasta volver a
estar dentro de ellos o volver a pagar.

### 6. Cobros que fallan

Si un cobro falla, conservas el plan de pago mientras Stripe lo reintenta durante unos días, y tu
cuenta te avisa de cuándo y de cómo cambiar la tarjeta. Si todos los reintentos fallan, la
suscripción termina y tu organización vuelve al plan de prueba, sin perder nada, como en la sección 5.

_Nota: el número y el plazo de los reintentos los fija la configuración de Stripe («reintentos
inteligentes»), no el código; por eso el texto no da cifras._

### 7. Reembolsos

[PENDIENTE: política de reembolsos.] Los reembolsos no se piden desde la cuenta: se solicitan
escribiendo a [PENDIENTE: correo de contacto] y los hace quien presta el servicio desde Stripe.

_Nota: la 009 deja los reembolsos al operador, sin autoservicio. Falta decidir cuándo proceden (por
ejemplo, ninguno por periodos ya empezados, salvo error de cobro o lo que exija la ley del
consumidor) y revisar si la ley aplicable impone un derecho de desistimiento. En México, el art. 56 de la LFPC da cinco días hábiles para
revocar, pero lo excluye en servicios que se prestan dentro de los diez días hábiles siguientes a la
compra, que parece ser el caso. [REVISIÓN JURÍDICA]_

### 8. Cambios de precio, de límites y de estas condiciones

Si cambiamos el precio del plan, las suscripciones existentes conservan el precio anterior hasta que
te avisemos por correo con al menos **[PENDIENTE: plazo, por ejemplo 30 días]** de antelación; si no
estás de acuerdo, puedes cancelar antes de que se aplique. Las suscripciones nuevas pagan el precio
nuevo desde que se publica.

Igual con los límites: si se reducen, te avisamos con el mismo plazo. Si se amplían, se aplican sin
más.

Si cambiamos estas condiciones, publicamos la versión nueva en esta página con su fecha de entrada en
vigor y, si afecta a quien ya paga, te avisamos por correo con el mismo plazo.

_Nota: hoy el producto no envía estos avisos (009, «Condiciones cambiadas»): los manda quien presta
el servicio. Escribir a quien paga es un correo nuevo frente a los que enumera `docs/privacidad.md`
(«Los correos son solo los imprescindibles»), y habría que añadirlo allí._

### 9. Uso aceptable

Usa el servicio para analizar enlaces y direcciones, que es para lo que existe. No lo uses para:

- atacar, saturar o sondear sistemas de terceros sin permiso, ni intentar que nuestro servidor
  alcance redes privadas;
- saltarte los límites de tu plan, por ejemplo repartiendo el uso entre varias cuentas u
  organizaciones;
- compartir tus claves fuera de tu organización o revenderlas;
- cualquier actividad ilegal.

Si lo haces, podemos desactivar tu organización. Una organización desactivada no puede usar sus
claves; si tenía una suscripción, se cancela al final del periodo pagado y no se renueva.
[REVISIÓN JURÍDICA: si procede reembolso en ese caso, y si hace falta aviso previo.]

### 10. Disponibilidad y resultados

Hacemos lo razonable para que el servicio funcione, pero **no garantizamos que esté siempre
disponible** ni que responda en un tiempo concreto: puede haber cortes, mantenimiento o fallos.

Los análisis describen lo que un enlace muestra en el momento de consultarlo y lo que dicen las listas
públicas que usamos. **Ninguno dice que un enlace sea seguro**, y un enlace sin señales puede ser
dañino. Úsalos como ayuda, no como garantía.

[REVISIÓN JURÍDICA: limitación de responsabilidad: hasta qué importe (por ejemplo, lo pagado en los
últimos 12 meses) y qué no se puede limitar según la ley aplicable y si el cliente es consumidor.]

### 11. Privacidad

Qué guardamos, durante cuánto tiempo y con qué proveedores se explica en la página de privacidad,
que forma parte de estas condiciones. Del pago solo guardamos el estado de tu suscripción, nunca tus
datos de pago.

### 12. Borrar la cuenta

Puedes borrar tu cuenta cuando quieras desde la propia cuenta. Si tienes una suscripción activa, **se
cancela al momento, sin más cobros**, y te lo decimos antes de confirmar. Una cuenta que pasa 24 meses
sin que nadie entre en ella ni use una de sus claves se borra sola, con un aviso por correo 30 días
antes, y su suscripción se cancela igual.

[PENDIENTE: si al borrar la cuenta con el periodo empezado se reembolsa la parte no usada; la 009
solo dice que se cancela «sin más cobros».]

### 13. Ley aplicable

Estas condiciones se rigen por la ley de México. Nada en ellas limita los derechos que la Ley Federal
de Protección al Consumidor da a quien contrata como consumidor, que son irrenunciables, ni su derecho
a acudir a la Procuraduría Federal del Consumidor (Profeco).

[REVISIÓN JURÍDICA: confirmar el párrafo, los tribunales competentes y cómo se respetan los
derechos de un consumidor de otro país.]

---

## Lo que falta, en resumen

| Qué | Quién |
|---|---|
| Nombre como en el RFC, domicilio físico, teléfono y correo de contacto | La persona responsable |
| Cómo se pide un CFDI (sección 4) | La persona responsable |
| Política de reembolsos (secciones 7 y 12) | La persona responsable, con revisión jurídica |
| Plazo de aviso de cambios (sección 8) | La persona responsable |
| Impuestos y moneda (sección 4), cancelación (sección 5), limitación de responsabilidad (sección 10), ley aplicable (sección 13), desistimiento (sección 7) | Revisión jurídica |
| Si los avisos de la sección 8 se añaden a los correos de `docs/privacidad.md` | La persona responsable |
| Fecha de entrada en vigor | Al aprobar el texto (T047g) |
