# Glosario de-CH (014/T026)

La traducción inicial la hizo Claude a partir del español y el inglés, siguiendo este glosario. Quien
haga la revisión (T040) puede cambiarlo: si cambia un término, se cambia en todo el catálogo.

## Norma

- **Alemán estándar suizo** (*Schweizer Hochdeutsch*). Siempre «ss», **nunca «ß»** (una prueba lo
  impide).
- **Trato de *Sie***, como en un servicio. Imperativos con *Sie*: «Fügen Sie den Link ein».
- **Comillas** «…» (*Guillemets*), como en Suiza. Dentro, ‹…›.
- **Números y fechas**: los pone `Intl` con `de-CH` (`1’234.50`, `13.12.2026`). No se escriben a mano.
- **Frases cortas y llanas** en Smart Check, que es para personas no técnicas, igual que en español.

## No se traducen

URL Pocket Knife, los nombres de las doce herramientas (Smart Check, Smart Cleaner, URL Parser,
Redirect Inspector, URL Diff, Explain URL, HTTP Headers, Metadata, TLS, DNS, Security Analysis y URL
Reputation), API, `curl`, Stripe, Mailpit, los nombres de cabeceras, parámetros y registros (`Location`,
`utm_source`, `CNAME`…) y los códigos de mensaje.

## Términos

| Español | Inglés | de-CH |
|---|---|---|
| enlace | link | Link (der) |
| URL | URL | URL (die) |
| redirección | redirect | Weiterleitung |
| cadena de redirecciones | redirect chain | Weiterleitungskette |
| salto | hop | Schritt |
| destino (final) | (final) destination | (End-)Ziel |
| dominio | domain | Domain (die) |
| sitio real | real site | tatsächliche Website |
| parámetro de seguimiento | tracking parameter | Tracking-Parameter |
| limpiar | clean | bereinigen |
| señal | signal | Hinweis |
| señal de alarma | warning sign | Warnzeichen |
| aviso | warning / notice | Warnung / Hinweis |
| nivel | level | Stufe |
| rojo / amarillo | red / yellow | Rot / Gelb |
| incompleto | incomplete | Unvollständig |
| sin señales de alarma | no warning signs | Keine Warnzeichen |
| «No lo abras» | «Don’t open it» | «Nicht öffnen» |
| comprobar el enlace (hasta el 2026-12-16, «comprobar a dónde lleva») | check the link | Link prüfen |
| reputación | reputation | Reputation |
| lista (de reputación) | (reputation) list | (Reputations-)Liste |
| no listado | not listed | nicht gelistet |
| cabecera | header | Header (der) |
| certificado | certificate | Zertifikat |
| resolutor | resolver | Resolver |
| registro (DNS) | (DNS) record | (DNS-)Eintrag |
| cuenta | account | Konto |
| entrar | sign in | anmelden |
| código | code | Code |
| clave de API | API key | API-Schlüssel |
| plan | plan | Abo / Plan (Plan en las cuotas, Abo en el pago) |
| cuota | quota | Kontingent |
| historial | history | Verlauf |
| guardar en el historial | save to history | im Verlauf speichern |
| informe | report | Bericht |
| lote | batch | Stapel |
| copiar / copiado | copy / copied | kopieren / kopiert |
| enviar a | send to | senden an |
| se procesa en tu navegador | processed in your browser | wird in Ihrem Browser verarbeitet |

## Palabras prohibidas en Smart Check (FR-031)

Ningún texto de `check.*` ni de `ui.check.*` puede decir o dar a entender que un enlace es seguro:
*sicher* y sus flexiones, *vertrauenswürdig*, *unbedenklich*, *harmlos* y *ungefährlich*. «Sicherheit»
sí se puede usar (Security Analysis). El aviso fijo dice que **no hay garantía**:
«Keine Warnzeichen zu finden, ist keine Garantie…».
