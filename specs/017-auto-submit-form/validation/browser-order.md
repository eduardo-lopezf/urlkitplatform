# Orden en navegadores (T003, research R3)

Qué hace cada navegador cuando una página tiene un formulario autoenviado y otra forma de redirigir.
Las páginas se sirven en local; no se anota ningún dato personal ni ningún valor de campo.

2026-12-18. Chrome 159.0.8154.112 (el instalado, por Playwright, sin interfaz), con un servidor local
que responde a cada ruta de destino con su nombre y el método. Se espera 4,5 s tras cargar.

| Página | Qué tiene | Chrome 159 | Safari |
|---|---|---|---|
| a | `meta refresh` 0 en `<head>`; script que envía el formulario en `<body>` | formulario (`POST`) | no probado |
| b | asignación literal a `location` **antes** del envío | `location` (`GET`) | no probado |
| c | envío **antes** de la asignación literal a `location` | formulario | no probado |
| d | `window.onload` que envía; `meta refresh` 0 | formulario | no probado |
| e | envío y, después, `meta refresh` 0 en `<body>` | formulario | no probado |
| f | cabecera `Refresh: 0` y envío | formulario | no probado |
| g | envío en `setTimeout(…, 3000)`; `meta refresh` 0 | `meta refresh` | no probado |
| h | envío en `setTimeout(…, 0)`; `meta refresh` 0 | formulario | no probado |
| i | `meta refresh` 5 y envío | formulario | no probado |
| j | asignación calculada a `location` (`atob`) **antes** del envío | `location` | no probado |
| k | `meta refresh` 0 y asignación literal a `location`, sin formulario | `location` | no probado |
| l | cabecera `Refresh: 0` y asignación literal a `location` | `location` | no probado |
| m | `meta refresh` 0 y asignación calculada a `location` | `location` | no probado |
| n | `meta refresh` 0 y asignación literal en `setTimeout(…, 3000)` | `meta refresh` | no probado |
| o | `meta refresh` 5 y asignación literal en `setTimeout(…, 3000)` | `location` | no probado |
| p | asignación literal y, después, `meta refresh` 0 en `<body>` | `location` | no probado |

Safari no se pudo automatizar: Playwright no tiene WebKit descargado y `safaridriver` exige activar
«Permitir automatización remota», que es un ajuste de la persona. Firefox no está instalado.

## Conclusión

Contradice la precedencia inicial de research R3, que ponía el formulario detrás de `Refresh` y `meta
refresh`:

1. **Un envío al cargar gana a la cabecera `Refresh` y a `meta refresh`** (a, d, e, f, i), también con
   retraso 0 y también desde `window.onload`: la actualización declarativa espera a que el documento
   termine de cargar, y el envío navega antes. **Salvo** si el envío va en un temporizador más largo
   que el retraso de la actualización (g frente a h).
2. **Entre un envío y una asignación a `location`, literal o calculada, gana la primera en el orden
   del script** (b, c, j).

R3 y FR-012 se corrigen con esto. Las medidas k–p dicen que **la asignación a `location`, literal o
calculada, sigue la misma regla**: gana a `meta refresh` y a la cabecera salvo con un temporizador más
largo. Redirect Inspector, desde la 001, daba prioridad al `meta refresh`; la persona decidió el
2026-12-18 corregirlo en la 017 (T022a), que enmienda 013 FR-012.
