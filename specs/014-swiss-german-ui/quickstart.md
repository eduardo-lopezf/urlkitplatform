# Quickstart: comprobar el alemán estándar suizo en la web

Guía de validación de la 014. Los detalles de lo que se comprueba están en
[contracts/ui-language.md](./contracts/ui-language.md) y [data-model.md](./data-model.md).

## Requisitos

- Node ≥ 24 y pnpm 10, con `pnpm install` hecho.
- Para los e2e con el Chrome instalado: `PW_CHANNEL=chrome`.
- Para el escenario de la cuenta: `docker compose up -d` (Mailpit) y `pnpm dev`.

## 1. Puertas de calidad

```bash
pnpm lint && pnpm typecheck && pnpm boundaries && pnpm test
```

Esperado: todo en verde. En `packages/i18n` pasan la paridad de los tres catálogos, las palabras
prohibidas en alemán y la ausencia de «ß».

## 2. Presupuesto de JavaScript

```bash
pnpm build && pnpm size
```

Esperado: **todas** las páginas, también las `/de/`, por debajo de 150 KB, y unos 30 KB por debajo de
lo de hoy (la portada `/es/` estaba en 149,1 KB). Ningún fichero de `apps/web/dist/_astro/*.js`
contiene un texto de los catálogos:

```bash
grep -l "Es un nombre de uso espec" apps/web/dist/_astro/*.js
```

Esperado: ninguna salida.

## 3. Raíz, selector y accesibilidad (e2e)

```bash
PW_CHANNEL=chrome pnpm test:e2e
```

Esperado, además de lo que ya existe:

- `de-DE`, `de-CH`, `de-AT` y `gsw` llevan a `/de/`; `es-MX` y `es` a `/es/`; `fr-FR`, `pt-BR` y sin
  JavaScript, a `/en/`.
- Cada página `/de/` pasa axe AA y cabe en 320 px.
- Ninguna página `/de/` muestra un texto de interfaz en español ni en inglés.
- Desde `/es/clean#u=…`, la bandera de Suiza lleva a `/de/clean#u=…` con la misma entrada.

## 4. A mano, en el navegador

1. `pnpm dev` y abrir `http://localhost:4321/de/`.
2. Pasar el ratón por cada bandera: «Schwiizerdütsch», «English» y «Español».
3. Con el teclado (Tab), llegar a las banderas: el foco se ve y el lector de pantalla (VoiceOver,
   ⌘F5) dice el nombre del idioma y que la actual es la página actual.
4. En `/de/account`, con una cuenta de prueba: las fechas y los importes salen en formato suizo
   (`1’234.50`, `13.12.2026`).
5. Pedir el código de acceso desde `/de/account/sign-in`. El correo que llega a Mailpit
   (`http://localhost:8025`) está en inglés y su enlace lleva a `/en/account`. Es lo esperado
   (FR-021, FR-022).
6. Smart Check en `/de/check` con un enlace de prueba: ningún texto dice que el enlace sea seguro.

## 5. Antes de publicar

- La revisión de la traducción está en `validation/translation-review.md`, sin correcciones
  pendientes en Smart Check, Security Analysis y URL Reputation (FR-032, SC-007).
- El origen y la construcción de las tres banderas están en `validation/flags.md`.
- El recordatorio de la revisión legal de la cruz suiza está hecho
  ([research R4](./research.md)).
