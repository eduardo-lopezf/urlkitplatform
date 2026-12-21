# Revisión del alemán (014/T040)

La traducción inicial de la web al alemán estándar suizo (de-CH) la hizo Claude el 2026-12-13. **No se
publica hasta que la revise una persona nativa o con dominio de de-CH** (FR-032, SC-007). Claude
prepara esta revisión y aplica las correcciones, pero no revisa su propia traducción: esta tarea la
cierra la persona.

## Qué revisar

Son 776 textos en `packages/i18n/src/de.json`, más la prosa de dos páginas. Como mínimo, lo que una
persona lee cuando decide si abre un enlace o cuando algo falla:

| Parte | Claves | Dónde se ve |
|---|---|---|
| Smart Check | `check.*` (87) y `ui.check.*` (48) | `/de/` y `/de/check` |
| Security Analysis | `security.*` (6) y `ui.security.*` (30) | `/de/security` |
| URL Reputation | `reputation.*` (12) y `ui.reputation.*` (24) | `/de/reputation` |
| Errores | `ui.error.*` y los mensajes de error de cada herramienta | cualquier herramienta, con una URL inválida o sin red |
| Privacidad | `apps/web/src/pages/[lang]/about.astro`, bloque `de` | `/de/about` |
| API | `apps/web/src/pages/[lang]/api.astro`, textos `de` de `pick` | `/de/api` |

Lo que más importa en Smart Check:

- **Ningún nivel puede sonar a «seguro».** «Keine Warnzeichen» (sin señales de alarma) no es una
  garantía, y su aviso lo dice. Una prueba impide *sicher*, *vertrauenswürdig*, *unbedenklich*,
  *harmlos* y *ungefährlich* en los textos `check.*`; si la revisión propone otra palabra de ese
  tipo, se añade también a la prueba.
- Frases cortas y llanas: Smart Check es para personas no técnicas.

El resto (las otras herramientas, la cuenta y el historial) también conviene leerlo, pero no bloquea la
publicación.

**Claves añadidas después de la traducción inicial**, también de Claude, que entran en la misma
revisión:

| Feature | Claves | Dónde se ve |
|---|---|---|
| 012, etapa A (2026-12-13) | `url.invalid-char`, `explain.signal.backslash`, `explain.signal.invisible-char`, `explain.signal.nested-url-fragment`, `check.reason.backslash`, `check.reason.invisible-char`, `check.reason.nested-url-fragment` | `/de/explain`, `/de/parse` y Smart Check en `/de/`, con las URLs de los escenarios A1–A4 de `specs/012-url-signals/quickstart.md` |
| 012, etapa B (2026-12-13) | `explain.signal.unicode-separator-absorbed`, `explain.signal.unicode-separator-mapped`, `explain.signal.app-scheme`, `explain.signal.shared-platform`, y los cuatro `check.reason.*` con el mismo sufijo | `/de/explain` y Smart Check en `/de/`, con las URLs de los escenarios B1–B5 de `specs/012-url-signals/quickstart.md` |
| 012, etapa C (2026-12-14) | `explain.signal.encoded-destination`, `explain.signal.payload-traversal`, `explain.signal.payload-crlf`, `explain.signal.payload-repeated-param`, `explain.signal.payload-internal-target`, `explain.signal.secret-jwt`, `explain.signal.secret-token`, `explain.signal.secret-email` | `/de/explain`, con las URLs de los escenarios C1–C3 de `specs/012-url-signals/quickstart.md` |
| 015 (2026-12-15) | `explain.part.wrapper-encoded`, `explain.signal.wrapper-unreadable`, `check.reason.wrapper-unreadable`, `check.item.real-domain.unreadable` | `/de/explain/` y `/de/check/`, con un enlace de Proofpoint URL Defense: la parte que lleva el destino codificado y, si está cortado, su aviso y el sitio real desconocido |
| 011, 2026-12-16 | `ui.check.title.pending`, `ui.check.follow` («Link prüfen»), `ui.check.followWarning`, `check.item.destination.not-checked`, `check.advice.pending.1`, `check.follow-unavailable` | `/de/check/` con un enlace sin señales, como `https://github.com/Taewan-P/gpt_mobile`: el título, el botón y su aviso |
| 009, enmienda del 2026-12-17 | `ui.nav.terms` («Bedingungen»), `ui.account.billing.terms`, y el título y la fecha de `/de/terms` | El pie de todas las páginas, la oferta del plan de pago en `/de/account/` y `/de/terms`, que solo existen con las condiciones aprobadas (009 FR-073). El texto de las condiciones entra aquí con 009/T047g y necesita además la revisión jurídica |
| 016, etapa A (2026-12-17) | `ui.inspect.domains` («Führt über {count} verschiedene Websites.»), `ui.check.domains` («Der Link führte über {count} verschiedene Websites.») | `/de/inspect/` y la fase 2 de `/de/check/` con un enlace que pase por dos sitios o más, como un acortador: la línea junto al resumen de la cadena y en «Wo er endet» |
| 016, etapa B (2026-12-17) | `inspect.cookie-loop`, `check.reason.chain-cookie-loop`, `ui.inspect.stop.cookie-loop`, `ui.check.title.cookie-loop` («Die Website verlangt Cookies») | `/de/inspect/` y la fase 2 de `/de/check/` con un sitio que redirige a sí mismo tras fijar una cookie: el motivo de fin, el error del salto, el título y su motivo |
| 017 (2026-12-18) | `inspect.form-submit`, `check.reason.chain-form-submit`, `ui.inspect.type.form-submit` («Formularversand (erkannt, nicht abgesendet)»), `ui.inspect.stop.form-submit`, `ui.check.title.form-submit` («Die Seite sendet beim Öffnen ein Formular ab»), `ui.check.formDomain` («Sie würde den Inhalt des Formulars an {domain} senden.») | `/de/inspect/` y la fase 2 de `/de/check/` con una página que envía un formulario al cargar: el tipo del salto, el motivo de fin, el título, su motivo y la línea del dominio del formulario |
| 011, 2026-12-19 | `about.astro`, bloque `de`: el punto de Smart Check en «Wo jedes Tool läuft», y «zwölf Tools» en lugar de «elf» en los dos primeros párrafos | `/de/about` |
| 009, enmienda del 2026-12-19 | `ui.account.billing.offer` («inklusive Steuern») y la misma frase en `api.astro` | La oferta del plan de pago en `/de/account/` y `/de/api` |
| 009, 2026-12-20 | `about.astro`, bloque `de`: la frase de los correos de Stripe («Stripe benachrichtigt Sie per E-Mail 7 Tage vor jeder Verlängerung…») en el párrafo de los pagos | `/de/about` |
| 018 (2026-12-20) | `ui.clean.location.fragment` («im Fragment»), `ui.explain.component.fragment-param` («Fragment-Parameter»), `explain.part.fragment.param` («{name}: ein Parameter, den die Seite liest. Er wird nicht an den Server gesendet.») | `/de/clean/` con `https://example.com/articulo#utm_source=x` (la etiqueta junto al parámetro quitado) y `/de/explain/` con `https://example.com/#utm_source=x&seccion=3` (las partes del fragmento) |
| 009, condiciones (2026-12-20) | `terms.astro`, bloque `de`: las trece secciones de las condiciones; `ui.account.delete.billing`, segunda frase («Der bereits bezahlte Teil des Monats wird nicht erstattet…») | `/de/terms` (cuando esté en vigor) y el borrado de la cuenta en `/de/account/` con una suscripción activa. El texto necesita además la revisión jurídica que se dejó para después |

## Glosario

Los términos elegidos y la norma (Sie, «ss» y nunca «ß», comillas «») están en
[glossary.md](./glossary.md). Si la revisión cambia un término, se cambia en todo el catálogo.

**Fuera de la revisión**: la API, los correos de las cuentas y los informes siguen en español o inglés
(FR-020). En `/de/` es normal ver en inglés los textos que vienen de la API y los resúmenes de las
operaciones en `/de/api`, que se copian del contrato.

## Cómo verlo

```bash
pnpm install
pnpm dev
```

Abrir `http://localhost:4321/de/`. Las herramientas de red y la cuenta necesitan además la API (8787) y
`docker compose up -d`. Para Smart Check basta la web: pruebe por ejemplo
`http://paypal.com@login-secure.top/?utm_source=sms`, que debe dar «Nicht öffnen».

## Correcciones

Una fila por corrección. «Clave» es la del catálogo o, para la prosa, la página y el párrafo.

| Clave | Texto actual | Corrección | Motivo |
|---|---|---|---|
| | | | |

## Al aplicarlas

1. Corregir `de.json`, `about.astro` o `api.astro`.
2. Volver a ejecutar T021 y T022 (`pnpm vitest run packages/i18n`) y T025
   (`PW_CHANNEL=chrome pnpm exec playwright test tests/e2e/language.spec.ts`, en `apps/web`).
3. Anotar aquí quién revisó (iniciales bastan), la fecha y el resultado, y marcar T040.

## Resultado

Pendiente.
