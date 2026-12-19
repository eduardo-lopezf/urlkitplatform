# Pregunta a Hetzner sobre el registro del tráfico de red (T114)

Para cerrar la fila de Hetzner en `docs/privacidad.md`. **La envía la persona responsable**, desde
su cuenta: un ticket en la consola de Hetzner o un correo a `data-protection@hetzner.com`. No la
manda Claude.

Antes de enviarla se revisó lo publicado (2026-12-08) y ya está recogido en la tabla: con una
ubicación de producto en la UE el tratamiento es exclusivamente en la UE, las copias y las
instantáneas se quedan en la UE, y Hetzner dice no tener acceso a los datos del servidor. Lo que no
está publicado es el registro del tráfico de red, que es lo único que se pregunta.

## Texto propuesto (inglés)

> Subject: What is logged about the network traffic of a Cloud Server, and for how long?
>
> Hello,
>
> I run a Cloud Server (CPX22, location Helsinki) and I am writing a public privacy page that
> describes every provider involved and what each one records. Your documentation covers where the
> data is stored and says you have no access to the data on the server, but I could not find what
> Hetzner itself records about the **network traffic** of a Cloud Server.
>
> Could you tell me:
>
> 1. What does Hetzner log about the inbound and outbound network traffic of a Cloud Server?
>    Specifically, are source IP addresses of connections to the server recorded, and are
>    connection metadata (timestamps, ports, byte counts) kept in any form beyond the traffic
>    counters shown in the Cloud Console?
> 2. For how long is each of those kept?
> 3. Under which legal basis and for which purpose are they kept, and are they disclosed to third
>    parties other than on a legal request?
> 4. Does any of the above change if the server is in Helsinki rather than in Germany?
>
> I only need what I can quote publicly; a link to a document that states it would be ideal.
>
> Thank you.

## Respuesta

Recibida el 2026-12-18 por correo, firmada por su departamento de Data Protection and Information
Security Management. No enlaza ningún documento publicado: la fuente es la respuesta misma. Resumen,
pregunta por pregunta:

1. **Qué registra**: analiza los datos generales de los flujos de red del servidor y los evalúa de
   forma automática para detectar patrones de ataque, abuso o interrupción de su infraestructura,
   comparándolos con su experiencia y con patrones de referencia de bases de datos externas. No
   publica sus métodos de análisis, para evitar que se eludan. Si detecta algo, limita o bloquea
   conexiones, hace más comprobaciones y envía un aviso de abuso, al que se puede responder antes de
   que decida si mantiene las medidas.
2. **Cuánto tiempo**: los datos de flujo, 7 días como máximo. Si hubo aviso de abuso, la
   comunicación y los datos de flujo relacionados, 3 años (§§ 195 y 199 del BGB, el plazo de
   prescripción).
3. **Base jurídica y acceso**: art. 6.1.b del RGPD (prestar el servicio contratado de forma fiable
   y segura) y 6.1.f (interés legítimo en la seguridad de sus sistemas). Solo accede el personal
   responsable del análisis de seguridad y de los casos de abuso. **No contestó** si los cede a
   terceros fuera de un requerimiento legal; la fila de `docs/privacidad.md` lo dice así.
4. **Helsinki frente a Alemania**: lo mismo, esté donde esté el servidor.

Llevado a la fila de Hetzner de `docs/privacidad.md` el 2026-12-18, con lo que se cierra T114.
