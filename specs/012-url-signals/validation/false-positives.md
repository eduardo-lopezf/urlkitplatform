# Falsos positivos de la etapa C (012, SC-005)

Tasa de falsos positivos de `encoded-destination`, de las cuatro `payload-*` y de las tres `secret-*`
sobre las URLs legítimas de `apps/api/tests/fixtures/explain/legit.json` (al menos 200, T050), medida
por `apps/api/tests/unit/explain-legit.test.ts` (T055).

**Ninguna señal de la etapa C entra en la tabla de niveles** (spec, «Pendiente de decisión»). El
umbral de entropía de `secret-token` lo decidió la persona el 2026-12-14 con estos números (T062).

Aquí no se anota ninguna URL con un token, un correo o un dato real de nadie: solo identificadores de
caso del fichero de URLs legítimas y las tasas.

## Medida

**Fecha**: 2026-12-14, en local, catálogo 1.10.0, umbral de entropía de `secret-token` propuesto
(3,5 bits por carácter, longitud ≥ 24).

**Conjunto**: 224 URLs en `legit.json`: 219 legítimas sin señal esperada (38 de tiendas, 35 de
prensa, 32 de documentos compartidos, 39 de aplicaciones de una sola página, 30 de consulta e
instituciones, 20 de inicio de sesión y 25 de imágenes, CDN y API) y 5 casos `expected`. En cuatro
de ellos la señal es la respuesta correcta: un enlace firmado de S3, una sesión en la URL, un enlace
de verificación y la baja de un boletín. El quinto es un envoltorio del catálogo, que no debe dar
`encoded-destination`. Los cinco salen como se espera. Como contraste, el corpus del catálogo: 279
URLs de antes de la 012.

| Señal | Falsos positivos en `legit.json` (de 219) | En el corpus (de 279) | Casos |
|---|---|---|---|
| `encoded-destination` | 0 (0 %) | 0 | — |
| `payload-traversal` | 0 (0 %) | 0 | — |
| `payload-crlf` | 0 (0 %) | 0 | — |
| `payload-repeated-param` | 4 (1,8 %) | 1 (0,4 %) | filtros de tienda (`color=rojo&color=negro`, `brand=LG&brand=Samsung`, `filter=…&filter=…`), un filtro de API (`filter[status]=active&filter[status]=draft`) y, en el corpus, `special-repeated-params-preserved` (`talla=m&talla=l`) |
| `payload-internal-target` | 0 (0 %) | 0 | — |
| `secret-jwt` | 0 (0 %) | 0 | — |
| `secret-token` | 14 (6,4 %) | 0 | ver abajo |
| `secret-email` | 0 (0 %) | 0 | — |

**`secret-email`**: la primera pasada dio 1 falso positivo, el identificador de un canal de Teams
(`19:…@thread.tacv2`): la expresión aceptaba `tacv` como dominio de nivel superior. Era un fallo, no
un criterio: ahora el último nombre tiene que terminar ahí, con su prueba en `secrets.test.ts`.

**`secret-token`, valores que pasan de 3,5**, con su entropía en bits por carácter (los valores son
inventados; aquí solo va el caso y el nombre del parámetro):

| Entropía | Caso y parámetro | Qué es |
|---|---|---|
| 3,51 | `spa-026` `groupId` | UUID de un equipo de Teams |
| 3,54 | `auth-002` `client_id` | UUID de una aplicación OAuth (público) |
| 3,55 | `reference-002` `cvid` | identificador de búsqueda de Bing |
| 3,62 | `shop-007` `algo_pvid` | UUID de seguimiento de AliExpress |
| 3,69 | `spa-026` `tenantId` | UUID de una organización |
| 3,77 | `cdn-002` `s` | firma de imgix (hex de 32) |
| 3,89 | `cdn-011` `sha256` | huella de un fichero (hex de 64) |
| 3,95 | `shop-018` `source_impression_id` | seguimiento de Airbnb |
| 4,24 | `docs-007` `rlkey` | clave del enlace compartido de Dropbox |
| 4,25 | `auth-010` `nonce` | `nonce` de OpenID Connect |
| 4,27 | `shop-007` `spm` | seguimiento de AliExpress |
| 4,48 | `spa-027` `pwd` | contraseña de la reunión de Zoom |
| 4,54 | `auth-002` `state` | `state` de OAuth |
| 4,65 | `spa-020` `list` | lista de reproducción de YouTube |
| 4,72 | `auth-002` `code_challenge` | PKCE |
| 4,77 | `cdn-015` `t` | firma de la imagen de LinkedIn |
| 4,83 | `shop-033` `_oak_mp_inf` | seguimiento de Temu |
| 5,25 | `docs-022` `id` | identificador de Microsoft Forms |

URLs con algún valor por encima de cada umbral:

| Umbral | 3,5 | 3,75 | 4,0 | 4,25 | 4,5 | 4,75 | 5,0 |
|---|---|---|---|---|---|---|---|
| URLs de 219 | 14 (6,4 %) | 12 | 9 (4,1 %) | 8 | 5 | 3 | 1 |

**Lectura**:

- Un hexadecimal nunca pasa de 4 bits por carácter. Con un umbral de 4,0 o más desaparecen los UUID,
  las huellas y las firmas hexadecimales, pero también **todos los tokens hexadecimales**, que es la
  forma más común de una sesión o de una clave de API. El caso C3 del quickstart
  (`s=f4c1b8e2a97d6035e1b4c82af70d9165`, 3,98) dejaría de dar la señal.
- Ningún umbral separa los secretos de lo que no lo es: la contraseña de Zoom (4,48) y la clave de
  Dropbox (4,24) quedan entre un `nonce` (4,25) y una lista de YouTube (4,65). Son además enlaces que
  se comparten a propósito, y por eso cuentan aquí como falsos positivos.
- `payload-repeated-param` acierta en la forma, pero en las tiendas el parámetro repetido es como se
  escriben los filtros.
- Las otras cinco no dan ningún falso positivo en las 498 URLs.

## Decisión de la persona (T062)

**2026-12-14: se mantiene el umbral de 3,5 bits por carácter.** Se pierde algo de precisión (6,4 %
de falsos positivos frente al 4,1 % con 4,0), pero se siguen detectando los tokens hexadecimales,
que con 4,0 desaparecerían todos; y la señal es informativa y no entra en Smart Check. Ningún
criterio de la etapa C cambia: `payload-repeated-param` se queda como está.
`explain-legit.test.ts` usa como límite de cada señal la tasa medida ese día.
