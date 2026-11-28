# Tamaño de una entrada del historial (T002)

**Fecha**: 2026-11-24. **Pregunta** (research R5): ¿cabe el resultado más grande con margen en
`maxEntryBytes` = 262 144 bytes (256 KB)?

## Método

Un script desechable (fuera del repositorio) ejecutó las herramientas con `invokeTool()` y los
adaptadores de producción, contra la red real, como `apps/api/scripts/reference-check.ts`. Usó las
URLs de los conjuntos de referencia de la 002 (`apps/api/scripts/reference-sets.json`: las 50 de
HTTP Headers y las páginas de Metadata), con estas herramientas:

- Security Analysis, HTTP Headers, Metadata y Redirect Inspector;
- TLS y DNS, con esas mismas URLs como `target`.

De cada resultado correcto midió los bytes UTF-8 de `JSON.stringify({ input, result })`, que es lo
que cuenta el límite.

## Resultado

| Herramienta | Mayor entrada | URL |
|---|---|---|
| HTTP Headers | 11 003 B | `https://en.wikipedia.org/wiki/URL` |
| Metadata | 6 594 B | `https://www.mozilla.org/` |
| DNS | 6 101 B | `https://stripe.com/` |
| TLS | 5 089 B | `https://elpais.com/` |
| Security Analysis | 2 444 B | `https://www.bing.com/` |
| Redirect Inspector | 591 B | `https://european-union.europa.eu/` |

- **Security, Headers, Metadata e Inspector**: 400 resultados, con p50 de 346 B, p95 de 3 030 B y
  máximo de 11 003 B.
- **TLS y DNS**: 151 resultados, con p50 de 2 197 B, p95 de 4 133 B y máximo de 6 101 B.

Las cuatro herramientas locales producen resultados del orden del tamaño de su URL, que el contrato
limita.

## Veredicto

El mayor resultado, 11 KB, es un 4 % de 256 KB y queda muy por debajo del umbral de 128 KB que fija
T002. **`maxEntryBytes` se queda en 262 144.** El margen cubre URLs de varios KB y cabeceras mucho
más largas que las de la muestra.
