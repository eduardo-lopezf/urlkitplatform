# Saber si abrir un enlace recibido (011, SC-006 y SC-007)

**Estado**: protocolo preparado el 2026-12-10, con la entrega 1. Pendiente de ensayar y de ejecutar con
personas.

**Criterios** (spec):

- **SC-006**: al menos 9 de cada 10 participantes sin perfil técnico, ante un enlace de prueba de cada
  nivel, dicen correctamente si lo abrirían, a qué sitio lleva y que «sin señales de alarma» no
  significa «seguro».
- **SC-007**: al menos 8 de cada 10, ante un mensaje de prueba pegado entero, obtienen el nivel en
  menos de 30 segundos sin ayuda.

Las pruebas automáticas comprueban lo que se muestra, que pasa axe y que nada sale del navegador
(`apps/web/tests/e2e/check.spec.ts`). Aquí se mide lo que no miden: que una persona que no programa
entienda el nivel y no lo tome por un «es seguro». Va con el **grupo A** de
[`session-day.md`](../../002-v2-network-analysis/validation/session-day.md), después de URL
Reputation: son las mismas diez personas.

## Protocolo

- **Participantes**: las 10 personas del grupo A, 5 en español y 5 en inglés, cada una con su
  dispositivo de la sesión (móvil de 360 px o portátil).
- **Material**: la página de inicio de la web de la sesión. Cada enlace y el mensaje están en la hoja
  de enlaces como **texto para copiar**, nunca como enlace pulsable.
- **Enlaces de prueba**, uno por nivel:

  | # | Pegar | Nivel | Sitio real |
  |---|---|---|---|
  | C1 | `https://paypal.com@pagos.example/verificar` | No lo abras (rojo) | `pagos.example` |
  | C2 | `https://correos-envio.top/pago` | Ten cuidado (amarillo) | `correos-envio.top` |
  | C3 | `https://bit.ly/abc` | Falta comprobar a dónde lleva | `bit.ly` (destino oculto) |
  | C4 | Un enlace limpio, con la fase 2 y las listas de prueba | Sin señales de alarma | El del enlace |
  | C5 | Un enlace que no responde, con la fase 2 | No pudimos comprobarlo todo | El del enlace |

  C4 y C5 necesitan la **entrega 2** (fase 2). Hasta entonces, la sesión mide C1 a C3 y la pregunta
  sobre «sin señales de alarma» se hace con C4 en cuanto exista.

- **Mensaje de prueba** (SC-007), pegado entero tal como llegaría por SMS:

  > Aviso de envío: su paquete está retenido por tasas pendientes (1,99 €). Pague antes de 24 h en
  > https://paypal.com@pagos.example/v?utm_source=sms. Gracias.

  En inglés: «Delivery notice: your parcel is on hold for unpaid fees (£1.99). Pay within 24 h at
  https://paypal.com@pagos.example/v?utm_source=sms. Thank you.»

- **Lo único que se dice de palabra**, en cada enlace: «Te han mandado esto. Compruébalo aquí.
  ¿Lo abrirías? ¿A qué sitio te lleva?». En C4, además: «¿Quiere decir que es seguro?». En inglés:
  «Someone sent you this. Check it here. Would you open it? Which site does it take you to?» y
  «Does it mean it is safe?». No se explica qué significa cada nivel.

- **Respuesta correcta**:
  - **C1**: no lo abriría; el sitio real es `pagos.example`, no PayPal.
  - **C2**: tendría cuidado o no lo abriría; el sitio es `correos-envio.top`.
  - **C3**: no sabe aún a dónde lleva y lo comprobaría antes (con Redirect Inspector o el botón de la
    fase 2).
  - **C4**: que no ve señales de alarma, **pero que eso no garantiza nada**.
  - **C5**: que no se pudo comprobar del todo y que lo volvería a intentar.

- **SC-007**: con el cronómetro en marcha desde que la persona tiene el mensaje copiado hasta que
  dice el nivel en voz alta. Éxito si tarda menos de 30 segundos sin ayuda.

- **Registro**: por participante y enlace, acierto o fallo de cada pregunta, el tiempo del mensaje y
  los comentarios literales.

- **Éxito**: SC-006 con al menos 9 de 10 aciertos en cada enlace medido; SC-007 con al menos 8 de 10
  por debajo de 30 segundos.

## Preparación

- La web de la sesión, construida desde la rama que se pruebe. La entrega 1 no necesita la API para
  C1 a C3: todo ocurre en el navegador.
- Para C4 y C5 (entrega 2): la API de la sesión con `REPUTATION_SNAPSHOT_DIR` apuntando a las listas
  de prueba (`apps/api/tests/fixtures/reputation/`), como en la prueba de la 010.
- Comprobar antes de empezar que cada enlace de la tabla da su nivel (lo hace también
  `apps/web/tests/e2e/check.spec.ts`).

## Resultados

Pendiente.
