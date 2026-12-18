# Puertas de calidad de Smart Check (011)

## SC-001: tiempo hasta ver el nivel (T047, entrega 1)

**Fecha**: 2026-12-10, en local, sobre la web compilada (`pnpm build`, servida con
`apps/web/scripts/serve-dist.mjs`).

**Criterio** (spec): el resultado de la fase 1 aparece en menos de 100 ms tras pegar el enlace en el
95 % de los casos, en un móvil de gama media.

**Método**: Chrome con Playwright, emulación de Moto G4 y la CPU frenada ×4 por CDP
(`Emulation.setCPUThrottlingRate`). El cronómetro empieza en un evento `paste` real sobre el campo
(pegar comprueba al instante; escribir espera 150 ms a propósito, en `UrlInput`) y termina en el primer
fotograma en que la caja del nivel (`section.level`) es visible. Cada muestra es una página nueva, así
que siempre es el **primer pegado**, el caso real. 20 muestras por página. Texto pegado: el mensaje
de prueba de `validation/usability.md`, un aviso de envío con un enlace que lleva texto antes de `@`
y seguimiento.

| Página | Mediana | p95 | Máximo |
|---|---|---|---|
| `/es/` (página de inicio) | 170 ms | 188 ms | 188 ms |
| `/es/check` | 170 ms | 194 ms | 196 ms |
| Referencia: `/es/explain`, mismo método | 70 ms | 78 ms | 79 ms |
| Referencia: `/es/clean`, mismo método | 69 ms | 78 ms | 83 ms |

**Resultado antes de corregir: no se cumplía** con este método. Smart Check tarda unos 100 ms más que Explain URL o
Smart Cleaner, que sí quedan por debajo.

**Dónde se va el tiempo** (perfil de CPU de un pegado en `/es/check`, ×4):

- unos 28 ms en `checkTool.run`, que en la primera llamada compone Explain URL, Smart Cleaner y la
  tabla de niveles (sin frenar, unos 25 ms en Node la primera vez y 1 ms las siguientes);
- unos 26 ms en el render de Vue de `CheckResult.vue`;
- el resto en estilos, maquetación y pintado: el resultado tiene bastantes más elementos que el de
  Explain URL (nivel con icono, lista breve, versión limpia, consejos, recomendaciones y aviso).

**Corrección (2026-12-10, decidida por la persona)**: pintar primero la caja del nivel y el sitio
real, y el resto dos fotogramas después (`CheckResult.vue`, `detail`). Mismo método, 20 muestras:

| Página | Mediana | p95 | Máximo |
|---|---|---|---|
| `/es/` | 61 ms | 72 ms | 77 ms |
| `/es/check` | 64 ms | 72 ms | 74 ms |

**Resultado: se cumple**, con el mismo margen que Explain URL y Smart Cleaner. El resultado entero
(lista breve, consejos y recomendaciones) aparece después, con un p95 de 257 ms en la página de inicio
y 243 ms en `/es/check`; SC-001 mide el nivel, que es lo que la persona busca primero. La caja del
nivel lleva `aria-live`, así que un lector de pantalla anuncia el nivel en cuanto aparece.

### Nueva medida tras los enlaces de paso (T025j, 2026-12-11)

La fase 1 analiza ahora también el destino de un enlace de paso (FR-015), así que se volvió a medir
con el mismo método (Chrome instalado, Moto G4, CPU ×4, pegado real, primer fotograma con la caja
del nivel, 20 muestras por página nueva), sobre la web compilada de esta rama. Además del mensaje de
prueba, se midió el enlace de paso de Google hacia `correos-entrega.xyz`, el caso que hace el trabajo
nuevo.

| Página | Texto | Mediana | p95 | Máximo |
|---|---|---|---|---|
| `/es/` | Mensaje de prueba | 67 ms | 84 ms | 87 ms |
| `/es/` | Enlace de paso | 64 ms | 78 ms | 85 ms |
| `/es/check` | Mensaje de prueba | 70 ms | 85 ms | 87 ms |
| `/es/check` | Enlace de paso | 65 ms | 77 ms | 78 ms |

**Resultado: se cumple.** El p95 del mensaje sube de 72 a 84–85 ms respecto a la medida del
2026-12-10; puede deberse a la máquina, porque el caso que hace más trabajo (el enlace de paso) da
menos. **SC-009**: `pnpm size` da 147,1 KB en `/es/` (antes 146,62) y 145,52 KB en `/es/check`, por
debajo de 150 KB.

## SC-002: tiempo de la fase 2 (T040, entrega 2)

**Fecha**: 2026-12-11, en local, con la red real.

**Criterio** (spec): el 95 % de las fases 2 terminan en menos de 5 segundos, cadena incluida.

**Método**: el de la 010, a través de la API (lo que espera quien pulsa el botón), con
`apps/api/scripts/reference-check.ts`, al que se añadió `check` (`follow: true`). La API se arrancó
con la configuración `api-8788` de `.claude/launch.json` (`REPUTATION_SOURCES=tweetfeed`, listas
reales: 3457 entradas cargadas) y se midieron los diez primeros sitios del conjunto de referencia.

```bash
node apps/api/scripts/reference-check.ts --timing http://localhost:8788 --limit 10 --only check
```

| Herramienta | Muestras | p50 | p95 | Máximo | Por debajo del objetivo | Objetivo | De ellas, error | 429 |
|---|---|---|---|---|---|---|---|---|
| check (`follow: true`) | 10 | 0,41 s | 2,22 s | 2,22 s | 10/10 (100 %) | < 5 s | 0 | 0 |

Las más lentas: `https://www.nytimes.com/` 2,22 s, `https://github.com/` 1,58 s y
`https://www.google.com/` 1,37 s. Node v26.5.0.

**Resultado: se cumple.** Queda la cifra de producción, que se toma con el despliegue, como en la 010.

**FR-026 contra la API real**: con las diez muestras se agotó la cuota anónima de `check` (10 por
hora); la siguiente fase 2 respondió `429 quota.exceeded` y una fase 1 del mismo enlace, `200`.

**Presupuesto de JS** (SC-009, `pnpm size`): en la entrega 1, `/es/` 143,39 KB y `/es/check/` y
`/en/check/` 141,8 KB. Tras la entrega 2 y el quickstart (2026-12-11), `/es/` 146,62 KB y `/es/check/`
145,03 KB. Todas por debajo de 150 KB, pero el margen de la página de inicio ya es de 3,4 KB.

## SC-002 en producción (2026-12-17)

Contra la API desplegada (`production` en `39d1623`, catálogo 1.12.0, listas reales de TweetFeed),
desde la máquina de desarrollo, con el mismo método y los mismos diez sitios. Diez muestras caben en
la cuota anónima de `check` (10 por hora).

```bash
node apps/api/scripts/reference-check.ts --timing https://api.urlpocketknife.com --limit 10 --only check
```

| Herramienta | Muestras | p50 | p95 | Máximo | Por debajo del objetivo | Objetivo | De ellas, error | 429 |
|---|---|---|---|---|---|---|---|---|
| check (`follow: true`) | 10 | 0,34 s | 0,85 s | 0,85 s | 10/10 (100 %) | < 5 s | 0 | 0 |

Las más lentas: `https://www.google.com/` 0,85 s, `https://www.amazon.com/` 0,84 s y
`https://github.com/` 0,53 s. Node v26.5.0.

**Resultado: se cumple en producción**, y por debajo de la cifra local (p95 2,22 s). Lo más probable es que
se deba a la salida de red del VPS, que es quien sigue la cadena, pero no se ha comprobado. SC-001, que se mide en el navegador desde el
pegado, se midió contra la web desplegada al día siguiente (abajo).

## SC-001 en producción (2026-12-18)

Contra la web desplegada (`https://urlpocketknife.com`, `production` en `39d1623`), desde la máquina
de desarrollo, con el método de T047 y T025j: Chrome instalado con Playwright 1.65.0, emulación de
Moto G4, CPU ×4 por CDP (aplicada tras cargar la página y antes de pegar), un evento `paste` real
sobre el campo de la isla ya hidratada y el cronómetro hasta el primer fotograma con `section.level`
visible. Cada muestra es una página nueva (primer pegado); 20 muestras por página y texto. Node
v26.5.0.

| Página | Texto | Mediana | p95 | Máximo |
|---|---|---|---|---|
| `/es/` | Mensaje de prueba | 74 ms | 79 ms | 84 ms |
| `/es/` | Enlace de paso | 74 ms | 85 ms | 139 ms |
| `/es/check/` | Mensaje de prueba | 75 ms | 86 ms | 90 ms |
| `/es/check/` | Enlace de paso | 74 ms | 86 ms | 99 ms |

**Resultado: se cumple en producción**, con las mismas cifras que en local (p95 77–85 ms el
2026-12-11). Era de esperar: la fase 1 no usa la red y la medida empieza con la página ya cargada, así
que solo cambia que el JS lo sirve Cloudflare Pages. El máximo de 139 ms es una muestra suelta (la
siguiente, 85 ms) y queda fuera del 95 %. La medida no usa un móvil real, sino la emulación de
siempre: el criterio de «gama media» sigue apoyándose en el freno de CPU ×4.
