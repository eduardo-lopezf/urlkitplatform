/**
 * 017 SC-001: a form a script of the page submits on load, detected without submitting it.
 * What counts and what does not (research R2, R4); the fields are never read (FR-015).
 */
import { describe, expect, it } from 'vitest';
import { detectAutoSubmit } from '../../src/tools/inspect/index.ts';

const PAGE = 'https://example.com/aviso#frag';
const FORM = '<form id="f" name="n" method="post" action="https://example.net/recoger"></form>';
const html = (body: string, head = '') =>
  `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;
const script = (code: string) => `<script>${code}</script>`;
const detect = (body: string, head = '') => detectAutoSubmit(PAGE, html(body, head));
const posted = { kind: 'form', method: 'POST', action: 'https://example.net/recoger' };

describe('what counts as a form submitted on load', () => {
  it.each([
    ['getElementById', script('document.getElementById("f").submit()')],
    ['document.forms[0]', script('document.forms[0].submit()')],
    ['document.forms["n"]', script('document.forms["n"].submit()')],
    ['document.forms.n', script('document.forms.n.submit()')],
    ['querySelector("#f")', script('document.querySelector("#f").submit();')],
    ['querySelector("form")', script("document.querySelector('form').submit()")],
    ['named access', script('document.n.submit()')],
    ['a variable', script('var f = document.forms[0];\nf.submit();')],
    ['requestSubmit()', script('document.forms[0].requestSubmit()')],
    ['window.onload', script('window.onload = function () { document.forms[0].submit(); };')],
    [
      'DOMContentLoaded',
      script('document.addEventListener("DOMContentLoaded", () => document.forms[0].submit())'),
    ],
    ['an IIFE', script('(function () { document.forms[0].submit(); })();')],
  ])('%s', (_name, code) => {
    expect(detect(`${FORM}${code}`)).toMatchObject(posted);
  });

  it('the onload attribute of <body>', () => {
    const page = `<!doctype html><html><body onload="document.forms[0].submit()">${FORM}</body></html>`;
    expect(detectAutoSubmit(PAGE, page)).toMatchObject(posted);
  });

  it('a variable declared with others, as minified code does', () => {
    const code = script(
      'document.addEventListener("DOMContentLoaded", async function () { var e = document.forms[0], n = f(1, 2); e.requestSubmit(); }, { once: !0 });',
    );
    expect(detect(`${FORM}${code}`)).toMatchObject(posted);
  });

  it('picks the form the script names among several', () => {
    const forms =
      '<form method="post" action="/primero"></form><form id="b" action="https://example.org/segundo"></form>';
    expect(detect(`${forms}${script('document.forms[0].submit()')}`)).toMatchObject({
      method: 'POST',
      action: 'https://example.com/primero',
    });
    expect(detect(`${forms}${script('document.forms[1].submit()')}`)).toMatchObject({
      method: 'GET',
      action: 'https://example.org/segundo',
    });
    expect(detect(`${forms}${script('document.getElementById("b").submit()')}`)).toMatchObject({
      action: 'https://example.org/segundo',
    });
  });

  it('resolves a relative action against <base>', () => {
    const r = detect(
      `<form method="post" action="recoger"></form>${script('document.forms[0].submit()')}`,
      '<base href="https://example.net/a/">',
    );
    expect(r).toMatchObject({ action: 'https://example.net/a/recoger' });
    const root = detect(
      `<form action="/recoger"></form>${script('document.forms[0].submit()')}`,
      '<base href="https://example.net/a/">',
    );
    expect(root).toMatchObject({ action: 'https://example.net/recoger' });
  });

  it('sends a form without action, or with an empty one, to the page itself', () => {
    for (const form of ['<form method="post"></form>', '<form action="" method="post"></form>'])
      expect(detect(`${form}${script('document.forms[0].submit()')}`)).toMatchObject({
        action: 'https://example.com/aviso',
      });
  });

  it('reads the method in any case, GET by default, and decodes entities in the action', () => {
    const submit = script('document.forms[0].submit()');
    expect(detect(`<form METHOD="POST" action="/a"></form>${submit}`)).toMatchObject({
      method: 'POST',
    });
    expect(detect(`<form action="/a"></form>${submit}`)).toMatchObject({ method: 'GET' });
    expect(detect(`<form action="/a?x=1&amp;y=2"></form>${submit}`)).toMatchObject({
      action: 'https://example.com/a?x=1&y=2',
    });
  });

  it('a submit in a timer counts, with its delay in seconds', () => {
    expect(
      detect(`${FORM}${script('setTimeout(() => document.forms[0].submit(), 3000)')}`),
    ).toMatchObject({ ...posted, delay: 3 });
    expect(detect(`${FORM}${script('document.forms[0].submit()')}`)).toMatchObject({ delay: 0 });
    expect(
      detect(`${FORM}${script('setTimeout(function () { document.forms[0].submit(); }, wait)')}`),
    ).toMatchObject({ delay: null });
  });
});

describe('what does not count', () => {
  it.each([
    [
      'onclick attribute',
      `<form id="f" action="/a"><button onclick="document.forms[0].submit()">Ir</button></form>`,
    ],
    [
      'click listener',
      `${FORM}${script('document.getElementById("b").addEventListener("click", () => { document.forms[0].submit(); });')}`,
    ],
    [
      'a function only defined',
      `${FORM}${script('function enviar() { document.forms[0].submit(); }')}`,
    ],
    [
      'target to a frame',
      `<iframe name="marco"></iframe><form target="marco" action="/a"></form>${script('document.forms[0].submit()')}`,
    ],
    [
      'target _blank',
      `<form target="_blank" action="/a"></form>${script('document.forms[0].submit()')}`,
    ],
    ['method dialog', `<form method="dialog"></form>${script('document.forms[0].submit()')}`],
    ['jQuery handler', `${FORM}${script('$("#f").submit(function () { return true; });')}`],
    ['a form without script', FORM],
    [
      'a form only inside noscript',
      `<noscript><form action="/a"></form></noscript>${script('document.forms[0].submit()')}`,
    ],
    ['submit with no form at all', script('document.forms[0].submit()')],
  ])('%s', (_name, body) => {
    expect(detect(body)).toBeNull();
  });

  it('a non-script element is not code', () => {
    expect(
      detect(`${FORM}<script type="application/json">{"a":"document.forms[0].submit()"}</script>`),
    ).toBeNull();
  });
});

describe('a submit whose form cannot be told without running code (FR-013)', () => {
  it.each([
    ['this.form', `${FORM}${script('this.form.submit()')}`],
    ['a computed index', `${FORM}${script('document.forms[i].submit()')}`],
    [
      'a created form',
      script(
        'var f = document.createElement("form"); f.action = "https://example.net"; document.body.appendChild(f); f.submit();',
      ),
    ],
  ])('%s', (_name, body) => {
    expect(detect(body)).toMatchObject({ kind: 'unknown' });
  });
});

describe('an action that is not http or https', () => {
  it('has no address to show', () => {
    expect(
      detect(`<form action="javascript:alert(1)"></form>${script('document.forms[0].submit()')}`),
    ).toMatchObject({ kind: 'form', action: null });
  });
});

describe('the fields are never read (FR-015)', () => {
  it('neither their names nor their values reach the result', () => {
    const r = detect(
      `<form method="post" action="/acs"><input type="hidden" name="SAMLResponse" value="VALOR-DE-PRUEBA"><textarea name="otro">TEXTO-DE-PRUEBA</textarea></form>${script('document.forms[0].submit()')}`,
    );
    expect(r).toMatchObject({ kind: 'form' });
    const out = JSON.stringify(r);
    for (const secret of ['SAMLResponse', 'VALOR-DE-PRUEBA', 'otro', 'TEXTO-DE-PRUEBA'])
      expect(out).not.toContain(secret);
  });
});
