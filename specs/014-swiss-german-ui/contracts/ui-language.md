# Contrato de interfaz: idioma de la web

Esta feature no cambia el contrato `/v1` (`packages/contracts/openapi.json`, versión sin cambios):
`?lang` y los cuerpos con `lang` siguen admitiendo `es` y `en`. Lo que sí es contrato, porque lo ven
personas, buscadores y enlaces compartidos, es lo siguiente.

## Rutas

| Ruta | Idioma | Notas |
|---|---|---|
| `/` | — | Redirige según el primer idioma preferido del navegador (tabla siguiente). Sin JavaScript, `/en/` a los 2 s |
| `/es/…` | Español | Sin cambios |
| `/en/…` | Inglés | Sin cambios |
| `/de/…` | Alemán estándar suizo | **Nuevo**, con las mismas páginas que `/es/` y `/en/` |
| cualquier otra | — | 404 trilingüe |

Un enlace compartido (`/de/clean#u=…`) sigue valiendo para siempre: el prefijo `/de/` es tan estable
como `/es/` y `/en/`.

## Elección en la raíz

Se mira **solo** el primer idioma preferido (`navigator.languages[0]`, o `navigator.language`), en
minúsculas y con `_` convertido en `-`.

| Empieza por | Destino |
|---|---|
| `de` o `gsw` | `/de/` |
| `es` | `/es/` |
| cualquier otro, o ninguno | `/en/` |

Se conserva el fragmento (`location.hash`), como hoy.

## Cabecera de cada página

- `<html lang>` tiene el valor de `LOCALE[lang]`: `es`, `en` o `de-CH`.
- Hay cuatro `<link rel="alternate" hreflang="…" href="…">` a la misma página: uno por idioma, el
  propio incluido, y `x-default`, que va a la versión en inglés. Su `href` es absoluto y termina en
  barra. *(Enmendado el 2026-12-21, 001/T115: eran dos, relativos y sin la propia página.)*

## Selector de idioma

```html
<nav class="langs" aria-label="{ui.lang.label}">
  <a href="/de/{page}/" hreflang="de-CH" lang="de-CH" title="Schwiizerdütsch" data-keep-fragment
     [aria-current="page" si lang = de]>
    <img src="/flags/ch.svg" width="18" height="18" alt="Schwiizerdütsch">
  </a>
  <a href="/en/{page}/" hreflang="en" lang="en" title="English" data-keep-fragment …>
    <img src="/flags/gb.svg" width="36" height="18" alt="English">
  </a>
  <a href="/es/{page}/" hreflang="es" lang="es" title="Español" data-keep-fragment …>
    <img src="/flags/mx.svg" width="32" height="18" alt="Español">
  </a>
</nav>
```

La estructura es orientativa. Lo que es contrato es esto:

- los tres enlaces, en ese orden;
- su `href`, que se calcula como el del botón actual, con `page`;
- su nombre accesible, que es igual al `title`;
- `aria-current="page"` en el idioma actual;
- que funcione sin JavaScript.

## Idioma que la web envía a la API

| Página | Valor de `lang` enviado |
|---|---|
| `/es/…` | `es` |
| `/en/…` | `en` |
| `/de/…` | `en` |

Se aplica al correo de acceso, al correo de cambio de dirección, a Checkout y Customer Portal y al
informe del historial.
