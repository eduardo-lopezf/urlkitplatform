# Política de seguridad

URL Pocket Knife maneja URLs que pueden contener tokens, identificadores de sesión y datos personales. La
seguridad y la privacidad no son una característica del producto: son su premisa.

## Reportar una vulnerabilidad

Si encuentras una vulnerabilidad, **no la publiques en una issue**. Envíala con el
[aviso privado de vulnerabilidades de GitHub](https://github.com/eduardo-lopezf/urlkitplatform/security/advisories/new),
que solo ven quienes mantienen el proyecto (necesitas una cuenta de GitHub), con:

- Qué permite hacer el fallo y qué impacto tiene.
- Los pasos o la petición mínima para reproducirlo.
- La versión o el commit en el que lo observaste.

Compromiso de respuesta: acuse de recibo en 72 horas y una primera valoración en 7 días. Se
acordará contigo el momento de la divulgación; se dará crédito a quien lo reporte salvo que
prefiera lo contrario.

## En alcance

Lo que nos interesa especialmente, por orden:

1. **SSRF en cualquier petición saliente** (las siete herramientas de servidor, los lotes y la
   descarga de listas de reputación): cualquier forma de alcanzar una dirección interna, privada, de
   loopback o de metadatos, incluido DNS rebinding, respuestas de resolución mixtas, direcciones
   IPv4 mapeadas en IPv6, redirecciones que cambian de destino entre la validación y la conexión,
   o puertos y esquemas que no deberían pasar.
2. **Fuga de datos**: cualquier camino por el que una URL enviada aparezca en registros, trazas,
   métricas, el servicio de errores, un tercero o una respuesta a otra persona; o por el que una
   cuenta u organización vea el historial, los lotes, los informes, el consumo o las claves de otra.
3. **Elusión de la autenticación**: entrar en una cuenta ajena, adivinar o reutilizar un código o
   enlace de acceso, usar una sesión o una clave de API revocada, o usar una sesión donde solo vale
   una clave y al revés.
4. **XSS o inyección** al presentar una URL analizada, en la web o en un informe (HTML o CSV, con
   fórmulas de hoja de cálculo), y esquemas peligrosos (`javascript:`, `data:`) que se rendericen
   como enlaces activos. La sesión de la cuenta vive en `localStorage`: un XSS en cualquier página la
   alcanza.
5. **Pagos**: avisos falsos del proveedor que se acepten, o un plan de pago sin suscripción vigente.
6. **Elusión de los límites de uso** o de la seudonimización del visitante.
7. **Resultados de limpieza incorrectos con consecuencias de seguridad**, por ejemplo una URL que
   tras limpiarse apunta a un destino distinto del original.

## Fuera de alcance

- Resultados de limpieza discutibles sin impacto de seguridad: son un reporte de reglas, no una
  vulnerabilidad. Ábrelos como issue normal.
- Ausencia de cabeceras que no apliquen a un sitio estático sin cookies.
- Que un enlace malicioso salga como «no listado» en URL Reputation, o sin problemas en Security
  Analysis: ninguna de las dos da un veredicto de «seguro».
- Fallos en las páginas de Stripe: repórtalos a Stripe.
- Ataques que requieran acceso físico al dispositivo del usuario o un navegador ya comprometido.
- Denegación de servicio por volumen bruto contra la API pública.

## Lo que el producto garantiza

Son garantías verificables y, si alguna no se cumple, eso **es** la vulnerabilidad:

- Las URLs enviadas a las herramientas no se almacenan, con dos excepciones que pide la persona: lo
  que guarda en su historial, hasta que lo borra o se borra su cuenta, y las de un lote, que se borran
  24 horas después de que termine, y 48 después de crearlo como mucho.
- Ninguna URL aparece en los registros, y las trazas llevan como máximo el dominio registrable.
- Usar Smart Cleaner, URL Parser, URL Diff y Explain URL en la web no envía la URL a ningún servidor.
  Solo sale si se confirma «Guardar en el historial».
- El enlace que se comprueba en URL Reputation y Security Analysis no se envía a las listas.
- No se usan cookies ni identificadores de visitante persistentes. Con cuenta, el único dato que queda
  para identificarla es el token de sesión del navegador, que solo se envía a `/v1/account`.
- Las direcciones IP se seudonimizan con una clave que rota a diario y solo viven durante la
  ventana del contador de uso.
- Las claves de API, las sesiones y los códigos de acceso se guardan solo como resúmenes.
- URL Pocket Knife no recibe ni guarda datos de pago.
- Las copias de seguridad van cifradas, sin los datos de los lotes, y se guardan 30 días como mucho.
- Las conexiones a los destinos analizados y a las listas se validan antes de conectar y se hacen a la
  IP ya validada.

El detalle está en [docs/privacidad.md](docs/privacidad.md) y en `docs/arquitectura.md`,
sección 9.
