# Vender como persona física en México (009/T047j)

**Estado**: preparado por Claude el 2026-12-19. **No es asesoramiento jurídico ni fiscal**: son las
preguntas para el contador y el abogado, con lo que dice la norma leída ese día. Nada de esto exige
constituir una empresa.

## Decidido (2026-12-19)

- Vende la persona responsable, **persona física** residente en México, con RFC activo.
- El plan cuesta **29 USD al mes, impuestos incluidos**. Con un IVA del 16 % quedan 25 USD netos; con un
  impuesto mayor, menos (23,97 USD con un 21 %). De ahí salen también la comisión de Stripe y el ISR.

## Decidido (2026-12-20)

Para abrir los pagos sin esperar al abogado ni al contador, la persona decidió:

- **Publicar las condiciones sin revisión jurídica previa.** Aprueba ella el texto; los puntos que el
  borrador marcaba [REVISIÓN JURÍDICA] quedan con una redacción prudente (ver `terms-draft.md`,
  «Aprobado») y se revisan cuando haya abogado.
- **Vender a cualquier país**, sin limitar la página de pago. Las preguntas 2 y 3 de abajo siguen
  abiertas: vender a particulares de la Unión Europea puede deber IVA de su país desde la primera venta,
  y ese registro no lo hace Stripe.
- **Identificar a quien vende con su nombre, como en el RFC, y un correo de contacto.** El domicilio y
  el teléfono no se escriben en el repositorio, que es público: están en los datos públicos de Stripe y
  en sus recibos, y se dan a quien los pida. Si eso basta para la fila 2 queda para la revisión.
- **Aceptar las propuestas** de reembolsos (30 días), aviso de cambios (30 días) y borrado de la cuenta
  sin reembolso.
- **CFDI**: se pide por correo, con los datos fiscales, dentro del mes del cobro (propuesta de Claude,
  pendiente de que la confirme la persona y de que el contador diga cómo se emite).

## ¿Se puede sin empresa?

Sí. La Ley Federal de Protección al Consumidor (LFPC, art. 2) considera proveedor también a la persona
física, y Stripe México admite el tipo de cuenta «persona física con actividad empresarial», con el
nombre legal igual que en el RFC. A cambio, quien vende responde en su propio nombre: no hay una
sociedad que separe su patrimonio. Es una pregunta para el abogado (sección 10 del borrador).

## Qué exige y cómo está el producto

| # | Qué dice la norma | Cómo está hoy | Qué falta |
|---|---|---|---|
| 1 | Mostrar el **monto total**, con impuestos (LFPC, art. 7 Bis) | ✅ La cuenta y la página de la API dicen «impuestos incluidos», y la API mantiene los pagos apagados si el precio de Stripe no los incluye (T047k) | Creado en el entorno de prueba (2026-12-19) y en la cuenta real (2026-12-20) |
| 2 | Dar **domicilio físico y teléfono** antes de la compra (LFPC, art. 76 Bis, III) | Están en los datos públicos de la cuenta real de Stripe desde el 2026-12-20, y el teléfono solo sale en el extracto bancario; la web no los muestra | Que la revisión diga si basta con Stripe o deben estar en la web antes de pagar |
| 3 | Informar del **cobro recurrente**, su periodicidad, monto y fecha, con consentimiento expreso (art. 76 Bis, VIII, desde el 2025-12-13) | Stripe muestra el cobro mensual y exige aceptar las condiciones; la oferta de la cuenta dice «al mes», no que se renueva sola | Que la revisión diga si basta o la oferta debe decir «se renueva automáticamente» |
| 4 | Avisar **al menos 5 días naturales** antes de cada renovación automática (misma fracción) | Lo envía Stripe: el aviso de próximas renovaciones, a 7 días, está activado en el entorno de prueba y en la cuenta real (2026-12-20), y la antelación se midió con relojes de prueba (`validation/quickstart.md`) | Hecho: está en `docs/privacidad.md` (2026-12-20) |
| 5 | Permitir **cancelar de manera inmediata** (art. 76 Bis, IX) | Se cancela en cualquier momento; el plan dura hasta el final del mes pagado | Confirmar que cumple |
| 6 | Revocar en 5 días hábiles, salvo servicios que se prestan en los 10 días hábiles siguientes (art. 56) | El plan se activa al pagar | Confirmar que aplica la excepción, y fijar la política de reembolsos |
| 7 | El precio de productos y su publicidad, en moneda nacional, además de en otra (art. 34) | Solo en USD | Confirmar si alcanza a este servicio y si hay que mostrar también pesos |
| 8 | Emitir comprobantes fiscales digitales (**CFDI**) por los ingresos, por medio del SAT (Código Fiscal de la Federación, art. 29) | Solo está la factura de Stripe, que no se ha comprobado que sirva como CFDI; hay que suponer que no | Decidir con el contador cómo se emiten: uno por cliente que lo pida y el resto en una factura global; RFC genérico para extranjeros |

## Impuestos: preguntas para el contador

1. **Régimen.** ¿RESICO o actividad empresarial? El art. 113-E de la Ley del ISR admite en RESICO a
   personas físicas con hasta 5 millones de pesos al año (texto reformado el 2026-11-13; muchas guías
   aún dicen 3,5). Cada régimen tiene exclusiones: confirmar que este ingreso cabe.
2. **IVA a clientes en el extranjero.** La tasa 0 % para servicios de tecnologías de la información
   (Ley del IVA, art. 29, IV, inciso i) exige usar **en su totalidad infraestructura en territorio
   nacional**, y además el pago desde una cuenta extranjera y el número fiscal del cliente. **Nuestra API
   está en Helsinki** y la web en Cloudflare, así que no parece cumplirse. ¿Se cobra el 16 % también a
   ellos?
3. **Clientes particulares en la Unión Europea.** Las guías consultadas coinciden en que un vendedor
   de fuera debe el IVA del país del cliente **desde la primera venta**, sin mínimo, con registro en la
   ventanilla única (régimen exterior). Stripe Tax calcula el impuesto, pero registrarse y declararlo
   queda a cargo de quien vende. Otros países tienen reglas parecidas.
4. **Datos del CFDI.** Quien pida uno dará su RFC, nombre, régimen y código postal. `docs/privacidad.md`
   dice que esos datos solo los tiene Stripe: si los usa quien vende para facturar, hay que corregirlo.

## A qué países vender: decidido el 2026-12-20, a cualquiera

- **Solo México** al principio deja un impuesto y una ley de consumo. Hace falta una enmienda: hoy la
  página de pago admite cualquier país.
- **Todo el mundo** exige resolver antes las preguntas 2 y 3.
- **Que venda otro por ti** (comerciante de registro, que liquida los impuestos de cada país): el de
  Stripe, Managed Payments, **no admite vendedores en México** según su lista del 2026-12-19. Paddle
  habla de vendedores sin sociedad, pero no se ha confirmado que acepte a una persona física de México;
  además, cambiar de proveedor obliga a rehacer la integración (research R1).

## Orden para abrir

1. Contador: preguntas 1 a 4. Abogado: las filas 3, 5, 6 y 7 y el borrador de las condiciones.
2. La persona: países, domicilio y teléfono, reembolsos y plazo de aviso.
3. Enmienda de la spec con lo que cambie el producto, y su implementación.
4. Condiciones aprobadas y publicadas (T047g, T047h).
5. Stripe real: datos como persona física, precio en USD con impuestos incluidos, Stripe Tax, Customer Portal, aviso de
   renovación, endpoint de avisos y las tres variables en el `.env` del VPS (`infrastructure/README.md`,
   «Pagos (Stripe)»). **Es el último paso: con las tres variables, los pagos quedan abiertos.**

**Abiertos el 2026-12-21**, con los pasos 1 y 2 sin terminar por decisión de la persona («Decidido
(2026-12-20)»): las condiciones están publicadas, su URL está en Stripe y el botón de la cuenta abrió el
Checkout real con la casilla de las condiciones. Siguen pendientes el contador (preguntas 1 a 4) y el
abogado.

## Fuentes (consultadas el 2026-12-19)

- [LFPC](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPC.pdf), texto con la última reforma del
  2025-12-12, y el [decreto](https://sidof.segob.gob.mx/notas/5775999) que añadió las fracciones VIII y IX.
- [Ley del IVA](https://www.diputados.gob.mx/LeyesBiblio/pdf/LIVA.pdf),
  [Ley del ISR](https://www.diputados.gob.mx/LeyesBiblio/pdf/LISR.pdf) y
  [Código Fiscal de la Federación](https://www.diputados.gob.mx/LeyesBiblio/pdf/CFF.pdf).
- Stripe: [requisitos en México](https://support.stripe.com/questions/required-information-to-open-your-stripe-account-in-mexico)
  (por el resumen de un buscador; la página no se pudo leer) y
  [países de Managed Payments](https://docs.stripe.com/payments/managed-payments/eligibility).
- IVA europeo: [régimen exterior de la ventanilla única](https://www.revenue.ie/en/vat/vat-ecommerce/non-union-scheme/index.aspx),
  de la agencia tributaria irlandesa, por el resumen de un buscador.
- Paddle: [guía del vendedor](https://www.paddle.com/seller-guides/seller-handbook), por el resumen de un buscador.
