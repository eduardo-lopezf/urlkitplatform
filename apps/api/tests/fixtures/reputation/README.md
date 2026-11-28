# Listas de prueba de reputación (010)

Ninguna es un dato real: todos los hosts están bajo dominios reservados por la RFC 2606
(`example.com`, `example.net`, `example.org`), y la única dirección (`203.0.113.7`) es de documentación
(RFC 5737).

| Fichero                  | Formato          | Para qué                                                                                                                 |
| ------------------------ | ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `fixture-urls.txt`       | `url-lines`      | Coincidencias por URL: IDN, puerto no predeterminado, consulta, fragmento y mayúsculas                                   |
| `fixture-domains.txt`    | `domain-lines`   | Coincidencias por dominio y por IP (`matchesIp: true`)                                                                   |
| `fixture-broken.txt`     | `url-lines`      | Más de la mitad de las líneas no se pueden analizar: la instantánea se rechaza                                           |
| `fixture-empty.txt`      | `url-lines`      | Sin entradas: la instantánea se rechaza                                                                                  |
| `fixture-tweetfeed.json` | `tweetfeed-json` | Categoría por etiqueta, entrada sin etiqueta, URL repetida, entrada que no es `url` y un bloque `external` que se ignora |
| `sources.json`           | —                | Declara las cinco fuentes de prueba para `REPUTATION_SNAPSHOT_DIR`                                                       |

Con `REPUTATION_SNAPSHOT_DIR=apps/api/tests/fixtures/reputation`, las fuentes salen de `sources.json` y
no del catálogo. Cada fichero se lee de este directorio por el último segmento de su URL. Solo fuera de
producción (research R8).
