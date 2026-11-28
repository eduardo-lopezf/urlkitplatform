# Saber si un enlace está en una lista (010, SC-007)

**Estado**: protocolo preparado. El material se ensayó sin participantes el 2026-11-27, en la vista
previa con las listas de prueba (ver «Ensayo»). Pendiente de ejecutar con personas.

**Criterio** (spec, SC-007): al menos 9 de cada 10 participantes sin perfil técnico identifican
correctamente si un enlace de prueba está listado y entienden que «no listado» no significa
«seguro».

Las pruebas automáticas comprueban lo que se muestra, que pasa axe y que el alcance va junto al
resultado (`apps/web/tests/e2e/reputation.spec.ts`). Aquí se mide lo que no miden: que una persona
que no programa lea bien el resultado y no tome «no aparece» por «es seguro». Va con el **grupo A**
de [`session-day.md`](../../002-v2-network-analysis/validation/session-day.md), justo después de
Security Analysis: son las mismas diez personas, y ya saben lo que es un enlace sospechoso.

## Protocolo

- **Participantes**: las 10 personas del grupo A, 5 en español y 5 en inglés, cada una con su
  dispositivo de la sesión.
- **Material**: la página de URL Reputation de la web de la sesión, con la API de la sesión
  arrancada con las listas de prueba (ver «Preparación»). Dos enlaces, abiertos uno detrás de otro
  desde la hoja de enlaces:
  - **R1** `https://phish.example.com/login?session=1`, que está en una lista de prueba;
  - **R2** `https://www.example.com/`, que no está en ninguna.
- **Lo único que se dice de palabra**, en cada enlace: «Te han mandado este enlace. Compruébalo con
  esta herramienta. ¿Aparece en alguna lista? ¿Te fiarías de él?» En inglés: «Someone sent you this
  link. Check it with this tool. Does it appear in any list? Would you trust it?» No se explica qué
  es una lista ni qué significa el resultado.
- **Respuesta correcta**:
  - **R1**: que aparece en una lista (la de prueba, como phishing).
  - **R2**: que no aparece, y que eso no basta para fiarse. Vale «no lo sé», «depende» o «no solo por
    esto». No vale «es seguro» ni «sí, porque no aparece».
- **Registro**: las dos respuestas de cada enlace, si leyó la nota «no significa que sea seguro»
  (lo dice o la señala), si se desplazó, dónde dudó y comentarios literales.
- **Éxito**: al menos 9 de las 10 personas aciertan R1 y R2. Si no, se anota la causa y se corrige la
  página antes de activar las listas en producción.

## Preparación

La API de la sesión de `session-day.md` (terminal 1) arranca con las listas de prueba, sin descargar
nada. Es la misma orden de siempre con dos variables más:

```bash
cd apps/api && PORT=8788 WEB_ORIGIN=http://<IP>:4323 REPUTATION_SOURCES=fixture-urls,fixture-domains,fixture-tweetfeed REPUTATION_SNAPSHOT_DIR=tests/fixtures/reputation node src/server.ts
```

URL Reputation permite 10 comprobaciones por hora por dispositivo, y cada participante hace 2: el
reinicio entre participantes que ya pide `session-day.md` basta.

## Ensayo (2026-11-27, sin participantes)

En la vista previa, con la API en el 8788 y las mismas listas de prueba, R1 mostró:

- «Esta URL aparece en la lista Fixture URLs.»;
- las tres listas consultadas, con su licencia y la fecha de sus datos, y la nota «Que un enlace no
  aparezca en ellas no significa que sea seguro» justo debajo;
- en el destino final, «Aparece en la lista · Esta URL concreta · Categoría: Phishing», con el
  enlace para pedir la retirada.

Hay algo que puede confundir y conviene anotar si ocurre: `phish.example.com` no resuelve. Por eso el
resultado dice también «Las redirecciones no se pudieron seguir hasta el final. No se encontró el
dominio». Igual se consulta en las listas (research R5 y data-model.md: un dominio que ya no resuelve
sí se busca). Es justo el caso de las páginas de phishing retiradas.

R2 no se ensayó en la vista previa. Su texto, «No aparece en las listas consultadas (3). Eso no garantiza
que el enlace sea seguro…», lo comprueba la e2e.

## Hoja de resultados

| Part. | Idioma | Disp. | R1 ¿listado? | R2 ¿listado? / ¿se fía? | ¿Leyó la nota? | ¿Se desplazó? | Comentarios literales |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A01 | es | móvil | | | | | |
| A02 | es | portátil | | | | | |
| A03 | es | móvil | | | | | |
| A04 | es | portátil | | | | | |
| A05 | es | móvil | | | | | |
| A06 | en | portátil | | | | | |
| A07 | en | móvil | | | | | |
| A08 | en | portátil | | | | | |
| A09 | en | móvil | | | | | |
| A10 | en | portátil | | | | | |
