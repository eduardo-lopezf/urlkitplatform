# Quickstart: validar las señales nuevas

**Feature**: `012-url-signals` | **Date**: 2026-12-11

Escenarios ejecutables que demuestran que cada etapa funciona. Son de validación, no de
implementación: las URLs de ejemplo y lo que debe salir, no el código que lo consigue.

## Antes de empezar

```bash
pnpm install
pnpm dev
```

Web en el 4321, API en el 8787. Las nueve señales son locales, así que **todos los escenarios de las
etapas A, B y C funcionan sin red**: la página de Explain URL no llama a la API.

Para probarlas por la API, que da el mismo resultado con la misma implementación:

```bash
curl -s localhost:8787/v1/explain -H 'content-type: application/json' --data-binary @- <<'JSON'
{"url":"https://example.net/"}
JSON
```

---

## Etapa A — sin datos nuevos

### A1. Carácter invisible en el nombre del sitio

Pega en Explain URL una URL con un `ZERO WIDTH SPACE` dentro del host. Para generarla sin pelearse
con el portapapeles:

```bash
node -e 'process.stdout.write("https://exam\u200Bple.net/acceso\n")'
```

**Debe salir**: la señal `invisible-char`, con gravedad de precaución, nombrando `U+200B` y diciendo
que el navegador lo quita y que el sitio real es `example.net`.

**No debe salir**: ninguna señal de homógrafo ni de mezcla de alfabetos. Y el host que se muestra es
`example.net`, no el de la entrada.

Repetir con `U+00AD` (guion suave). Con un tabulador **en la ruta** (`https://example.net/acc⇥eso`)
debe salir el aviso de URL Parser que ya existe (`parse.warning.control-chars`) y **no** la señal
nueva. Dentro del host, el tabulador parte la entrada en dos URLs (`input.multiple-urls`), como
cualquier espacio.

### A2. Carácter que impide analizar la URL

```bash
node -e 'process.stdout.write("https://example\u202E.net/a\n")'
```

**Debe salir**: el error `url.invalid-char` nombrando `U+202E`, no un `url.invalid` genérico y no una
señal. Es una URL que ningún navegador abre.

### A3. Barra invertida en la autoridad

```text
https://example.net\@banco.es/acceso
```

**Debe salir**: la señal `backslash` **y** el aviso `parse.warning.backslash` que ya existe. El sitio
real que se nombra es `example.net`, y la ruta que se muestra es `/@banco.es/acceso`.

### A4. URL anidada en el fragmento

```text
https://example.com/visor#https://example.net/phish
```

**Debe salir**: la señal `nested-url-fragment`, informativa, con el destino anidado y el texto que
dice que el fragmento no se envía al servidor.

**Comprobación cruzada**: con la URL anidada en un parámetro
(`https://example.com/r?u=https://example.net/`) debe seguir saliendo `nested-url`, la de siempre, sin
duplicarse con la nueva.

### A5. Smart Check sigue siendo rápido

```bash
pnpm size
pnpm test:e2e
```

La página de inicio y `/check` dentro de su presupuesto, y la prueba de los 100 ms de la fase 1
(011 SC-001) sigue pasando con las señales nuevas activas.

---

## Etapa B — con las dos listas del catálogo

### B1. Separador que IDNA convierte en punto

```bash
node -e 'process.stdout.write("https://google。com/a\n")'
```

**Debe salir**: `unicode-separator-mapped`, informativa, diciendo que `U+3002` se lee como `.` y que
**la URL va al sitio que parece**, `google.com`.

### B2. Separador que no separa

```bash
node -e 'process.stdout.write("https://banco.es∕acceso\n")'
```

**Debe salir**: `unicode-separator-absorbed`, con precaución, diciendo que `U+2215` no es una barra y
que el dominio real es `banco.xn--esacceso-zf7d`.

### B3. La lista coincide con el analizador

```bash
pnpm vitest run packages/core/tests/unit/explain/parser-contract.test.ts
pnpm vitest run packages/rules
```

Para cada entrada de `unicode-separators.json`, el analizador hace lo que declara su `effect`. Es la
prueba que protege de un cambio de UTS46 en una versión nueva de Node.

### B4. Esquema de aplicación

```text
ms-msdt:/id PCWDiagnostic /skip force
mailto:alguien@example.com
```

**Debe salir**: en el primero, `app-scheme`, con precaución, diciendo qué programa abre. En el
segundo, **ninguna señal**: es un enlace legítimo y corriente.

### B5. Plataforma donde publica cualquiera

```text
https://docs.google.com/forms/d/e/1FAIpQL.../viewform
```

**Debe salir**: `shared-platform`, informativa, nombrando la plataforma y diciendo que **la
plataforma no es la sospechosa**, sino que no responde de lo que publican terceros.

**Comprobación cruzada**: en Smart Check esta señal no cambia el nivel, y el papel que la lista ya
tiene al atenuar un hallazgo de reputación (`listed-domain-shared`) sigue funcionando igual. Y
`https://accounts.google.com/signin` o `https://www.google.com/search?q=x` **no** la dan: no son
páginas de terceros (spec FR-024, corregido el 2026-12-13).

### B6. Versión del catálogo

```bash
pnpm vitest run packages/rules
```

Catálogo en la MINOR siguiente a la de la etapa A (1.10.0 si nada entra antes), `catalog.lock.json` al día, esquemas válidos, identificadores únicos, y cada señal
del núcleo con su decisión de nivel tomada: fila en `levels.json` o exención con su motivo.

---

## Etapa C — las tres interpretaciones

### C1. Destino codificado

```text
https://example.com/r?u=aHR0cHM6Ly9leGFtcGxlLm5ldC9waGlzaA==
https://example.com/go?to=//example.net/
https://example.com/x?id=aGVsbG8gd29ybGQ=
```

**Debe salir**: `encoded-destination` en los dos primeros, con el destino decodificado. En el
tercero, **nada**: decodifica a texto que no es una URL absoluta válida.

### C2. Formas de carga

```text
https://example.net/d?f=..%2f..%2fetc%2fpasswd      → payload-traversal
https://example.net/r?next=%0d%0aSet-Cookie:%20x=y  → payload-crlf
https://example.net/api?rol=usuario&rol=admin       → payload-repeated-param
https://example.net/p?url=http://169.254.169.254/   → payload-internal-target
https://example.net/p?url=http://127.0.0.1.nip.io/  → NADA, y es correcto
```

Las cuatro son informativas, recomiendan URL Parser para ver la cadena decodificada y **no** dicen
que exista una vulnerabilidad. El último caso no se detecta a propósito: haría falta DNS, que el
núcleo no tiene ([research R6](./research.md)), y el texto de la señal no promete lo contrario.

### C3. Token o dato personal aparente

```text
https://example.com/r?t=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMiJ9.abc   → secret-jwt
https://example.com/boletin?correo=alguien%40example.com            → secret-email
https://example.com/x?s=f4c1b8e2a97d6035e1b4c82af70d9165            → secret-token
https://example.com/p/9780306406157                                 → NADA (ISBN, poca entropía)
```

**Debe comprobarse además**: la evidencia que se muestra está recortada, no hay ningún texto copiable
con el valor completo, y nada de esto aparece en ningún registro.

### C4. Falsos positivos medidos antes de decidir

```bash
pnpm vitest run apps/api/tests/unit/explain-legit.test.ts
```

Sobre las ≥ 200 URLs legítimas de `fixtures/explain/legit.json`, la tasa de falsos positivos de las
tres señales queda registrada. **Hasta tener ese número, el umbral de entropía no se fija y ninguna
señal de la etapa C entra en la tabla de niveles** (SC-005).

---

## Todas las puertas

```bash
pnpm lint
pnpm typecheck
pnpm boundaries
pnpm test
pnpm test:e2e
pnpm build
pnpm size
pnpm lhci
```

Ninguna etapa se integra con una de ellas en rojo. Y tras cada etapa, `docs/compendio-ataques-url.md`
al día con lo que ha pasado a estar cubierto (FR-007).
