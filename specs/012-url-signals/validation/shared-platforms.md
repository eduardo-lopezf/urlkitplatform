# Plataformas compartidas como señal propia (012, T029)

Revisión de `packages/rules/data/check/shared-platforms.json` con el listón nuevo de research R9. Hasta
la 012 la lista solo **atenúa** un hallazgo de reputación (011); con la señal `shared-platform` se
mostrará **sola**, en URLs sin ningún otro hallazgo. Una plataforma que casi nadie usa para publicar
páginas de terceros no molesta como atenuante y sí como aviso.

**Si una entrada no supera el listón, se para y se pregunta a la persona**: quitarla de la lista es
MAJOR del catálogo (contracts/catalog-data.md).

La revisión de la 011 está en `specs/011-smart-check/validation/shared-platforms.md`.

## Criterio

**Decisión de la persona (2026-12-13)**: la señal no sale en todo el dominio registrable de la lista,
sino solo donde terceros publican. Con la lista tal como estaba, por dominio, la señal salía en 38 de
las 282 URLs del corpus (Google Search, Google Play, `microsoft.com`). También salía en el inicio de
sesión de Google, en Gmail, en Outlook y en `www.dropbox.com/login`, donde decir «aquí publica
cualquiera» es falso. Eso chocaba con SC-002.

Cada plataforma gana un campo opcional, `publishedAt`, con los sitios donde publican terceros. Cada
sitio es un host, que puede empezar por `*.` (cualquier subdominio, nunca el dominio solo) y puede
llevar un prefijo de ruta, y va con el **nombre del producto**, que es lo que la señal nombra.
Una plataforma sin `publishedAt` sigue en la lista y sigue atenuando la reputación (FR-025), pero
no da la señal. Añadir un campo opcional es MINOR, y **ninguna entrada sale de la lista**.

El listón de cada sitio es que la ayuda del propio proveedor diga que ahí se publica lo que crea
cualquiera (un formulario, un documento, una carpeta o una página), en la forma en que se comparte.

## Revisión por entrada

| Dominio | Dónde publican terceros | Producto | Decisión |
|---|---|---|---|
| `google.com` | `docs.google.com/document/`, `/spreadsheets/`, `/presentation/`, `/forms/`; `drive.google.com`; `sites.google.com` | Google Docs, Sheets, Slides, Forms, Drive y Sites | Da la señal en esos sitios; en Search, Play, Gmail o el inicio de sesión, no |
| `microsoft.com` | Ninguno confirmado: SharePoint publica en `sharepoint.com` y Forms en `forms.office.com` (y en `forms.cloud.microsoft` desde 2025, otro dominio) | — | Sin `publishedAt`: sigue atenuando la reputación y no da la señal |
| `office.com` | `forms.office.com` | Microsoft Forms | Da la señal |
| `live.com` | `onedrive.live.com` | OneDrive | Da la señal; en `login.live.com` y `outlook.live.com`, no |
| `dropbox.com` | `www.dropbox.com/s/`, `/scl/` y lo mismo sin `www` | Dropbox | Da la señal en los enlaces compartidos (`/s/` antiguos, `/scl/fi/` y `/scl/fo/` nuevos); en el resto del sitio, no |
| `weebly.com` | `*.weebly.com` | Weebly | Da la señal en los sitios de los usuarios |
| `linktr.ee` | `linktr.ee` | Linktree | Da la señal en todo el host: la página de cada persona es `linktr.ee/<nombre>`, y la ruta no distingue sus páginas de las propias |
| `typeform.com` | `*.typeform.com/to/` | Typeform | Da la señal en los formularios (`form.typeform.com/to/…` o un subdominio propio); en `www.typeform.com`, no |
| `jotform.com` | `form.jotform.com` | Jotform | Da la señal en el enlace que la ayuda de Jotform da para compartir |

**Fuentes** (consultadas el 2026-12-13):

- Typeform, «Share your form» y «How to customize your form URL»: el formato es
  `form.typeform.com/to/<id>`, o un subdominio propio con `/to/`
  (<https://help.typeform.com/hc/en-us/articles/360029252892>,
  <https://help.typeform.com/hc/en-us/articles/360029251372>).
- Jotform, «Where to find my form URL»: `form.jotform.com/<id>` o `form.jotform.com/<usuario>/<ruta>`
  (<https://www.jotform.com/help/401-where-to-find-my-form-url/>).
- Microsoft, «Share a form» (<https://support.microsoft.com/Forms/share-a-form>) y el aviso
  MC1066944, que mueve Forms a `forms.cloud.microsoft` con redirección desde los dominios anteriores
  (<https://mc.merill.net/message/MC1066944>).
- Dropbox, foro de la comunidad: los enlaces nuevos usan `/scl/fi/` (fichero) y `/scl/fo/`
  (carpeta), y los `/s/` antiguos siguen funcionando
  (<https://www.dropboxforum.com/discussions/101001012/shared-link--scl-to-s/689070>). No hay página
  de ayuda oficial con el formato; se acepta por ser el que genera el propio Dropbox.
- Google, Microsoft OneDrive, Weebly y Linktree: el host es el que se ve en cualquier enlace
  compartido del producto. Ya se revisó en la 011.

**Fuera de esta revisión**: `forms.cloud.microsoft` es otro dominio registrable y no está en la
lista. Añadirlo es una entrada nueva, MINOR, con su revisión, y no la pide la 012.

**Resultado en el corpus**: con `publishedAt`, solo los dos casos de la URL de
`docs.google.com/document/` del corpus (modos `safe` y `max`) ganan la señal, y es correcta: es un documento que publica un tercero. SC-002 se precisó para eso
(spec, Clarifications del 2026-12-13).

**Fecha de la revisión**: 2026-12-13.
