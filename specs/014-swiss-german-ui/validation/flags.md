# Banderas del selector (014/T014–T016)

Generadas a mano el 2026-12-13, sin descargar nada, por decisión de la persona: «deberán ser pequeñas».
Están en `apps/web/public/flags/` y se muestran a 18 px de alto con su proporción real.

| Fichero | Bytes | Proporción | Construcción |
|---|---|---|---|
| `ch.svg` | 187 | 2:3 | Campo rojo `#FF0000`, el valor para pantallas que publica la Confederación. Cruz blanca centrada de brazos 6/32 de ancho y 20/32 de punta a punta (brazos 1/6 más largos que anchos), en un campo de 48 × 32: la proporción de la bandera suiza de navegación. Era cuadrada hasta el 2026-12-15, cuando la persona pidió que fuera rectangular como las otras dos |
| `gb.svg` | 551 | 1:2 | Union Flag en `viewBox 0 0 60 30`. Azul `#012169`, rojo `#C8102E`. San Andrés en blanco de 6; San Patricio en rojo de 4, en contracambio, con un recorte de cuatro triángulos; San Jorge en blanco de 10 con rojo de 6. Es la construcción geométrica de la especificación de 1:2 |
| `mx.svg` | 621 | 4:7 | Tres franjas verticales: verde `#006847`, blanco y rojo `#CE1126`. Escudo **simplificado**: águila, nopal y corona de ramas en unas pocas formas |

Ninguna lleva `<script>`, estilos ni referencias externas. El nombre accesible lo da el `alt` del
`<img>` (FR-012).

**Comprobación visual** (2026-12-13, Chrome): a 180 px y a 18 px de alto, sobre los fondos claro y
oscuro. En la Union Flag, la franja blanca ancha de San Andrés queda arriba en la mitad del asta y
abajo en la del vuelo, como en la bandera real.

## Pendiente antes de publicar (T041)

- **Cruz suiza**: entra en la revisión legal que ya estaba pendiente por el logotipo
  (*Wappenschutzgesetz*).
- **Escudo de México**: la Ley sobre el Escudo, la Bandera y el Himno Nacionales pide reproducirlo
  conforme al modelo oficial, y aquí está simplificado.
  - A 18 px no se distinguen, pero la revisión debe decir si vale.
  - Si no vale, se sustituye por un PNG de 64 × 36 px sacado del modelo oficial (el SVG de Wikimedia
    Commons pesa 117 KB; el PNG resultante, 1–2 KB). Solo cambia el fichero y su referencia en
    `Base.astro`.

**Recordatorio (T041)**: hecho el 2026-12-13, antes de publicar. La 014 salió ese mismo día
(`production` en `5c3f378`), con la revisión legal sin hacer.

**Decisión de la persona, 2026-12-15**: mantener la 014 publicada y hacer la revisión legal de las dos
banderas con la web en línea. Si la revisión no las admite, se cambian los ficheros y se publica la
corrección.
