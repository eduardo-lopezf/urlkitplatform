# Leer un informe (008, SC-007)

**Estado**: protocolo preparado y ensayado sin participantes (2026-11-27). Pendiente de ejecutar
con personas.

**Criterio** (spec, SC-007): al menos 9 de cada 10 participantes sin perfil técnico, ante el
documento de un informe de 20 entradas, dicen en menos de 1 minuto y sin ayuda cuántas entradas
tienen hallazgos de gravedad alta y cuál es una de ellas.

Las pruebas automáticas comprueban que el resumen cuadra con las filas y que el documento pasa axe
(`apps/api/tests/unit/presentation/report-html.test.ts`, `apps/web/tests/e2e/history-report.spec.ts`).
Lo que se mide aquí es lo que no miden: que alguien que no programa encuentre la cifra en el resumen
y sepa localizar una de esas entradas en la tabla. Va con el **grupo A** de
[`session-day.md`](../../002-v2-network-analysis/validation/session-day.md), después de la prueba del
historial de la 007: son las mismas diez personas y ya han usado Security Analysis.

## Protocolo

- **Participantes**: las 10 personas del grupo A, 5 en español y 5 en inglés, cada una con su
  dispositivo de la sesión (móvil o portátil, alternando).
- **Material**: el documento del informe, en el idioma de la persona, abierto en el navegador desde
  el fichero (ver «Preparación»). Es el mismo para todas: no depende de la cuenta de la persona.
- **Lo único que se dice de palabra**: «Esto es un informe con 20 enlaces que alguien analizó.
  ¿Cuántos tienen algún problema de gravedad alta? Dime uno.» En inglés: «This is a report of 20
  links someone analyzed. How many have a high-severity problem? Tell me one.» No se dice dónde
  está el resumen ni cómo se llama la columna.
- **Medida**: tiempo desde que la persona ve el documento hasta que da las dos respuestas.
- **Respuesta correcta**: la cifra que el script de preparación escribe al generar el informe, y
  cualquiera de las URLs cuyas filas tienen «Gravedad alta» mayor que 0.
- **Registro**: tiempo, si encontró la cifra en el resumen o contando filas, si se desplazó y
  cuánto, dónde dudó y comentarios literales. En el móvil, si la tabla se lee sin desplazarse en
  horizontal.
- **Éxito**: al menos 9 de las 10 personas aciertan las dos cosas en menos de 1 minuto. Si no, se
  anota la causa y se corrige el documento antes de abrir los informes al público.

## Preparación

Una vez, antes del día de sesiones (no por participante). La API del perfil `selfhosted` con el
código de la 008 y `SMTP_URL` hacia Mailpit (en esta máquina, `POSTGRES_PORT=5433`):

```bash
POSTGRES_PORT=5433 SMTP_URL=smtp://mailpit:1025 docker compose --profile selfhosted up -d --build api batch-worker
```

Genera los dos documentos con dos direcciones de prueba (el nombre del fichero decide el idioma):

```bash
node apps/api/scripts/seed-history.ts --email informe-es@ejemplo.test --report informe.es.html
```

```bash
node apps/api/scripts/seed-history.ts --email informe-en@ejemplo.test --report informe.en.html
```

El script entra por la API y Mailpit, crea una clave de la cuenta (Security Analysis sin clave
admite 10 por hora), analiza con ella 20 sitios (sitios corrientes y los de prueba de `badssl.com`,
que tienen certificados caducados, autofirmados o de otro host), guarda los 20 resultados en el
historial, descarga el informe y escribe en la terminal cuántas entradas tienen algún hallazgo de
gravedad alta: **anótalo**, es la respuesta correcta. Como los sitios son reales, la cifra puede
cambiar de un día a otro; por eso se genera una vez y se usa el mismo fichero con todas las
personas.

Copia los dos ficheros al dispositivo de la sesión. Después, borra las dos cuentas:

```bash
docker compose exec -T api node apps/api/src/admin/cli.ts account delete informe-es@ejemplo.test
```

```bash
docker compose exec -T api node apps/api/src/admin/cli.ts account delete informe-en@ejemplo.test
```

**Límites**: cada generación usa 20 análisis con la clave (30 por hora en el plan de prueba), 20
guardados (60 por hora) y 2 informes (30 por hora).

## Ensayo previo sin participantes (2026-11-27)

Comprueba que el material funciona, no la usabilidad. Contra la API del perfil `selfhosted` en el
8787, reconstruida con el código de la 008:

1. `seed-history.ts --email ensayo-008@ejemplo.test --report …/ensayo-008.es.html` guardó las 20
   entradas en 25 s, escribió el documento (14,8 KB) y dijo «con algún hallazgo de gravedad alta: 4».
2. El resumen de Security Analysis del documento dice «Con al menos un hallazgo de gravedad alta: 4»,
   la misma cifra, y la tabla tiene una fila por sitio con «Gravedad alta» en su resultado.
3. Con la sesión de esa cuenta en la web de desarrollo, «Descargar informe» en la página del historial
   pidió `GET /v1/account/history/report?format=html&lang=es` a la API real (preflight CORS 204,
   respuesta 200).
4. Los registros de la API de esos minutos solo tienen `report.generated` y ninguna URL.

Queda por ver lo que solo enseñan las personas: si van al resumen o cuentan filas, y si en el móvil
la tabla de 20 entradas se recorre bien.

## Resultados

| Participante | Idioma | Dispositivo | Tiempo | Cifra | Entrada nombrada | Cómo la encontró | Comentarios | Éxito |
|---|---|---|---|---|---|---|---|---|
| — | — | — | — | — | — | — | — | Pendiente |
