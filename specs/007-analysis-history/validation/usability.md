# Encontrar y volver a abrir un análisis guardado (007, SC-007)

**Estado**: protocolo preparado y ensayado sin participantes (2026-11-26). Pendiente de ejecutar
con personas.

**Criterio** (spec, SC-007): al menos 9 de cada 10 participantes encuentran un análisis guardado
entre al menos 20 entradas y lo vuelven a abrir en menos de 1 minuto, sin ayuda.

Las pruebas automáticas ya comprueban que la lista, los filtros y la entrada funcionan
(`apps/web/tests/e2e/history.spec.ts`). Lo que se mide aquí es lo que no miden: que alguien sin
perfil técnico reconozca la entrada que busca entre muchas parecidas y sepa abrirla. Por eso va con
el **grupo A** de [`session-day.md`](../../002-v2-network-analysis/validation/session-day.md), al
final de su sesión, después de Explain URL y Security Analysis: son las mismas diez personas, y
tienen recién visto lo que es un enlace y un dominio.

## Protocolo

- **Participantes**: las 10 personas del grupo A, sin perfil técnico, 5 en español y 5 en inglés.
  Cada una usa su dispositivo de la sesión (móvil o portátil, alternando).
- **Material**, preparado por quien modera (ver «Preparación»): el navegador ya abierto en la
  página del historial, `/<idioma>/account/history`, con una cuenta de prueba que tiene **24
  entradas**. La persona no crea la cuenta ni guarda nada: lo que se mide es encontrar.
- **Lo único que se dice de palabra**: «Esta es la lista de análisis que alguien ha guardado. Hace
  unos días guardó la explicación de un enlace de una tienda que le llegó en un boletín. Ábrela.»
  En inglés: «This is the list of analyses someone saved. A few days ago they saved the explanation
  of a link from a shop that came in a newsletter. Open it.» No se dice el dominio ni la
  herramienta por su nombre, ni que hay filtros.
- **Medida**: tiempo desde que la persona ve la página hasta que tiene abierta la entrada correcta
  (la de `tienda-ejemplo.example`, con «Sitio real» a la vista). Abrir otra entrada y volver no para
  el reloj.
- **Registro**: tiempo, si encontró la entrada desplazándose por la lista o con los filtros (y cuál),
  cuántas entradas abrió por error, dónde dudó y comentarios literales. En especial:
  - si reconoció la entrada por la URL, por el dominio de la etiqueta o por el nombre de la
    herramienta;
  - si entendió que hay que pulsar el nombre de la herramienta para abrirla;
  - en el móvil, si tuvo que desplazarse más allá de la primera pantalla.
- **Éxito**: al menos 9 de las 10 personas lo consiguen en menos de 1 minuto. Si no, se anota la
  causa y se corrige la página antes de abrir el historial al público.

## Preparación

La API del perfil `selfhosted` con el código de la 007 y `SMTP_URL` hacia Mailpit (en esta
máquina, `POSTGRES_PORT=5433`), y la web de desarrollo:

```bash
POSTGRES_PORT=5433 SMTP_URL=smtp://mailpit:1025 docker compose --profile selfhosted up -d --build api batch-worker
```

```bash
pnpm --filter @urlkit/web dev
```

**Antes de cada participante**, siembra un historial nuevo con una dirección de prueba propia
(`a1@ejemplo.test`, `a2@…`). El script entra por la API, lee el código en Mailpit, ejecuta cada
herramienta por su endpoint y guarda los 24 resultados como lo haría la web; al final escribe el
token de la sesión:

```bash
node apps/api/scripts/seed-history.ts --email a1@ejemplo.test
```

Son 12 Smart Cleaner, 7 Explain URL y 5 URL Parser de sitios corrientes, con la entrada que hay que
encontrar (Explain URL de `https://tienda-ejemplo.example/oferta?utm_source=boletin&ref=42`) en la
posición 15, ni la primera ni la última. Todas se guardan en el mismo minuto, así que la fecha no
delata cuál es.

En el navegador de la sesión, abre la web, guarda el token en la consola del navegador con
`localStorage.setItem('urlkit.account.session', '<token>')` y abre `/es/account/history` (o
`/en/…`). Sin token, la página manda a entrar.

**Después de cada participante**, borra la cuenta, que se lleva su historial:

```bash
docker compose exec -T api node apps/api/src/admin/cli.ts account delete a1@ejemplo.test
```

Y borra los datos del sitio en el navegador (o usa una ventana privada nueva) antes del siguiente.

**Límites**: cada siembra usa 24 peticiones a herramientas locales (600 por hora sin clave) y 24
guardados (60 por hora con el plan de prueba). Diez siembras en una mañana caben de sobra; el
acceso, 10 por hora por visitante, obliga a no sembrar más de diez cuentas en una misma hora.

## Ensayo previo sin participantes (2026-11-26)

Comprueba que el material funciona, no la usabilidad. Contra la API del perfil `selfhosted` en el
8787, reconstruida con el código de la 007 (migración `0004-history` aplicada al arrancar), y la web
de `pnpm --filter @urlkit/web dev` en el 4321:

1. `seed-history.ts --email ensayo-007@ejemplo.test` guardó las 24 entradas y escribió el token.
2. Con el token en `localStorage`, `/es/account/history` muestra «24 de 1000 entradas», los filtros
   y la lista, de la más reciente a la más antigua.
3. Escribir `https://tienda-ejemplo.example/x` en «Dominio» y pulsar Intro deja una sola entrada, la
   buscada; pulsar «Explain URL» la abre con «Sitio real: tienda-ejemplo.example», la entrada y la
   versión del catálogo (1.3.0).
4. El registro de la API de esos minutos tiene 24 `history.saved` y 24 `tool.run`, y ninguna URL,
   dominio ni dirección de correo.

Queda por ver lo que solo enseñan las personas: si alguien sin perfil técnico usa el filtro o se
desplaza por la lista, y si en el móvil la entrada buscada queda demasiado abajo.

## Resultados

| Participante | Idioma | Dispositivo | Tiempo | Cómo la encontró | Entradas abiertas por error | Comentarios | Éxito |
|---|---|---|---|---|---|---|---|
| — | — | — | — | — | — | — | Pendiente |
