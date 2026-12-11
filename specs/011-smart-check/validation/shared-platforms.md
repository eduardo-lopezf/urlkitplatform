# Plataformas compartidas de Smart Check (011/T030, FR-038)

**Fecha**: 2026-12-10. **Catálogo**: 1.6.0, `packages/rules/data/check/shared-platforms.json`.

Una coincidencia de reputación **solo por dominio** es roja, salvo que el dominio sea el de una
plataforma donde cualquiera publica sus propias páginas: allí una página denunciada no dice nada de las
demás, y la coincidencia es amarilla (FR-032). La lista solo afecta a Smart Check.

**Criterio**: una candidata entra si terceros publican páginas bajo **un único dominio registrable**
según la PSL que usa el núcleo (`tldts`, con la sección privada). Si la plataforma está en la sección
privada, cada usuario ya es un dominio registrable aparte y la entrada sobra, porque la lista nunca
llegaría a coincidir. Lo comprobé con `parseUrl` del núcleo, que es lo que decide el dominio buscado.

| Candidata | Dominio registrable que da el núcleo | ¿Sección privada de la PSL? | Qué publican terceros | Veredicto |
|---|---|---|---|---|
| `google.com` | `docs.google.com` → `google.com` | No | Docs, Forms, Sites, Drive | **Entra** |
| `microsoft.com` | `microsoft.com` | No | Forms, SharePoint | **Entra** |
| `office.com` | `forms.office.com` → `office.com` | No | Microsoft Forms | **Entra** (añadida: no estaba entre las candidatas, pero es donde vive Microsoft Forms) |
| `live.com` | `onedrive.live.com` → `live.com` | No | OneDrive | **Entra** |
| `dropbox.com` | `dropbox.com` | No | Ficheros y páginas compartidas | **Entra** |
| `notion.site` | `x.notion.site` | **Sí** | Páginas de Notion | Fuera: cada página ya es su propio dominio |
| `wixsite.com` | `x.wixsite.com` | **Sí** | Sitios de Wix | Fuera: cada sitio ya es su propio dominio |
| `weebly.com` | `x.weebly.com` → `weebly.com` | No | Sitios de Weebly | **Entra** |
| `linktr.ee` | `linktr.ee` | No | Páginas de enlaces | **Entra** |
| `typeform.com` | `x.typeform.com` → `typeform.com` | No | Formularios | **Entra** |
| `jotform.com` | `form.jotform.com` → `jotform.com` | No | Formularios | **Entra** |

Referencia, para comprobar el criterio: `github.io`, `pages.dev` y `blogspot.com` están en la sección
privada y dan `x.github.io`, `x.pages.dev` y `x.blogspot.com`; por eso nunca estuvieron entre las
candidatas.

**Prueba**: `apps/api/tests/unit/check-catalog.test.ts` falla si una entrada del catálogo compilado es
un sufijo público o está en la sección privada de la PSL. Si `tldts` cambia y una plataforma pasa a la
sección privada, la prueba lo dirá y la entrada se retira (retirar es MAJOR).
