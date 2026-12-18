# Bucles por cookie reales (016/T039)

Sitios públicos que fijan una cookie y redirigen a sí mismos, comprobados con `/v1/inspect` en local.
Se anota solo el dominio y lo que respondió el analizador; ningún enlace con datos personales.

| Fecha | Dominio | Respuesta de `/v1/inspect` (`stopReason`, saltos) | Notas |
|---|---|---|---|
| 2026-12-17 | `www.chase.com` | `cookie-loop`, 2 saltos: `/` (200, `javascript`) → `/espanol` (200, `javascript`) → `/`; igual en tres pasadas seguidas | Las dos respuestas fijan cookies. El bucle es de redirecciones por script, no HTTP: los dos scripts parecen elegir el idioma, y un navegador solo ejecuta uno. Antes de la 016 salía como `loop` |

## Cómo se buscó

El 2026-12-17, desde local, con `inspect()`, el cliente HTTP real (`createFetchHop` con
`createSafeFetch()` y su política por defecto) y el catálogo 1.13.0, sobre la página de inicio de 85
sitios: revistas científicas, tiendas, prensa de varios países, aerolíneas, hoteles, mensajería,
redes sociales, bancos de México y de EE. UU. y sitios del Gobierno de México y de EE. UU. Por cada
salto solo se anotó el host, el estado, el tipo y si la respuesta fijó una cookie; nunca su nombre ni
su valor. El script vivió en el directorio temporal de la sesión y no entra en el repositorio.

Resultado: 69 llegaron al final, 4 pararon en una verificación anti-robots, 11 se cortaron por red,
por tiempo o por un script calculado y uno, `www.chase.com`, dio `cookie-loop`. **Ningún bucle con redirecciones `3xx`**, el caso típico
del compendio (3.4): los sitios grandes que exigen cookies responden hoy con una página `403` o una
verificación anti-robots, no con un `302` a sí mismos. Las pruebas automáticas (T023, T026, T027)
cubren ese caso con un servidor local.

**Decisión del 2026-12-17**: un bucle de redirecciones por script, como el de `www.chase.com`, **no**
cuenta como `cookie-loop`. Solo cuentan los bucles en los que todos los saltos son redirecciones HTTP
(`3xx` o la cabecera `Refresh`), porque en ellos la cookie vuelve con la petición siguiente; en un
bucle por script, lo más probable es que el analizador siga dos scripts condicionales que un
navegador nunca ejecutaría juntos. Se precisó FR-010 y research R5, y `www.chase.com` vuelve a salir
como `loop` (comprobado tras el cambio).

