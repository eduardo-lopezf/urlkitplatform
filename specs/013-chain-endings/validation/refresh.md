# Cabecera `Refresh` en los navegadores (013, US2, T039)

Comprueba lo que research R1 deduce del estándar HTML: la cabecera `Refresh` gana a un
`meta refresh` contradictorio, y una página `404` con `Refresh` redirige.

**Fecha**: 2026-12-12. **Resultado**: el `404` con `Refresh` redirige, como decía R1. **La cabecera
no gana**: los dos navegadores programan las dos actualizaciones y va la que vence antes; con el
mismo retraso, el `meta`. R1 y T037 se ajustaron a eso (T039).

Un servidor mínimo en `127.0.0.1` servía cada caso con la cabecera hacia `/from-header` y el `meta`
hacia `/from-meta`, y anotaba qué destino pedía cada navegador. Chrome se manejó con Playwright
(`channel: 'chrome'`); en Safari cada página se abrió con `open -a Safari` y el resultado se leyó en
el registro del servidor, sin manejar el navegador.

| Caso (retraso de la cabecera / del `meta`) | Chrome 158.0.8127.109 | Safari 26.3.1 |
|---|---|---|
| 0 / 0 | `meta` | `meta` |
| 0 / 2 | cabecera | cabecera |
| 1 / 3 | cabecera | cabecera |
| 3 / 1 | `meta` | `meta` |
| Solo cabecera, 0 | cabecera | cabecera |
| `404` con `Refresh: 0; url=…` | redirige | redirige |

| Navegador y versión | Cabecera frente a `meta` | `404` con `Refresh` |
|---|---|---|
| Chrome 158.0.8127.109 | Gana el retraso menor; empate, `meta` | Redirige |
| Firefox | No probado: no está instalado en la máquina de la prueba | No probado |
| Safari 26.3.1 | Gana el retraso menor; empate, `meta` | Redirige |

Con dos de tres navegadores de acuerdo, lo mayoritario no depende de Firefox. Si algún día se prueba
y difiere, se anota aquí sin cambiar el comportamiento.
