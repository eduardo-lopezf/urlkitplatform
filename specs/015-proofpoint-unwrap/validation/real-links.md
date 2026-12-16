# Enlaces reales de Proofpoint URL Defense (T001–T004)

Fecha: 2026-12-15.

Comprobación del formato de las tres versiones contra enlaces reales antes de implementar los
decodificadores (research R6). Solo se guardan enlaces cuyo destino es una página pública, y de cada
fuente se anota el dominio y la fecha, no la URL completa de la página donde apareció.

## Fuentes

Archivos públicos de listas de correo y dos incidencias públicas de GitHub, leídos el 2026-12-15 con
`curl` y sin guardar las páginas. Los enlaces se copiaron del atributo `href`, con `&amp;` devuelto a
`&`. Los ejemplos de la API de Proofpoint son suyos y sirven de referencia del fabricante.

Se descartaron, aunque aparecieron:

- Los informes de *sandbox* (any.run, Joe Sandbox): enlaces de *phishing*, con direcciones personales.
- Los Safe Links envueltos por Proofpoint de lists.w3.org: su parámetro `data` lleva la dirección de
  correo de una persona. Demostraban que el `%` se sustituye, y eso lo confirman las pruebas de cardi
  (abajo).
- Un enlace de seguimiento de una plataforma de envío (`links.mkt3337.com`), con identificadores de
  quien lo recibió.

Además, como casos de prueba **no reales**: las pruebas de
[cardi/proofpoint-url-decoder](https://github.com/cardi/proofpoint-url-decoder) (`decode_test.py`,
CC0), con datos del servicio inventados (`!!foo!bar$`) y destinos de `example.com`. Son las únicas
con tiras `**X`.

## Enlaces

30 enlaces: 22 de la versión 3 (con el ejemplo de la API de Proofpoint), 6 de la 2 y 2 de la 1. El
destino esperado lo da un decodificador de prueba escrito en el *scratchpad* a partir de research R1
(no está en el repositorio), y se comprobó contra la copia en claro del mismo mensaje donde la había,
y contra el contexto en el resto. El de Proofpoint no se descargó (T003, abajo).

| # | Fuente | Versión | Caso que cubre | Comprobado con | Destino esperado |
|---|---|---|---|---|---|
| 1 | www.mail-archive.com (lista ccp4bb, 2024) | 3 | simple | copia en claro | `http://www.bifi.es/es/biofisica/` |
| 2 | www.mail-archive.com (lista ccp4bb, 2024) | 3 | simple | copia en claro | `http://www.jiscmail.ac.uk/CCP4BB` |
| 3 | www.mail-archive.com (lista ccp4bb, 2024) | 3 | simple | contexto | `https://mmcif.pdbj.org/converter/` |
| 4 | www.mail-archive.com (lista ccp4bb, 2024) | 3 | consulta | copia en claro | `https://www.jiscmail.ac.uk/cgi-bin/WA-JISC.exe?SUBED1=CCP4BB&A=1` |
| 5 | www.mail-archive.com (lista ccp4bb, 2024) | 3 | simple | copia en claro | `https://www.jiscmail.ac.uk/policyandsecurity/` |
| 6 | www.mail-archive.com (lista mercurial, 2025) | 3 | simple | contexto | `https://foss.heptapod.net/mercurial/hg-website/-/blob/branch/default/CONTRIBUTING.md` |
| 7 | www.mail-archive.com (lista mercurial, 2025) | 3 | simple | copia en claro | `https://lists.mercurial-scm.org/mailman/listinfo/mercurial` |
| 8 | www.mail-archive.com (lista clean-list, 2023) | 3 | simple | contexto | `https://icca-conf.info/` |
| 9 | www.mail-archive.com (lista pd-list) | 3 | simple | copia en claro | `https://lists.puredata.info/listinfo/pd-list` |
| 10 | www.mail-archive.com (lista bvarc) | 3 | simple | copia en claro | `https://www.earchi.org/92011endfedfiles/Endfed6_40.pdf` |
| 11 | www.mail-archive.com (lista bvarc) | 3 | simple | copia en claro | `http://mail.bvarc.org/mailman/listinfo/bvarc_bvarc.org` |
| 12 | lists.w3.org (public-low-vision-a11y-tf, 2021-04) | 3 | sustituidos `Iw`, fragmento | contexto | `https://www.w3.org/WAI/media/av/planning/#-audio-only-checklists` |
| 13 | lists.w3.org (public-low-vision-a11y-tf, 2021-04) | 3 | sustituidos `Iw`, fragmento | contexto | `https://www.w3.org/wiki/WAI-images#Other_icons_and_images` |
| 14 | lists.w3.org (public-low-vision-a11y-tf, 2021-04) | 3 | una sola barra tras `https:`, consulta | contexto | `https://webaim.org/resources/contrastchecker/?fcolor=EECB0D&bcolor=005C9D` |
| 15 | lists.w3.org (public-low-vision-a11y-tf, 2021-04) | 3 | una sola barra tras `https:` | contexto | `https://www.myndex.com/SAPC/` |
| 16 | www.mail-archive.com (lista types-announce, 2024) | 3 | sustituidos `Iw`, fragmento | contexto | `https://popl25.sigplan.org/home/waw-2025#Call-for-Presentations` |
| 17 | www.mail-archive.com (lista types-announce, 2024) | 3 | simple | contexto | `https://popl25.sigplan.org/home/waw-2025` |
| 18 | lists.isocpp.org (sg16, 2022-05) | 3 | una sola barra tras `https:`, sustituidos `Iw`, sin `$` final, fragmento | contexto | `https://github.com/sg16-unicode/sg16-meetings#april-13th-2022` |
| 19 | lists.isocpp.org (sg16, 2022-05) | 3 | una sola barra tras `https:`, sin `$` final | contexto | `https://raw.githack.com/tahonermann/std-proposals/master/d2572r0.html` |
| 20 | github.com (ClearURLs/Addon, incidencia 438) | 3 | una sola barra tras `https:`, sustituidos `KysrKw`, consulta, seguimiento | contexto | `https://www.healthaffairs.org/doi/full/10.1377/hlthaff.2024.00452?utm_campaign=march+2025+issue&utm_medium=email&_hsenc=p2ANqtz--1UtwuwdFSFcDhgrRowAjYInCOkvC-i1aM4HIyHQqK2P6fRHtXwrzzgWqPwFKWCQc7WDkHUi6lYzxahogkIm0B-x8KvA&_hsmi=348087923&utm_content=ahead+of+print&utm_source=hat` |
| 21 | github.com (cardi/proofpoint-url-decoder, incidencia 4) | 3 | sustituidos `Iw`, fragmento | contexto | `https://contact.framasoft.org/#newsletter` |
| 22 | help.proofpoint.com (ejemplos de la API de decodificación) | 3 | sustituidos `Kw`, consulta | ejemplo de Proofpoint | `https://google.com:443/search?q=a+test&gs=ps` |
| 23 | www.mail-archive.com (lista emc-pstc) | 2 | consulta | contexto | `https://listserv.ieee.org/cgi-bin/wa?SUBED1=EMC-PSTC&A=1` |
| 24 | www.mail-archive.com (lista emc-pstc) | 2 | simple | contexto | `https://www.mail-archive.com/emc-pstc@listserv.ieee.org/` |
| 25 | www.mail-archive.com (lista emc-pstc) | 2 | `%XX` en el destino | contexto | `https://www.mail-archive.com/emc-pstc@listserv.ieee.org/%20` |
| 26 | www.mail-archive.com (lista emc-pstc) | 2 | consulta, seguimiento | contexto | `http://www.avg.com/email-signature?utm_medium=email&utm_source=link&utm_campaign=sig-email&utm_content=emailclient` |
| 27 | www.mail-archive.com (lista users@nifi) | 2 | consulta | contexto | `https://issues.apache.org/jira/browse/NIFIREG-437?` |
| 28 | github.com (ClearURLs/Addon, incidencia 438) | 2 | simple | contexto | `https://www.dcnewsnow.com/living-local-dmv/best-champagnes-to-ring-in-the-new-year-with-la-boheme/` |
| 29 | help.proofpoint.com (ejemplos de la API de decodificación) | 1 | simple | ejemplo de Proofpoint | `http://www.bouncycastle.org/` |
| 30 | github.com (ClearURLs/Addon, incidencia 438) | 1 | simple | contexto | `http://273581.blogspot.in` |

Los enlaces, tal como aparecen:

```text
1. https://urldefense.com/v3/__http://www.bifi.es/es/biofisica/__;!!D9dNQwwGXtA!XMcmybqK0HPR5lesHR0z2fmHCeayJ5FcnnIgg3d4jkoyOg2CkpZuOjcUUeOrMfxOKrT1yK5tcht0OqR8DJeJA06PTJjkrMGbSg$
2. https://urldefense.com/v3/__http://www.jiscmail.ac.uk/CCP4BB__;!!D9dNQwwGXtA!QcsCirvGSSOQ779AGoT1ZEsruNSr3LkKxEUfDVhcXI4f1fH72cufVoQcb813Hvn6U2q_rxYvXX8hhDvEioMUjQYnTw6gUmC_6A$
3. https://urldefense.com/v3/__https://mmcif.pdbj.org/converter/__;!!D9dNQwwGXtA!XMcmybqK0HPR5lesHR0z2fmHCeayJ5FcnnIgg3d4jkoyOg2CkpZuOjcUUeOrMfxOKrT1yK5tcht0OqR8DJeJA06PTJioAK6PzQ$
4. https://urldefense.com/v3/__https://www.jiscmail.ac.uk/cgi-bin/WA-JISC.exe?SUBED1=CCP4BB&A=1__;!!D9dNQwwGXtA!QcsCirvGSSOQ779AGoT1ZEsruNSr3LkKxEUfDVhcXI4f1fH72cufVoQcb813Hvn6U2q_rxYvXX8hhDvEioMUjQYnTw5a0hXSwg$
5. https://urldefense.com/v3/__https://www.jiscmail.ac.uk/policyandsecurity/__;!!D9dNQwwGXtA!QcsCirvGSSOQ779AGoT1ZEsruNSr3LkKxEUfDVhcXI4f1fH72cufVoQcb813Hvn6U2q_rxYvXX8hhDvEioMUjQYnTw5DFGTKgA$
6. https://urldefense.com/v3/__https://foss.heptapod.net/mercurial/hg-website/-/blob/branch/default/CONTRIBUTING.md__;!!J-PWDud9Isc!kvgCguCBaTe_AdPgTtp3p384aK9yWIraruuS9pVqDTQ1C92q-0_yy5PT0YUEryK9p9DhGTTxNRtcpQRnDSHV1lrtpRGNg25O_bOMOfwG$
7. https://urldefense.com/v3/__https://lists.mercurial-scm.org/mailman/listinfo/mercurial__;!!J-PWDud9Isc!kvgCguCBaTe_AdPgTtp3p384aK9yWIraruuS9pVqDTQ1C92q-0_yy5PT0YUEryK9p9DhGTTxNRtcpQRnDSHV1lrtpRGNg25O_YBKBrNd$
8. https://urldefense.com/v3/__https://icca-conf.info/__;!!HJOPV4FYYWzcc1jazlU!9l2kCMgqEElJY-Fjrc316bWmmP2mDbxUmDHz2FjmzIMs22iV7M_jABlgYlqA9Qh-8azpsiEqjXXo9L8NqzZZflo$
9. https://urldefense.com/v3/__https://lists.puredata.info/listinfo/pd-list__;!!Mih3wA!HeOxfrAu6gCwjoq_3FV0bRH4zcDXJd7vd3OpC1XSY2ErH4YsaI6moMZXG98NUFJI1EN6Ry7yAnPsjw1tqFI$
10. https://urldefense.com/v3/__https://www.earchi.org/92011endfedfiles/Endfed6_40.pdf__;!!Om87Lau1Cg!JOo4jHKjK_nhbWHbko8FrVQgqkPbyM0AEXmaweHArpZB_p9zQ2rHzipvBio1CUly8V_uIXaPqS_kdQ$
11. https://urldefense.com/v3/__http://mail.bvarc.org/mailman/listinfo/bvarc_bvarc.org__;!!Om87Lau1Cg!JOo4jHKjK_nhbWHbko8FrVQgqkPbyM0AEXmaweHArpZB_p9zQ2rHzipvBio1CUly8V_uIXbJMu2y3Q$
12. https://urldefense.com/v3/__https://www.w3.org/WAI/media/av/planning/*-audio-only-checklists__;Iw!!GqivPVa7Brio!NJNE0ENBrW3n3fLgw1MNCC8kIhKXkO54Ma9FWniz9p_9QvOCQMzcGsFVJRRWxafNdkU$
13. https://urldefense.com/v3/__https://www.w3.org/wiki/WAI-images*Other_icons_and_images__;Iw!!GqivPVa7Brio!NJNE0ENBrW3n3fLgw1MNCC8kIhKXkO54Ma9FWniz9p_9QvOCQMzcGsFVJRRWPxFAhbA$
14. https://urldefense.com/v3/__https:/webaim.org/resources/contrastchecker/?fcolor=EECB0D&bcolor=005C9D__;!!GqivPVa7Brio!KVej9JLDnkm0LMrpz5A2mkcszWJnLbsbyaUluDEsjwg8GRqXB249_qoxJdpjmpIgPOw$
15. https://urldefense.com/v3/__https:/www.myndex.com/SAPC/__;!!GqivPVa7Brio!Kju_qvWssKGLS2nsfkeHc60ibMJT97ZHQoTFT7ojfiLnbScevuKdMZ0XDhyjt2L-h8c$
16. https://urldefense.com/v3/__https://popl25.sigplan.org/home/waw-2025*Call-for-Presentations__;Iw!!IBzWLUs!XT1vSyk78WZvXeXuyZK50cGHN5vp18iEjmkYhmu9gA1CehZh3k6aCwWshkMv0b69YT0vB-Le2EKCmZsDnJZ04W8OXBSGqgoR3C0mjjU$
17. https://urldefense.com/v3/__https://popl25.sigplan.org/home/waw-2025__;!!IBzWLUs!XT1vSyk78WZvXeXuyZK50cGHN5vp18iEjmkYhmu9gA1CehZh3k6aCwWshkMv0b69YT0vB-Le2EKCmZsDnJZ04W8OXBSGqgoROevB4h8$
18. https://urldefense.com/v3/__https:/github.com/sg16-unicode/sg16-meetings*april-13th-2022__;Iw!!EHscmS1ygiU1lA!EyAyxxLfS9do3u8AAkRoUx6REuFYxZUqG3cFjuGOwHqnZVR_J7GCqX4IRN-Cleu1T4TROD8ikWL3fag
19. https://urldefense.com/v3/__https:/raw.githack.com/tahonermann/std-proposals/master/d2572r0.html__;!!EHscmS1ygiU1lA!EyAyxxLfS9do3u8AAkRoUx6REuFYxZUqG3cFjuGOwHqnZVR_J7GCqX4IRN-Cleu1T4TROD8il-sDcPM
20. https://urldefense.com/v3/__https:/www.healthaffairs.org/doi/full/10.1377/hlthaff.2024.00452?utm_campaign=march*2025*issue&utm_medium=email&_hsenc=p2ANqtz--1UtwuwdFSFcDhgrRowAjYInCOkvC-i1aM4HIyHQqK2P6fRHtXwrzzgWqPwFKWCQc7WDkHUi6lYzxahogkIm0B-x8KvA&_hsmi=348087923&utm_content=ahead*of*print&utm_source=hat__;KysrKw!!F9wkZZsI-LA!AnYx62yTcCGzXVzIxcCIoMgSHAq-S3UkrBnGvqJIglEbffLc4vDdeJJ0rRYNjF5WfXmGBx3vMgCMELYj7wwKVi0$
21. https://urldefense.com/v3/__https://contact.framasoft.org/*newsletter__;Iw!!LIr3w8kk_Xxm!6BNqFLJ13q7N5_lf3XQFlmTtgY5CkKjhfcIn4ybAhA1_gx_y07jmQ4uvR2QZ$
22. https://urldefense.com/v3/__https://google.com:443/search?q=a*test&gs=ps__;Kw!-612Flbf0JvQ3kNJkRi5Jg!Ue6tQudNKaShHg93trcdjqDP8se2ySE65jyCIe2K1D_uNjZ1Lnf6YLQERujngZv9UWf66ujQIQ$
23. https://urldefense.proofpoint.com/v2/url?u=https-3A__listserv.ieee.org_cgi-2Dbin_wa-3FSUBED1-3DEMC-2DPSTC-26A-3D1&d=DwMDaQ&c=euGZstcaTDllvimEN8b7jXrwqOf-v5A_CdpgnVfiiMM&r=c9NR2mGfldry-2pM9Bbuww&m=DRzvQBMpj-WwD6xyUgBid8ppyv7j7BkK85n49Ul8bwfkM-CO9V55PArJsLox-xG9&s=doJECholXh_UoUqrICwrJImDUWe3rWt_TzQ0PYI_1C8&e=
24. https://urldefense.proofpoint.com/v2/url?u=https-3A__www.mail-2Darchive.com_emc-2Dpstc-40listserv.ieee.org_&d=DwMDaQ&c=euGZstcaTDllvimEN8b7jXrwqOf-v5A_CdpgnVfiiMM&r=c9NR2mGfldry-2pM9Bbuww&m=DRzvQBMpj-WwD6xyUgBid8ppyv7j7BkK85n49Ul8bwfkM-CO9V55PArJsLox-xG9&s=2oTwsix6oaOPyv0IIAbT8g3bAKkqdYtRRL8yvLnDmyc&e=
25. https://urldefense.proofpoint.com/v2/url?u=https-3A__www.mail-2Darchive.com_emc-2Dpstc-40listserv.ieee.org_-2520&d=DwMDaQ&c=euGZstcaTDllvimEN8b7jXrwqOf-v5A_CdpgnVfiiMM&r=c9NR2mGfldry-2pM9Bbuww&m=DRzvQBMpj-WwD6xyUgBid8ppyv7j7BkK85n49Ul8bwfkM-CO9V55PArJsLox-xG9&s=KHqxqauZ-Wo72eklWrHPsAu1EpHSO-JOzSozY4ENmiI&e=
26. https://urldefense.proofpoint.com/v2/url?u=http-3A__www.avg.com_email-2Dsignature-3Futm-5Fmedium-3Demail-26utm-5Fsource-3Dlink-26utm-5Fcampaign-3Dsig-2Demail-26utm-5Fcontent-3Demailclient&d=DwMDaQ&c=euGZstcaTDllvimEN8b7jXrwqOf-v5A_CdpgnVfiiMM&r=c9NR2mGfldry-2pM9Bbuww&m=DRzvQBMpj-WwD6xyUgBid8ppyv7j7BkK85n49Ul8bwfkM-CO9V55PArJsLox-xG9&s=1mS2sew-kVjleZxEGVyBEMs2HQ_Mc4tcIFSvC_qxLCU&e=
27. https://urldefense.proofpoint.com/v2/url?u=https-3A__issues.apache.org_jira_browse_NIFIREG-2D437-3F&d=DwIFaQ&c=sWW_bEwW_mLyN3Kx2v57Q8e-CRbmiT9yOhqES_g_wVY&r=nRtn9-9qg4PKzRb3YqAHXrLTXJYN1G0ZisUsm-XYLkObBvdpApuffGYoI9OPgBKm&m=Z9hTZ0OdCBCst-23EzCV6YNkdOQs--8BkHDlBqQlU2k&s=YVW9lyT5J-D2oUEeIGACI2vGYBHemlqdwupU_Q_5HuU&e=
28. https://urldefense.proofpoint.com/v2/url?u=https-3A__www.dcnewsnow.com_living-2Dlocal-2Ddmv_best-2Dchampagnes-2Dto-2Dring-2Din-2Dthe-2Dnew-2Dyear-2Dwith-2Dla-2Dboheme_&d=DwMGaQ&c=euGZstcaTDllvimEN8b7jXrwqOf-v5A_CdpgnVfiiMM&r=TzxNEAPVqkZK05S_pt5QBfPwZ2NTW-DyaXcE-WvbnBw&m=SHYmvtp6NSxUTdhJyPMS0re3hFc5wuZwV56k1_8nkDUbh54fvHtSiWYHQd-bUK9q&s=zAfZEmWOYNZcCo5FHAsdf_HDJt_4ImTY2WJe1XY1rww&e=
29. https://urldefense.proofpoint.com/v1/url?u=http://www.bouncycastle.org/&k=oIvRg1%2BdGAgOoM1BIlLLqw%3D%3D%0A&r=IKM5u8%2B%2F%2Fi8EBhWOS%2BqGbTqCC%2BrMqWI%2FVfEAEsQO%2F0Y%3D%0A&m=Ww6iaHO73mDQpPQwOwfLfN8WMapqHyvtu8jM8SjqmVQ%3D%0A&s=d3583cfa53dade97025bc6274c6c8951dc29fe0f38830cf8e5a447723b9f1c9a
30. https://urldefense.proofpoint.com/v1/url?u=http://273581.blogspot.in&k=oIvRg1%2BdGAgOoM1BIlLLqw%3D%3D%0A&r=FGyPC8ZSvBkKihkoeKgCmjuZI2qYJ8xvSchS1aM1v%2Fc%3D%0A&m=qLIznQNR7IEQMWupRLJS911Wa1eCAcyA59ksdF17tcA%3D%0A&s=a5e5b1dc50e65548c1f705fea389d97f2a568882fd391c4f0db20cfe073a7af7
```

## Mal formados

Se derivan de los reales en T005 (cortados en cada parte, un sustituido de más y de menos, base64
inválido, `**X` fuera de la tabla, `u` vacío o ausente, `%` inválido y un destino que no es `http(s)`).

## T003: el decodificador de Proofpoint no se descargó

No hizo falta. 10 de los 30 destinos tienen su copia en claro en el mismo mensaje, o son ejemplos de
Proofpoint con su resultado. Los demás se leen a la vista una vez sabido qué es cada `*`. Las tiras
`**X`, que es donde las implementaciones discrepan, las decide un enlace real con «í» (incidencia 7 de cardi, abajo) junto con las pruebas de cardi, que tienen el
resultado escrito. Si la persona quiere la comparación con el script del fabricante, se puede hacer
después sin cambiar nada de esto.

## Lo que deciden

- **Orden del porcentaje en la v3**: Proofpoint **sustituye todo `%` del destino** por `*`, igual que
  todo `*`: en los Safe Links envueltos de lists.w3.org (`*3A*2F*2F` con `JSUl…`, `%%%…`) y en las
  pruebas de cardi (`*7B` con `%`). En un enlace real no queda ningún `%` literal del destino, así que
  decodificar el porcentaje antes de sustituir, como el script de Proofpoint, no cambia ningún destino
  real. **Se mantiene el orden del fabricante.** Decodificarlo después sí sería un error: convertiría
  los `%XX` del propio destino.
- **Tabla de `**X`**: los valores son los del fabricante, sin dividir (en las pruebas de cardi,
  `**A` toma 2 (`[]`), `**B` 3, `**D` 5 y `**_` 65; el *gist* que divide entre dos se equivoca). Pero
  **cuentan bytes UTF-8, no caracteres**, y aquí **el script de Proofpoint se equivoca**. Lo demuestra
  un enlace real de la
  [incidencia 7 de cardi](https://github.com/cardi/proofpoint-url-decoder/issues/7) (2023-11-21): un
  perfil de LinkedIn cuyo nombre lleva `mart**Anez`, con sustituidos `w60`. `w60` son los bytes
  `C3 AD`, «í» en UTF-8: `**A` vale 2 y «í» ocupa 2 bytes y es un solo carácter. Contando caracteres
  sobraría un sustituido; contando bytes sale «martínez». El enlace no se copia aquí porque es el
  perfil de una persona; el fichero de pruebas lleva un caso sintético con la misma forma
  (`https://example.com/mart**Anez__;w60`). Consecuencias: los bytes de cada tira se juntan y el
  conjunto se decodifica como UTF-8 estricto **al final**, no tira a tira, porque una tira de 65
  bytes puede partir un carácter de dos (prueba «long chain of accents» de cardi: `**_**5`).
- **`$` final**: **no se exige**. lists.isocpp.org deja el `$` fuera del vínculo (`…ikWL3fag</a>$`), y
  el destino de esos enlaces está entero (#18 y #19). Además, el `$` puede ir dentro del destino sin
  sustituir (pruebas de cardi: `c3*d4$5e`), así que no marca el final de forma fiable. Lo que delimita
  el destino es `__;` y el `!` que cierra los sustituidos, como en el script de Proofpoint: un enlace
  cortado antes de ellos sigue sin leerse. Se corrigen research R2, el caso límite de la spec, el Q6
  del quickstart y T005.
- **Una sola barra tras `https:`**: es frecuente (#13, #14, #18–#20). La reparación de la segunda
  barra del script de Proofpoint es necesaria.
- **Hosts**: la v3, siempre `urldefense.com`; la v1 y la v2, siempre `urldefense.proofpoint.com`.
  Ninguno con `urldefense.us`. Las reglas siguen aceptando los dos hosts en las tres versiones, como el
  script de Proofpoint.

## Casos que no aparecieron

- **Texto no ASCII en el destino, copiable**: el único real (incidencia 7 de cardi, arriba) es el
  perfil de una persona y no se guarda. Decide la unidad de `**X`; el fichero de pruebas lo cubre con
  un caso sintético de la misma forma y con los casos UTF-8 de cardi (CC0), incluido el chino.
- **Una tira `**X` en un enlace real**: solo en las pruebas de cardi, con datos del servicio
  inventados.
- **Un fragmento en un v2 real** (`-23`): solo en las pruebas de cardi.
