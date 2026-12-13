# Contrato: datos del catálogo

## `packages/rules/data/inspect/challenges.json` (nuevo)

Marcas con las que un proveedor identifica sus respuestas de verificación anti-robots
([research R2, R3](../research.md)). Añadir una marca es MINOR; quitarla o cambiar su `id`, MAJOR.

```json
{
  "source": "Páginas de verificación anti-robots (013 FR-020–FR-023, research R2): un proveedor entra si documenta una cabecera de respuesta que marca sus verificaciones y se ha comprobado contra una respuesta real. Nunca por el HTML ni por un widget dentro de una página.",
  "reviewed": "AAAA-MM-DD",
  "markers": [
    {
      "id": "challenge.cloudflare",
      "provider": "Cloudflare",
      "header": "cf-mitigated",
      "values": ["challenge"],
      "source": "https://developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/detect-response",
      "verified": "AAAA-MM-DD"
    },
    {
      "id": "challenge.aws-waf",
      "provider": "AWS WAF",
      "header": "x-amzn-waf-action",
      "values": ["challenge", "captcha"],
      "source": "https://docs.aws.amazon.com/waf/latest/developerguide/waf-captcha-and-challenge-actions.html",
      "verified": "AAAA-MM-DD"
    }
  ]
}
```

`verified` admite `null` mientras la marca no se ha comprobado contra una respuesta real (T030); el
catálogo no se publica con `null`.

La entrada de AWS WAF solo entra si se ha capturado una respuesta real (R3); si no, el fichero sale
con Cloudflare solo y el motivo queda en `validation/challenges.md`.

**Reglas que comprueba `packages/rules/tests/challenges.test.ts`**:

- `id` único y con la forma `challenge.<slug>`.
- `header` en minúsculas y sin espacios; `values` no vacío.
- `source` es una URL `https`; `verified` es una fecha ISO o `null` hasta T030.
- El esquema de `criteria.schema.json` rechaza cualquier otro campo, como hacen los demás ficheros.

**Cómo llega al núcleo**: `build/compile.ts` lo compila como `challenges` y entra en
`RuleCatalog.challenges`, inyectado como el resto (regla 2 del proyecto: el núcleo no importa
`packages/rules`).

## `packages/rules/data/check/levels.json` (dos filas nuevas)

```json
{ "id": "chain-challenge", "when": { "chain": "challenge" }, "effect": "incomplete", "item": "destination", "tool": "inspect", "phase": 2 }
{ "id": "chain-computed-redirect", "when": { "chain": "computed-redirect" }, "effect": "incomplete", "item": "destination", "tool": "inspect", "phase": 2 }
```

Junto a las de `chain-timeout`, `chain-network` y `chain-unresolvable`, que tienen el mismo efecto.
