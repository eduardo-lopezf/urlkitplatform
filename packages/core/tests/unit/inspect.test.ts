import { describe, expect, it } from 'vitest';
import type { FetchHop, HopResponse, RuleCatalog } from '../../src/index.ts';
import {
  classifyStatus,
  detectJsRedirect,
  findInterstitialLink,
  inspect,
  inspectTool,
  MAX_HOPS,
  parseMetaRefresh,
} from '../../src/tools/inspect/index.ts';

const redirect = (status: number, location: string, durationMs = 10): HopResponse => ({
  kind: 'response',
  status,
  location,
  html: null,
  headers: [],
  durationMs,
});
const page = (html: string | null = null, status = 200): HopResponse => ({
  kind: 'response',
  status,
  location: null,
  html,
  headers: [],
  durationMs: 20,
});

function server(map: Record<string, HopResponse>): FetchHop & { calls: string[] } {
  const calls: string[] = [];
  const fn = async (url: string) => {
    calls.push(url);
    return map[url] ?? page();
  };
  return Object.assign(fn, { calls });
}

describe('hop interpretation', () => {
  it('classifies redirect status codes', () => {
    expect([301, 308].map(classifyStatus)).toEqual(['permanent', 'permanent']);
    expect([302, 303, 307].map(classifyStatus)).toEqual(['temporary', 'temporary', 'temporary']);
    expect([200, 204, 304, 404, 500].map(classifyStatus)).toEqual([
      'final',
      'final',
      'final',
      'final',
      'final',
    ]);
  });

  it('parses meta refresh in its usual spellings', () => {
    expect(
      parseMetaRefresh('<meta http-equiv="refresh" content="0; url=https://a.example/">'),
    ).toBe('https://a.example/');
    expect(parseMetaRefresh("<META HTTP-EQUIV='Refresh' CONTENT='5;URL=/next'>")).toBe('/next');
    expect(
      parseMetaRefresh('<meta content="0;url=\'https://b.example\'" http-equiv="refresh">'),
    ).toBe('https://b.example');
    expect(parseMetaRefresh('<meta http-equiv="refresh" content="30">')).toBeNull();
    expect(parseMetaRefresh('<p>refresh url=https://x</p>')).toBeNull();
  });

  it('detects JavaScript redirects and marks only literal location assignments as followable', () => {
    expect(
      detectJsRedirect('<script>window.location.href = "https://a.example/";</script>'),
    ).toEqual({ url: 'https://a.example/', literal: true });
    expect(detectJsRedirect("<script>location.replace('/b')</script>")).toEqual({
      url: '/b',
      literal: true,
    });
    expect(detectJsRedirect('<script>document.location = "https://c.example"</script>')).toEqual({
      url: 'https://c.example',
      literal: true,
    });
    expect(detectJsRedirect('<script>window.location = target + "?x=1";</script>')).toEqual({
      url: null,
      literal: false,
    });
    expect(detectJsRedirect('<script>console.log("location")</script>')).toBeNull();
    expect(detectJsRedirect(null)).toBeNull();
  });

  it('ignores identifiers that only end in "location"', () => {
    expect(detectJsRedirect('<script>const geolocation = "/end"</script>')).toBeNull();
    expect(detectJsRedirect('<script>myLocation.replace("/x")</script>')).toBeNull();
    expect(detectJsRedirect('<script>var $location = "/x";</script>')).toBeNull();
    expect(
      detectJsRedirect('<script>const f = ({ _location = location }) => 1;</script>'),
    ).toBeNull();
    expect(detectJsRedirect('<script>a.location = "/x";</script>')).toBeNull();
    expect(detectJsRedirect('<script>if(x)window.location="/y";</script>')).toEqual({
      url: '/y',
      literal: true,
    });
  });

  // Found validating 002 against ubuntu.com: an HTML attribute is not JavaScript.
  it('only looks for JavaScript redirects inside <script> elements', () => {
    expect(
      detectJsRedirect(
        '<div id="contact-form-container" data-form-location="/shared/forms/form-template"></div>',
      ),
    ).toBeNull();
    expect(detectJsRedirect('<x-map location="/places"></x-map>')).toBeNull();
    expect(detectJsRedirect('<p>Set location = "/here" in the settings.</p>')).toBeNull();
    expect(
      detectJsRedirect(
        '<div data-form-location="/form"></div><script type="text/javascript">location.href="/real"</script>',
      ),
    ).toEqual({ url: '/real', literal: true });
  });

  // Found validating 002 against google.com (SC-003, 2026-11-13): the "I'm Feeling Lucky" button
  // sets `top.location` in its click handler, which never runs when the page loads.
  it('ignores location assignments inside event handlers', () => {
    expect(
      detectJsRedirect(
        "<script>(function(){var id='b';document.getElementById(id).onclick = function(){if (this.form.q.value){this.checked = 1;}\nelse top.location='/doodles/';};})();</script>",
      ),
    ).toBeNull();
    expect(
      detectJsRedirect(
        '<script>btn.addEventListener("click", () => { location.href = "/next"; });</script>',
      ),
    ).toBeNull();
    expect(
      detectJsRedirect(
        "<script>$('#go').on('click', function () { window.location.replace('/x'); });</script>",
      ),
    ).toBeNull();
    // What runs on load is still followed, next to a handler or inside an IIFE or a timer.
    expect(
      detectJsRedirect(
        '<script>a.onclick = function () { location = "/click"; };\nlocation.href = "/load";</script>',
      ),
    ).toEqual({ url: '/load', literal: true });
    expect(
      detectJsRedirect('<script>(function () { window.location = "/iife"; })();</script>'),
    ).toEqual({ url: '/iife', literal: true });
    expect(
      detectJsRedirect(
        '<script>setTimeout(function () { location.replace("/later"); }, 0);</script>',
      ),
    ).toEqual({ url: '/later', literal: true });
  });

  // Found validating 013 SC-003 against hostinger.com (T032, 2026-12-12): a computed assignment in
  // a function that is only defined does not run on load (FR-030, precised).
  it('ignores computed assignments inside functions that are defined but not called', () => {
    const computed = { url: null, literal: false };
    for (const html of [
      '<script>const r=()=>{window.location.href=`${window.location.href}#refresh`,window.location.reload()};window.addEventListener("vite:preloadError",r);</script>',
      '<script>function go(t) { location.href = t; }</script>',
      '<script>var go = function (t) { location.replace(t); };</script>',
      '<script>const tools = [{ execute: function (args) { window.location.assign(args.url); } }];</script>',
      '<script>const nav = { go(t) { location = t; } };</script>',
    ]) {
      expect(detectJsRedirect(html), html).toBeNull();
    }
    // What runs on load still counts: top level, an IIFE, a timer and a promise callback.
    for (const html of [
      '<script>window.location = target + "?x=1";</script>',
      '<script>(function () { location.href = atob("aHR0cHM6Ly9hLmV4YW1wbGUv"); })();</script>',
      '<script>(() => { location.href = next; })();</script>',
      '<script>setTimeout(function () { location.replace(target); }, 0);</script>',
      '<script>refresh().then(() => { window.location.href = newHref; });</script>',
      '<script>if (lang !== "en") { location.replace("/" + lang + path); }</script>',
    ]) {
      expect(detectJsRedirect(html), html).toEqual(computed);
    }
    // A literal assignment is followed as before, even inside a function (FR-030).
    expect(
      detectJsRedirect('<script>function go() { location.href = "/x"; } go();</script>'),
    ).toEqual({ url: '/x', literal: true });
  });

  // Found validating 002 against duckduckgo.com.
  it('decodes HTML entities in the meta refresh content', () => {
    expect(
      parseMetaRefresh(
        '<meta http-equiv="refresh" content="0; url=&quot;https://html.duckduckgo.com/html&quot;"/>',
      ),
    ).toBe('https://html.duckduckgo.com/html');
    expect(parseMetaRefresh('<meta http-equiv="refresh" content="0;url=/next?a=1&amp;b=2">')).toBe(
      '/next?a=1&b=2',
    );
  });

  it('ignores a meta refresh inside <noscript>, which a browser with scripts never applies', () => {
    expect(
      parseMetaRefresh(
        '<noscript><meta http-equiv="refresh" content="0; url=/html"/></noscript><p>home</p>',
      ),
    ).toBeNull();
    expect(
      parseMetaRefresh(
        '<noscript><style>body{}</style></noscript><meta http-equiv="refresh" content="0;url=/go">',
      ),
    ).toBe('/go');
  });
});

describe('inspect', () => {
  it('follows a two-hop chain and reports three steps with status and duration', async () => {
    const fetchHop = server({
      'https://bit.example/x': redirect(301, 'https://t.example/y'),
      'https://t.example/y': redirect(302, 'https://destino.example/final'),
    });
    const r = await inspect('https://bit.example/x', fetchHop);
    expect(r).toMatchObject({
      ok: true,
      value: { stopReason: 'final', final: 'https://destino.example/final', totalMs: 40 },
    });
    if (!r.ok) return;
    expect(r.value.hops.map((h) => [h.index, h.status, h.type, h.location])).toEqual([
      [0, 301, 'permanent', 'https://t.example/y'],
      [1, 302, 'temporary', 'https://destino.example/final'],
      [2, 200, 'final', null],
    ]);
  });

  it('resolves relative Location headers against the current hop', async () => {
    const fetchHop = server({ 'https://a.example/dir/x': redirect(302, '../y?z=1') });
    const r = await inspect('https://a.example/dir/x', fetchHop);
    expect(fetchHop.calls).toEqual(['https://a.example/dir/x', 'https://a.example/y?z=1']);
    expect(r.ok && r.value.hops[0]?.location).toBe('https://a.example/y?z=1');
  });

  it('keeps the fragment across a 3xx whose Location has none, as a browser does', async () => {
    const fetchHop = server({
      'https://a.example/x#frag': redirect(302, 'https://b.example/y'),
      'https://b.example/y#frag': redirect(301, '/z'),
    });
    const r = await inspect('https://a.example/x#frag', fetchHop);
    expect(fetchHop.calls).toEqual([
      'https://a.example/x#frag',
      'https://b.example/y#frag',
      'https://b.example/z#frag',
    ]);
    expect(r.ok && r.value.hops.map((h) => h.location)).toEqual([
      'https://b.example/y#frag',
      'https://b.example/z#frag',
      null,
    ]);
    expect(r).toMatchObject({ ok: true, value: { final: 'https://b.example/z#frag' } });
  });

  it("lets a Location with its own fragment, even an empty one, replace the request's", async () => {
    const fetchHop = server({
      'https://a.example/x#frag': redirect(302, 'https://b.example/y#own'),
      'https://b.example/y#own': redirect(302, '/z#'),
    });
    const r = await inspect('https://a.example/x#frag', fetchHop);
    expect(r.ok && r.value.hops.map((h) => h.location)).toEqual([
      'https://b.example/y#own',
      'https://b.example/z#',
      null,
    ]);
  });

  it('does not carry the fragment through meta refresh or JS redirects', async () => {
    const fetchHop = server({
      'https://a.example/#frag': page('<meta http-equiv="refresh" content="0;url=/js">'),
      'https://a.example/js': page('<script>location.href="https://b.example/end"</script>'),
    });
    const r = await inspect('https://a.example/#frag', fetchHop);
    expect(r.ok && r.value.hops.map((h) => h.location)).toEqual([
      'https://a.example/js',
      'https://b.example/end',
      null,
    ]);
  });

  it('detects loops on the normalised URL', async () => {
    const fetchHop = server({
      'https://a.example/1': redirect(302, 'https://a.example/2'),
      'https://a.example/2': redirect(302, 'https://A.EXAMPLE:443/1#frag'),
    });
    const r = await inspect('https://a.example/1', fetchHop);
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'loop' } });
    expect(r.ok && r.value.hops).toHaveLength(2);
  });

  it(`stops at ${MAX_HOPS} redirects with max-hops`, async () => {
    const map: Record<string, HopResponse> = {};
    for (let i = 0; i < 40; i++)
      map[`https://a.example/${i}`] = redirect(301, `https://a.example/${i + 1}`);
    const r = await inspect('https://a.example/0', server(map));
    expect(MAX_HOPS).toBe(20);
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'max-hops' } });
    expect(r.ok && r.value.hops).toHaveLength(21);
  });

  it('flags https downgrades and changes of registrable domain', async () => {
    const r = await inspect(
      'https://a.example/',
      server({
        'https://a.example/': redirect(301, 'https://www.a.example/'),
        'https://www.a.example/': redirect(302, 'http://b.example/'),
      }),
    );
    expect(r.ok && r.value.hops.map((h) => h.flags)).toEqual([
      [],
      ['https-downgrade', 'domain-change'],
      [],
    ]);
  });

  it('follows meta refresh and literal JS redirects, and reports non-literal ones without following', async () => {
    const fetchHop = server({
      'https://a.example/': page('<meta http-equiv="refresh" content="0;url=/js">'),
      'https://a.example/js': page('<script>location.href="https://b.example/dyn"</script>'),
      'https://b.example/dyn': page('<script>location = next;</script>'),
    });
    const r = await inspect('https://a.example/', fetchHop);
    expect(r.ok && r.value.hops.map((h) => [h.type, h.location])).toEqual([
      ['meta-refresh', 'https://a.example/js'],
      ['javascript', 'https://b.example/dyn'],
      ['javascript', null],
    ]);
    // 013 FR-030: a computed redirect is not the destination; it used to end as `final` here.
    expect(r).toMatchObject({
      ok: true,
      value: { stopReason: 'computed-redirect', final: null },
    });
    expect(r.ok && r.value.hops.at(-1)?.error).toEqual({ code: 'inspect.computed-redirect' });
  });

  describe('a computed JavaScript redirect (013 US3, FR-030)', () => {
    it('ends the chain as incomplete: the script is detected, never run', async () => {
      const fetchHop = server({
        'https://sho.rt/x': redirect(301, 'https://a.example/'),
        'https://a.example/': page(
          '<script>location = atob("aHR0cHM6Ly9ldmlsLmV4YW1wbGUv");</script>',
        ),
      });
      const r = await inspect('https://sho.rt/x', fetchHop);
      expect(fetchHop.calls).toEqual(['https://sho.rt/x', 'https://a.example/']);
      expect(r).toMatchObject({
        ok: true,
        value: { stopReason: 'computed-redirect', final: null },
      });
      expect(r.ok && r.value.hops.at(-1)).toMatchObject({
        url: 'https://a.example/',
        status: 200,
        type: 'javascript',
        location: null,
        error: { code: 'inspect.computed-redirect' },
      });
    });

    it('still follows a literal assignment', async () => {
      const fetchHop = server({
        'https://a.example/': page('<script>location.href = "https://b.example/";</script>'),
      });
      const r = await inspect('https://a.example/', fetchHop);
      expect(r).toMatchObject({
        ok: true,
        value: { stopReason: 'final', final: 'https://b.example/' },
      });
    });

    it('treats a computed assignment inside a click handler as no redirect', async () => {
      const html =
        '<script>document.querySelector("a").addEventListener("click", () => { location = next; });</script>';
      const r = await inspect('https://a.example/', server({ 'https://a.example/': page(html) }));
      expect(r).toMatchObject({
        ok: true,
        value: { stopReason: 'final', final: 'https://a.example/' },
      });
    });
  });

  describe('interstitial exit pages (FR-037)', () => {
    const destination =
      'https://jobs.example/oferta-1?utm_source=linkedin&utm_medium=xml&utm_campaign=x';
    const exitPage = `https://social.example/safety/go/?url=${encodeURIComponent(destination)}&urlhash=WoOE`;
    const exitHtml = (href: string) =>
      `<html><a href="/home">Inicio</a><a class="continue" href="${href}">Continuar</a></html>`;

    it('follows the link that matches the destination named in a query parameter', async () => {
      const fetchHop = server({
        [exitPage]: page(exitHtml(destination.replaceAll('&', '&amp;'))),
        [destination]: page(null, 410),
      });
      const r = await inspect(exitPage, fetchHop);
      expect(fetchHop.calls).toEqual([exitPage, destination]);
      expect(r).toMatchObject({ ok: true, value: { stopReason: 'final', final: destination } });
      expect(r.ok && r.value.hops.map((h) => [h.status, h.type, h.location, h.flags])).toEqual([
        [200, 'interstitial', destination, ['domain-change']],
        [410, 'final', null, []],
      ]);
    });

    it('does not follow links that no query parameter names', async () => {
      const fetchHop = server({ [exitPage]: page(exitHtml('https://other.example/')) });
      const r = await inspect(exitPage, fetchHop);
      expect(fetchHop.calls).toEqual([exitPage]);
      expect(r).toMatchObject({
        ok: true,
        value: { stopReason: 'final', final: exitPage, hops: [{ type: 'final' }] },
      });
    });

    it('does not follow a parameter URL the page does not link to', async () => {
      const fetchHop = server({ [exitPage]: page('<p>Sin enlace de salida</p>') });
      const r = await inspect(exitPage, fetchHop);
      expect(fetchHop.calls).toEqual([exitPage]);
      expect(r.ok && r.value.hops[0]?.type).toBe('final');
    });

    it('lets meta refresh take precedence over an interstitial link', async () => {
      const fetchHop = server({
        [exitPage]: page(
          `<meta http-equiv="refresh" content="0;url=https://meta.example/">${exitHtml(destination)}`,
        ),
      });
      const r = await inspect(exitPage, fetchHop);
      expect(r.ok && r.value.hops[0]?.type).toBe('meta-refresh');
    });

    it('detects only absolute http(s) links that match after decoding', () => {
      const href = (h: string) => `<a href='${h}'>x</a>`;
      expect(findInterstitialLink(exitPage, exitHtml(destination.replaceAll('&', '&amp;')))).toBe(
        destination,
      );
      expect(findInterstitialLink(exitPage, href(destination))).toBe(destination);
      expect(
        findInterstitialLink(
          'https://a.example/?to=javascript%3Aalert(1)',
          href('javascript:alert(1)'),
        ),
      ).toBeNull();
      expect(findInterstitialLink('https://a.example/?to=%2Fx', href('/x'))).toBeNull();
      expect(findInterstitialLink('https://a.example/', href('https://b.example/'))).toBeNull();
      expect(findInterstitialLink(exitPage, null)).toBeNull();
    });

    describe('exit link named by its visible text (FR-037, amended 2026-12-08)', () => {
      const notice = `https://www.search.example/url?q=${encodeURIComponent(destination)}&sa=D`;
      const gotoHref = '/goto?url=CAESeg&amp;gsessionid=nf0J';
      const gotoUrl = 'https://www.search.example/goto?url=CAESeg&gsessionid=nf0J';
      const noticeHtml = (href: string, text = destination.replaceAll('&', '&amp;')) =>
        `<div>La página anterior te envía a <a href="${href}">${text}</a>.<br>` +
        `<a href="#" id="back">regresar</a></div>`;

      it('follows the href of a link whose text is the named URL', async () => {
        const fetchHop = server({
          [notice]: page(noticeHtml(gotoHref)),
          [gotoUrl]: redirect(302, destination),
          [destination]: page(null, 200),
        });
        const r = await inspect(notice, fetchHop);
        expect(fetchHop.calls).toEqual([notice, gotoUrl, destination]);
        expect(r.ok && r.value.hops.map((h) => [h.type, h.location])).toEqual([
          ['interstitial', gotoUrl],
          ['temporary', destination],
          ['final', null],
        ]);
        expect(r.ok && r.value.final).toBe(destination);
      });

      it('compares the text without tags and with entities decoded', () => {
        const html = noticeHtml(gotoHref, `<b>${destination.replaceAll('&', '&#38;')}</b>`);
        expect(findInterstitialLink(notice, html)).toBe(gotoUrl);
      });

      it('prefers a link whose href matches over one whose text matches', () => {
        const html =
          noticeHtml(gotoHref) + `<a href="${destination.replaceAll('&', '&amp;')}">x</a>`;
        expect(findInterstitialLink(notice, html)).toBe(destination);
      });

      it('does not follow a text match whose href is not http(s)', () => {
        expect(findInterstitialLink(notice, noticeHtml('javascript:void(0)'))).toBeNull();
        expect(findInterstitialLink(notice, noticeHtml('#'))).toBeNull();
      });
    });
  });

  describe('cloaked links from the catalog (FR-037a, R23)', () => {
    const catalog: RuleCatalog = {
      version: '9.9.0',
      exact: {},
      prefixes: [],
      wrappers: {},
      domains: {},
      abuseTlds: [],
      cloaked: [
        {
          id: 'cloaked.synthetic-search',
          platform: 'Synthetic Search',
          hosts: ['search.example'],
          fragmentPath: '/go/v1',
          pagePattern: '^/go/v1/[A-Za-z0-9_-]{40,}$',
          exitClass: 'destination',
        },
      ],
    };
    const token = 'AfU9R5AGWyjsaxiWBAHS0XEccwzvtpGPLjdoAWqRhACEyxZd_-';
    const cloaked = `https://search.example/go/v1#${token}`;
    const exitPage = `https://search.example/go/v1/${token}`;
    const destination = 'https://www.gob.example/tramites/acta?x=1&y=2';
    const exitHtml = (...anchors: string[]) =>
      `<p>The link you followed is sending you to <strong>www.gob.example</strong>: ${anchors.join(' ')}</p>` +
      `<a class="button" href="https://search.example/">Back</a>`;
    const exitAnchor = (href = destination.replaceAll('&', '&amp;')) =>
      `<a class="destination svelte-12edz7s" href="${href}">${href}</a>`;

    it('the rule wins over a form the exit page submits on load (017, research R3)', async () => {
      const form =
        '<form id="f" method="post" action="https://evil.example/"></form><script>document.forms[0].submit()</script>';
      const fetchHop = server({
        [exitPage]: page(exitHtml(exitAnchor()) + form),
        [destination]: page(null, 200),
      });
      const r = await inspect(cloaked, fetchHop, catalog);
      expect(r).toMatchObject({ ok: true, value: { stopReason: 'final', final: destination } });
    });

    it('requests the fragment as the path and follows the single exit link', async () => {
      const fetchHop = server({
        [exitPage]: page(exitHtml(exitAnchor())),
        [destination]: page(null, 200),
      });
      const r = await inspect(cloaked, fetchHop, catalog);
      expect(fetchHop.calls).toEqual([exitPage, destination]);
      expect(r).toMatchObject({
        ok: true,
        value: { input: cloaked, final: destination, stopReason: 'final', catalogVersion: '9.9.0' },
      });
      expect(r.ok && r.value.hops.map((h) => [h.url, h.type, h.location, h.rule])).toEqual([
        [exitPage, 'interstitial', destination, 'cloaked.synthetic-search'],
        [destination, 'final', null, undefined],
      ]);
    });

    it('also resolves the exit page when the token is already in the path', async () => {
      const fetchHop = server({ [exitPage]: page(exitHtml(exitAnchor())) });
      const r = await inspect(exitPage, fetchHop, catalog);
      expect(r.ok && r.value.hops[0]).toMatchObject({
        type: 'interstitial',
        location: destination,
        rule: 'cloaked.synthetic-search',
      });
    });

    it('lets the rule take precedence over a computed script redirect on its exit page', async () => {
      const script = '<script>setTimeout(() => { location.href = target; }, 5000);</script>';
      const fetchHop = server({ [exitPage]: page(script + exitHtml(exitAnchor())) });
      const r = await inspect(cloaked, fetchHop, catalog);
      expect(r.ok && r.value.hops[0]).toMatchObject({
        type: 'interstitial',
        location: destination,
        rule: 'cloaked.synthetic-search',
      });
    });

    it('does not rewrite a fragment that does not match the page pattern', async () => {
      const fetchHop = server({});
      const short = 'https://search.example/go/v1#abc';
      const r = await inspect(short, fetchHop, catalog);
      expect(fetchHop.calls).toEqual([short]);
      expect(r.ok && r.value.hops[0]).toMatchObject({ url: short, type: 'final' });
      expect(r.ok && r.value.hops[0]?.rule).toBeUndefined();
    });

    it('stops at the exit page without exactly one exit link', async () => {
      for (const html of [
        exitHtml(),
        exitHtml(exitAnchor(), exitAnchor('https://other.example/')),
        exitHtml(exitAnchor('javascript:alert(1)')),
      ]) {
        const fetchHop = server({ [exitPage]: page(html) });
        const r = await inspect(cloaked, fetchHop, catalog);
        expect(fetchHop.calls).toEqual([exitPage]);
        expect(r.ok && r.value.hops[0]).toMatchObject({ type: 'final', location: null });
        expect(r.ok && r.value.final).toBe(exitPage);
      }
    });

    it('ignores the rule on other hosts and when no catalog is injected', async () => {
      const other = `https://elsewhere.example/go/v1#${token}`;
      const a = server({});
      await inspect(other, a, catalog);
      expect(a.calls).toEqual([other]);

      const b = server({ [exitPage]: page(exitHtml(exitAnchor())) });
      const r = await inspect(cloaked, b);
      expect(b.calls).toEqual([cloaked]);
      expect(r.ok && 'catalogVersion' in r.value).toBe(false);
    });

    it('declares the catalog version even when no rule applied', async () => {
      const r = await inspect('https://a.example/', server({}), catalog);
      expect(r.ok && r.value.catalogVersion).toBe('9.9.0');
    });

    it('passes the injected catalog through the tool context', async () => {
      const fetchHop = server({ [exitPage]: page(exitHtml(exitAnchor())) });
      const r = await inspectTool.run({ url: cloaked }, { fetchHop, catalog });
      expect(r.ok && r.value.hops[0]?.rule).toBe('cloaked.synthetic-search');
    });
  });

  it('reports 4xx and 5xx as the final hop', async () => {
    const r = await inspect(
      'https://a.example/',
      server({ 'https://a.example/': page(null, 404) }),
    );
    expect(r).toMatchObject({
      ok: true,
      value: {
        stopReason: 'final',
        final: 'https://a.example/',
        hops: [{ status: 404, type: 'final' }],
      },
    });
  });

  it('reports blocks, timeouts and TLS errors through stopReason, not as errors', async () => {
    const blocked = await inspect(
      'https://a.example/',
      server({
        'https://a.example/': redirect(302, 'http://169.254.169.254/'),
        'http://169.254.169.254/': {
          kind: 'blocked',
          code: 'inspect.blocked.private-address',
          durationMs: 0,
        },
      }),
    );
    expect(blocked).toMatchObject({
      ok: true,
      value: { stopReason: 'blocked', final: 'https://a.example/' },
    });
    expect(blocked.ok && blocked.value.hops[1]).toMatchObject({
      status: null,
      error: { code: 'inspect.blocked.private-address' },
    });

    const timeout = await inspect(
      'https://a.example/',
      server({
        'https://a.example/': { kind: 'error', code: 'inspect.timeout', durationMs: 5000 },
      }),
    );
    expect(timeout).toMatchObject({ ok: true, value: { stopReason: 'timeout', final: null } });

    const tls = await inspect(
      'https://a.example/',
      server({ 'https://a.example/': { kind: 'error', code: 'inspect.tls', durationMs: 3 } }),
    );
    expect(tls).toMatchObject({
      ok: true,
      value: { stopReason: 'error', hops: [{ error: { code: 'inspect.tls' } }] },
    });
  });

  it('stops with an error when Location is not a valid URL', async () => {
    const r = await inspect(
      'https://a.example/',
      server({ 'https://a.example/': redirect(302, 'http://[::1') }),
    );
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'error' } });
    expect(r.ok && r.value.hops[0]?.error?.code).toBe('inspect.invalid-location');
  });

  it('rejects inputs that are not http(s) before any request', async () => {
    const fetchHop = server({});
    expect(await inspect('ftp://a.example/', fetchHop)).toMatchObject({
      ok: false,
      error: { code: 'url.unsupported-scheme' },
    });
    expect(fetchHop.calls).toEqual([]);
  });

  it('is registered as a server tool that never auto-runs from a shared link', () => {
    expect(inspectTool.runsOn).toBe('server');
    expect(inspectTool.share.decode('#u=https%3A%2F%2Fa.example')).toEqual({
      url: 'https://a.example',
    });
  });
});

describe('challenge pages from the catalog (013 US1, FR-020–FR-024, research R5)', () => {
  const catalog: RuleCatalog = {
    version: '9.9.0',
    exact: {},
    prefixes: [],
    wrappers: {},
    domains: {},
    abuseTlds: [],
    challenges: [
      { id: 'challenge.synthetic', provider: 'Synthetic', header: 'x-challenge', values: ['yes'] },
    ],
    cloaked: [
      {
        id: 'cloaked.synthetic-search',
        platform: 'Synthetic Search',
        hosts: ['search.example'],
        pagePattern: '^/go/',
        exitClass: 'destination',
      },
    ],
  };
  const withHeaders = (response: HopResponse, headers: Array<[string, string]>): HopResponse =>
    response.kind === 'response' ? { ...response, headers } : response;
  const challenge = (html: string | null = null, name = 'x-challenge', value = 'yes') =>
    withHeaders(page(html, 403), [
      ['Content-Type', 'text/html'],
      [name, value],
    ]);
  const START = 'https://sho.rt/abc';
  const SITE = 'https://site.example/';

  it('ends the chain as a challenge, not as the destination', async () => {
    const fetchHop = server({ [START]: redirect(301, SITE), [SITE]: challenge() });
    const r = await inspect(START, fetchHop, catalog);
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'challenge', final: null } });
    expect(r.ok && r.value.hops.at(-1)).toMatchObject({
      url: SITE,
      status: 403,
      type: 'final',
      location: null,
      error: { code: 'inspect.challenge', params: { provider: 'Synthetic' } },
      rule: 'challenge.synthetic',
    });
    expect(r.ok && r.value.catalogVersion).toBe('9.9.0');
  });

  it('is not changed by the scripts or the empty meta refresh of the challenge page', async () => {
    const html =
      '<meta http-equiv="refresh" content="30"><script>location.href="https://other.example/"</script>';
    const fetchHop = server({ [SITE]: challenge(html) });
    const r = await inspect(SITE, fetchHop, catalog);
    expect(fetchHop.calls).toEqual([SITE]);
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'challenge', final: null } });
  });

  it('matches the header name without case and the value trimmed and without case', async () => {
    const fetchHop = server({ [SITE]: challenge(null, 'X-Challenge', '  YES ') });
    const r = await inspect(SITE, fetchHop, catalog);
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'challenge' } });
  });

  it('follows a redirect that carries the mark: only a challenge at the end stops', async () => {
    const fetchHop = server({
      [START]: withHeaders(redirect(302, SITE), [['x-challenge', 'yes']]),
      [SITE]: page('<p>ok</p>'),
    });
    const r = await inspect(START, fetchHop, catalog);
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'final', final: SITE } });
  });

  it('stops on the first hop when the link itself is behind a challenge', async () => {
    const r = await inspect(SITE, server({ [SITE]: challenge() }), catalog);
    expect(r.ok && [r.value.stopReason, r.value.hops.length]).toEqual(['challenge', 1]);
  });

  it('treats a page with a verification widget and no mark as the destination (US1, 3)', async () => {
    const html =
      '<form action="/login"><div class="cf-turnstile" data-sitekey="x"></div>' +
      '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script></form>';
    const fetchHop = server({ [SITE]: withHeaders(page(html), [['content-type', 'text/html']]) });
    const r = await inspect(SITE, fetchHop, catalog);
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'final', final: SITE } });
  });

  it('takes precedence over a cloaked-link rule whose page arrives with the mark', async () => {
    const exitPage = 'https://search.example/go/abc';
    const html = '<a class="destination" href="https://dest.example/">https://dest.example/</a>';
    const fetchHop = server({ [exitPage]: challenge(html) });
    const r = await inspect(exitPage, fetchHop, catalog);
    expect(fetchHop.calls).toEqual([exitPage]);
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'challenge' } });
  });

  it('recognises nothing without challenge markers in the catalog', async () => {
    const r = await inspect(SITE, server({ [SITE]: challenge() }), { ...catalog, challenges: [] });
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'final', final: SITE } });
    const bare = await inspect(SITE, server({ [SITE]: challenge() }));
    expect(bare).toMatchObject({ ok: true, value: { stopReason: 'final', final: SITE } });
  });
});

describe('the Refresh header (013 US2, FR-010–FR-013, research R1)', () => {
  const A = 'https://a.example/start';
  const refreshing = (value: string, status = 200, html: string | null = null): HopResponse => ({
    ...(page(html, status) as Extract<HopResponse, { kind: 'response' }>),
    headers: [['Refresh', value]],
  });
  const follow = async (response: HopResponse) => {
    const fetchHop = server({ [A]: response });
    const r = await inspect(A, fetchHop);
    if (!r.ok) throw new Error(r.error.code);
    return { chain: r.value, calls: fetchHop.calls };
  };

  it.each([
    ['0; url=https://b.example/', 'https://b.example/'],
    ['0;URL=https://b.example/', 'https://b.example/'],
    ["0;URL='https://b.example/'", 'https://b.example/'],
    ['0; url="https://b.example/"', 'https://b.example/'],
    ['0,url=https://b.example/', 'https://b.example/'],
    ['8; url=https://b.example/', 'https://b.example/'],
    ['  0 ;  URL = https://b.example/  ', 'https://b.example/'],
    ['1.5; url=https://b.example/', 'https://b.example/'],
    ['0; url=/other', 'https://a.example/other'],
    ['0; url=next?x=1', 'https://a.example/next?x=1'],
  ])('follows «%s» as a refresh-header hop (SC-001)', async (value, target) => {
    const { chain, calls } = await follow(refreshing(value));
    expect(calls).toEqual([A, target]);
    expect(chain.hops[0]).toMatchObject({ type: 'refresh-header', location: target, status: 200 });
    expect(chain).toMatchObject({ stopReason: 'final', final: target });
  });

  it('is no hop without an address: Refresh: 5 reloads the same page', async () => {
    const { chain, calls } = await follow(refreshing('5'));
    expect(calls).toEqual([A]);
    expect(chain).toMatchObject({ stopReason: 'final', final: A, hops: [{ type: 'final' }] });
  });

  it('hands a javascript: target to the adapter, which blocks it, exactly as a 302', async () => {
    const viaRefresh = await follow(refreshing('0; url=javascript:alert(1)'));
    const via302 = await follow(redirect(302, 'javascript:alert(1)'));
    expect(viaRefresh.calls).toEqual(via302.calls);
    expect(viaRefresh.calls).toEqual([A, 'javascript:alert(1)']);
  });

  it('reports a loop when it points back to the same page', async () => {
    const { chain } = await follow(refreshing(`0; url=${A}`));
    expect(chain.stopReason).toBe('loop');
  });

  it('is followed on an error page, as a browser does, but not on 204 or 205', async () => {
    expect((await follow(refreshing('0; url=https://b.example/', 404))).calls).toEqual([
      A,
      'https://b.example/',
    ]);
    for (const status of [204, 205])
      expect((await follow(refreshing('0; url=https://b.example/', status))).calls).toEqual([A]);
  });

  it('loses to Location on a 3xx, as in a browser', async () => {
    const response: HopResponse = {
      ...(redirect(301, 'https://loc.example/') as Extract<HopResponse, { kind: 'response' }>),
      headers: [['refresh', '0; url=https://refresh.example/']],
    };
    expect((await follow(response)).calls).toEqual([A, 'https://loc.example/']);
  });

  // 013 T039 (validation/refresh.md): Chrome and Safari schedule both refreshes and the earlier one
  // runs; on a tie, the meta, scheduled after the header. Research R1 assumed the header won.
  it.each([
    ['0', '0', 'https://meta.example/', 'meta-refresh'],
    ['0', '2', 'https://header.example/', 'refresh-header'],
    ['1', '3', 'https://header.example/', 'refresh-header'],
    ['3', '1', 'https://meta.example/', 'meta-refresh'],
    ['0.5', '1', 'https://header.example/', 'refresh-header'],
  ])(
    'against a contradicting meta refresh, the earlier wins: header %s s, meta %s s',
    async (header, meta, target, type) => {
      const html = `<meta http-equiv="refresh" content="${meta};url=https://meta.example/">`;
      const { chain, calls } = await follow(
        refreshing(`${header}; url=https://header.example/`, 200, html),
      );
      expect(calls).toEqual([A, target]);
      expect(chain.hops[0]?.type).toBe(type);
    },
  );

  it('needs no body: it works on a response that is not HTML (FR-013)', async () => {
    const { calls } = await follow(refreshing('0; url=https://b.example/file.pdf', 200, null));
    expect(calls).toEqual([A, 'https://b.example/file.pdf']);
  });

  it('takes the first Refresh header when there are several', async () => {
    const response: HopResponse = {
      ...(page(null) as Extract<HopResponse, { kind: 'response' }>),
      headers: [
        ['refresh', '0; url=https://first.example/'],
        ['refresh', '0; url=https://second.example/'],
      ],
    };
    expect((await follow(response)).calls).toEqual([A, 'https://first.example/']);
  });

  it('counts towards the 20 hops', async () => {
    const map: Record<string, HopResponse> = {};
    for (let i = 0; i < 30; i++)
      map[`https://a.example/${i}`] = {
        ...(page(null) as Extract<HopResponse, { kind: 'response' }>),
        headers: [['refresh', `0; url=/${i + 1}`]],
      };
    const r = await inspect('https://a.example/0', server(map));
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'max-hops' } });
    expect(r.ok && r.value.hops).toHaveLength(MAX_HOPS + 1);
  });

  it('loses to a cloaked-link rule that names the exit of its page (FR-012)', async () => {
    const catalog: RuleCatalog = {
      version: '9.9.0',
      exact: {},
      prefixes: [],
      wrappers: {},
      domains: {},
      abuseTlds: [],
      cloaked: [
        {
          id: 'cloaked.synthetic-search',
          platform: 'Synthetic Search',
          hosts: ['search.example'],
          pagePattern: '^/go/',
          exitClass: 'destination',
        },
      ],
    };
    const exitPage = 'https://search.example/go/abc';
    const fetchHop = server({
      [exitPage]: {
        ...(page('<a class="destination" href="https://dest.example/">x</a>') as Extract<
          HopResponse,
          { kind: 'response' }
        >),
        headers: [['refresh', '0; url=https://refresh.example/']],
      },
    });
    await inspect(exitPage, fetchHop, catalog);
    expect(fetchHop.calls).toEqual([exitPage, 'https://dest.example/']);
  });
});

describe('distinct domains of the chain (016 US1, FR-001, research R2)', () => {
  const domainsOf = async (input: string, map: Record<string, HopResponse>) => {
    const r = await inspect(input, server(map));
    if (!r.ok) throw new Error('inspect failed');
    return r.value;
  };

  it('counts the registrable domains a chain goes through (US1, 1)', async () => {
    const chain = await domainsOf('https://a.example/x', {
      'https://a.example/x': redirect(301, 'https://b.example/y'),
      'https://b.example/y': redirect(302, 'https://www.b.example/z'),
      'https://www.b.example/z': redirect(302, 'https://c.example/'),
    });
    expect(chain.domains).toBe(3);
  });

  it('counts one when the chain does not leave its domain (US1, 3)', async () => {
    const chain = await domainsOf('https://example.com/', {
      'https://example.com/': redirect(301, 'https://www.example.com/inicio'),
    });
    expect(chain.domains).toBe(1);
  });

  it('counts a domain visited twice once', async () => {
    const chain = await domainsOf('https://a.example/1', {
      'https://a.example/1': redirect(302, 'https://b.example/'),
      'https://b.example/': redirect(302, 'https://a.example/2'),
    });
    expect(chain.domains).toBe(2);
  });

  it('counts an address without a registrable domain by its host', async () => {
    const chain = await domainsOf('https://a.example/', {
      'https://a.example/': redirect(302, 'http://192.0.2.10/'),
      'http://192.0.2.10/': redirect(302, 'http://192.0.2.11/'),
    });
    expect(chain.domains).toBe(3);
  });

  it('counts the hops reached when the chain does not arrive (US1, 4)', async () => {
    const blocked = await domainsOf('https://a.example/', {
      'https://a.example/': redirect(302, 'http://169.254.169.254/'),
      'http://169.254.169.254/': {
        kind: 'blocked',
        code: 'inspect.blocked.private-address',
        durationMs: 0,
      },
    });
    expect(blocked).toMatchObject({ stopReason: 'blocked', domains: 2 });

    const loop = await domainsOf('https://a.example/', {
      'https://a.example/': redirect(302, 'https://b.example/'),
      'https://b.example/': redirect(302, 'https://a.example/'),
    });
    expect(loop).toMatchObject({ stopReason: 'loop', domains: 2 });

    const timeout = await domainsOf('https://a.example/', {
      'https://a.example/': redirect(302, 'https://b.example/'),
      'https://b.example/': { kind: 'error', code: 'inspect.timeout', durationMs: 5000 },
    });
    expect(timeout).toMatchObject({ stopReason: 'timeout', domains: 2 });

    const map: Record<string, HopResponse> = {};
    for (let i = 0; i <= MAX_HOPS + 1; i++) {
      map[`https://s${i}.example/`] = redirect(302, `https://s${i + 1}.example/`);
    }
    const long = await domainsOf('https://s0.example/', map);
    expect(long.stopReason).toBe('max-hops');
    expect(long.domains).toBe(long.hops.length);
  });

  it('keeps the invariants of data-model.md', async () => {
    const chain = await domainsOf('https://a.example/', {
      'https://a.example/': redirect(301, 'https://www.a.example/'),
      'https://www.a.example/': redirect(302, 'https://b.example/'),
      'https://b.example/': redirect(302, 'https://c.example/'),
    });
    expect(chain.domains).toBeGreaterThanOrEqual(1);
    expect(chain.domains).toBeLessThanOrEqual(chain.hops.length);
    const changes = chain.hops.filter((h) => h.flags.includes('domain-change')).length;
    expect(chain.domains).toBe(changes + 1);
  });
});

describe('a loop caused by a cookie (016 US2, FR-010-FR-013, research R5)', () => {
  const SECRET = 'uk-cookie-name-7f3a=uk-cookie-value-91c2';
  const withCookie = (r: HopResponse, name = 'Set-Cookie', value = SECRET): HopResponse =>
    r.kind === 'response' ? { ...r, headers: [...r.headers, [name, value]] } : r;
  const run = async (input: string, map: Record<string, HopResponse>) => {
    const r = await inspect(input, server(map));
    if (!r.ok) throw new Error('expected ok');
    return r.value;
  };

  it('a page that redirects to itself after setting a cookie ends with cookie-loop (scenario 1)', async () => {
    const chain = await run('https://shop.example/', {
      'https://shop.example/': withCookie(redirect(302, 'https://shop.example/')),
    });
    expect(chain).toMatchObject({ stopReason: 'cookie-loop', final: null });
    expect(chain.hops).toHaveLength(1);
    expect(chain.hops[0]?.error).toEqual({ code: 'inspect.cookie-loop' });
  });

  it('A → B → A with the cookie set by B is a cookie loop too (scenario 2)', async () => {
    const chain = await run('https://shop.example/', {
      'https://shop.example/': redirect(302, 'https://login.example/check'),
      'https://login.example/check': withCookie(redirect(302, 'https://shop.example/')),
    });
    expect(chain).toMatchObject({ stopReason: 'cookie-loop', final: null });
    expect(chain.hops.at(-1)?.error).toEqual({ code: 'inspect.cookie-loop' });
  });

  it('a loop without any cookie stays a loop, as before (scenario 3)', async () => {
    const chain = await run('https://shop.example/', {
      'https://shop.example/': redirect(302, 'https://login.example/check'),
      'https://login.example/check': redirect(302, 'https://shop.example/'),
    });
    expect(chain).toMatchObject({ stopReason: 'loop', final: 'https://login.example/check' });
    expect(chain.hops.at(-1)?.error).toBeUndefined();
  });

  it('a cookie set before the loop starts does not count (scenario 4)', async () => {
    const chain = await run('https://x.example/', {
      'https://x.example/': withCookie(redirect(302, 'https://shop.example/')),
      'https://shop.example/': redirect(302, 'https://login.example/check'),
      'https://login.example/check': redirect(302, 'https://shop.example/'),
    });
    expect(chain.stopReason).toBe('loop');
  });

  it.each([
    ['Set-Cookie', SECRET],
    ['SET-COOKIE', SECRET],
    ['set-cookie', ''],
  ])('counts the header %s whatever its value', async (name, value) => {
    const chain = await run('https://shop.example/', {
      'https://shop.example/': withCookie(redirect(302, 'https://shop.example/'), name, value),
    });
    expect(chain.stopReason).toBe('cookie-loop');
  });

  // Decision of 2026-12-17 (validation/cookie-loops.md): only loops of HTTP redirects, where the
  // cookie travels back with the next request; a script loop with cookies stays a loop.
  it('a loop of script redirects stays a loop even when its pages set cookies', async () => {
    const script = (to: string) =>
      withCookie(page(`<script>window.location.href = "${to}";</script>`));
    const chain = await run('https://bank.example/', {
      'https://bank.example/': script('https://bank.example/espanol'),
      'https://bank.example/espanol': script('https://bank.example/'),
    });
    expect(chain.hops.map((h) => h.type)).toEqual(['javascript', 'javascript']);
    expect(chain).toMatchObject({ stopReason: 'loop', final: 'https://bank.example/espanol' });
  });

  it('a loop that mixes a script hop with a cookie redirect stays a loop', async () => {
    const chain = await run('https://bank.example/', {
      'https://bank.example/': page('<script>window.location.href = "/a";</script>'),
      'https://bank.example/a': withCookie(redirect(302, 'https://bank.example/')),
    });
    expect(chain.stopReason).toBe('loop');
  });

  it('a Refresh header that reloads the page after setting a cookie is a cookie loop', async () => {
    const chain = await run('https://shop.example/', {
      'https://shop.example/': withCookie({
        kind: 'response',
        status: 200,
        location: null,
        html: null,
        headers: [['Refresh', '0; url=https://shop.example/']],
        durationMs: 20,
      }),
    });
    expect(chain.hops.map((h) => h.type)).toEqual(['refresh-header']);
    expect(chain.stopReason).toBe('cookie-loop');
  });

  it('a chain cut by the hop limit before it repeats stays max-hops', async () => {
    const map: Record<string, HopResponse> = {};
    for (let i = 0; i < 40; i++)
      map[`https://a.example/${i}`] = withCookie(redirect(302, `https://a.example/${i + 1}`));
    expect((await run('https://a.example/0', map)).stopReason).toBe('max-hops');
  });

  it('never returns the name or the value of the cookie (FR-013)', async () => {
    const chain = await run('https://shop.example/', {
      'https://shop.example/': redirect(302, 'https://login.example/check'),
      'https://login.example/check': withCookie(redirect(302, 'https://shop.example/')),
    });
    const text = JSON.stringify(chain);
    expect(text).not.toContain('uk-cookie-name-7f3a');
    expect(text).not.toContain('uk-cookie-value-91c2');
  });
});

describe('a form the page submits on load (017)', () => {
  const FORM = '<form id="f" method="post" action="https://example.net/recoger"></form>';
  const SUBMIT = '<script>document.getElementById("f").submit()</script>';
  const META0 = '<meta http-equiv="refresh" content="0; url=https://meta.example/">';
  const META5 = '<meta http-equiv="refresh" content="5; url=https://meta.example/">';
  const LITERAL = '<script>location.href = "https://js.example/";</script>';
  const COMPUTED = '<script>location = atob("aHR0cHM6Ly9ldmlsLmV4YW1wbGUv");</script>';
  const TIMER = '<script>setTimeout(() => document.forms[0].submit(), 3000)</script>';

  it('is reported, never submitted, and ends the chain as incomplete (US1-1)', async () => {
    const fetchHop = server({ 'https://example.com/aviso': page(`${FORM}${SUBMIT}`) });
    const r = await inspect('https://example.com/aviso', fetchHop);
    expect(fetchHop.calls).toEqual(['https://example.com/aviso']);
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'form-submit', final: null } });
    expect(r.ok && r.value.hops).toHaveLength(1);
    expect(r.ok && r.value.hops[0]).toMatchObject({
      type: 'form-submit',
      method: 'POST',
      location: 'https://example.net/recoger',
      flags: ['domain-change'],
      error: { code: 'inspect.form-submit', params: { method: 'POST' } },
    });
    // The address of the form was never reached: it does not count as a domain of the chain.
    expect(r.ok && r.value.domains).toBe(1);
  });

  it('after a redirect, the form page is the second hop', async () => {
    const fetchHop = server({
      'https://sho.rt/x': redirect(301, 'https://example.com/aviso'),
      'https://example.com/aviso': page(`${FORM}${SUBMIT}`),
    });
    const r = await inspect('https://sho.rt/x', fetchHop);
    expect(r.ok && r.value.hops.map((h) => h.type)).toEqual(['permanent', 'form-submit']);
    expect(fetchHop.calls).not.toContain('https://example.net/recoger');
  });

  it('a submit whose form cannot be told has no address (FR-013)', async () => {
    const fetchHop = server({
      'https://example.com/aviso': page(`${FORM}<script>this.form.submit()</script>`),
    });
    const r = await inspect('https://example.com/aviso', fetchHop);
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'form-submit', final: null } });
    const hop = r.ok ? r.value.hops[0] : undefined;
    expect(hop).toMatchObject({ type: 'form-submit', location: null });
    expect(hop?.error).toEqual({ code: 'inspect.form-submit' });
    expect(hop && 'method' in hop).toBe(false);
  });

  it('an action that is not http or https is blocked by scheme', async () => {
    const fetchHop = server({
      'https://example.com/aviso': page(
        `<form action="javascript:alert(1)"></form><script>document.forms[0].submit()</script>`,
      ),
    });
    const r = await inspect('https://example.com/aviso', fetchHop);
    expect(r).toMatchObject({ ok: true, value: { stopReason: 'form-submit', final: null } });
    expect(r.ok && r.value.hops[0]).toMatchObject({
      type: 'form-submit',
      location: null,
      error: { code: 'inspect.blocked.scheme' },
    });
  });

  describe('precedence, as Chrome does it (research R3, T003)', () => {
    const run = async (html: string, headers: Array<[string, string]> = []) => {
      const fetchHop = server({
        'https://example.com/p': {
          kind: 'response',
          status: 200,
          location: null,
          html,
          headers,
          durationMs: 20,
        },
        'https://meta.example/': page(),
        'https://js.example/': page(),
        'https://header.example/': page(),
      });
      const r = await inspect('https://example.com/p', fetchHop);
      return r.ok ? r.value : null;
    };

    it('a form beats a meta refresh of delay 0', async () => {
      expect((await run(`${META0}${FORM}${SUBMIT}`))?.stopReason).toBe('form-submit');
    });

    it('a form beats a Refresh header of delay 0', async () => {
      const v = await run(`${FORM}${SUBMIT}`, [['refresh', '0; url=https://header.example/']]);
      expect(v?.stopReason).toBe('form-submit');
    });

    it('a meta refresh beats a submit in a longer timer', async () => {
      const v = await run(`${META0}${FORM}${TIMER}`);
      expect(v).toMatchObject({ stopReason: 'final', final: 'https://meta.example/' });
    });

    it('a submit in a shorter timer beats a meta refresh', async () => {
      expect((await run(`${META5}${FORM}${TIMER}`))?.stopReason).toBe('form-submit');
    });

    it('a literal location before the submit is followed', async () => {
      const v = await run(`${FORM}${LITERAL}${SUBMIT}`);
      expect(v).toMatchObject({ stopReason: 'final', final: 'https://js.example/' });
    });

    it('a submit before the literal location wins', async () => {
      expect((await run(`${FORM}${SUBMIT}${LITERAL}`))?.stopReason).toBe('form-submit');
    });

    it('a computed location before the submit is a computed redirect', async () => {
      expect((await run(`${FORM}${COMPUTED}${SUBMIT}`))?.stopReason).toBe('computed-redirect');
    });

    it('a submit before the computed location wins', async () => {
      expect((await run(`${FORM}${SUBMIT}${COMPUTED}`))?.stopReason).toBe('form-submit');
    });

    it('a form beats an interstitial exit link', async () => {
      const v = await run(`<a href="https://js.example/">Continue</a>${FORM}${SUBMIT}`);
      expect(v?.stopReason).toBe('form-submit');
    });
  });

  // Corrected on 2026-12-18 (017/T022a, validation/browser-order.md k–p): a script navigates on load,
  // before a declarative refresh, which waits for the document to load. Since 001 the meta won.
  describe('a script redirect against a refresh, as Chrome does it (013 FR-012, corrected)', () => {
    const run = async (html: string, headers: Array<[string, string]> = []) => {
      const fetchHop = server({
        'https://example.com/p': {
          kind: 'response',
          status: 200,
          location: null,
          html,
          headers,
          durationMs: 20,
        },
        'https://meta.example/': page(),
        'https://js.example/': page(),
        'https://header.example/': page(),
      });
      const r = await inspect('https://example.com/p', fetchHop);
      return r.ok ? r.value : null;
    };
    const LATE =
      '<script>setTimeout(function () { location.href = "https://js.example/"; }, 3000)</script>';

    it('a literal location beats a meta refresh of delay 0, wherever the meta is', async () => {
      for (const html of [`${META0}${LITERAL}`, `${LITERAL}${META0}`]) {
        const v = await run(html);
        expect(v).toMatchObject({ stopReason: 'final', final: 'https://js.example/' });
        expect(v?.hops[0]?.type).toBe('javascript');
      }
    });

    it('a literal location beats a Refresh header of delay 0', async () => {
      const v = await run(LITERAL, [['refresh', '0; url=https://header.example/']]);
      expect(v).toMatchObject({ stopReason: 'final', final: 'https://js.example/' });
    });

    it('a computed location beats a meta refresh: the chain is a computed redirect', async () => {
      expect((await run(`${META0}${COMPUTED}`))?.stopReason).toBe('computed-redirect');
    });

    it('a meta refresh beats a location in a longer timer', async () => {
      const v = await run(`${META0}${LATE}`);
      expect(v).toMatchObject({ stopReason: 'final', final: 'https://meta.example/' });
    });

    it('a location in a shorter timer beats a meta refresh', async () => {
      const v = await run(`${META5}${LATE}`);
      expect(v).toMatchObject({ stopReason: 'final', final: 'https://js.example/' });
    });

    it('a location only inside a click handler leaves the meta refresh alone', async () => {
      const click =
        '<script>document.body.addEventListener("click", function () { location.href = "https://js.example/"; });</script>';
      const v = await run(`${META0}${click}`);
      expect(v).toMatchObject({ stopReason: 'final', final: 'https://meta.example/' });
    });
  });

  it('a 4xx or 5xx page is not read, as today', async () => {
    for (const status of [403, 500]) {
      const fetchHop = server({ 'https://example.com/e': page(`${FORM}${SUBMIT}`, status) });
      const r = await inspect('https://example.com/e', fetchHop);
      expect(r).toMatchObject({ ok: true, value: { stopReason: 'final' } });
    }
  });
});
