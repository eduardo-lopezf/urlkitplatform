/**
 * Smart Check, entrega 1 (011/T017, T027, quickstart «Entrega 1»): phase 1 in the browser, on the
 * home page and on its own page. No request carries the link (SC-004), no URL of the result is a
 * link (FR-050) and nothing opens the checked link.
 */
import type { Page, Request } from '@playwright/test';
import {
  checkTool,
  type FetchChain,
  type LookupReputation,
  type MessageCode,
  type SmartCheck,
} from '@urlkit/core';
import { catalog } from '@urlkit/rules';
import { expect, expectAccessible, expectNoUrlLeak, fill, test } from './fixtures.ts';

const INPUT =
  /Pega el enlace o el mensaje|Paste the link or the message|Fügen Sie den Link oder die erhaltene Nachricht ein/;

async function paste(page: Page, text: string) {
  await fill(page, INPUT, text);
}
const level = (page: Page) => page.locator('section.level');

const CASES = [
  {
    text: 'Su paquete está retenido: https://paypal.com@pagos.example/v?utm_source=sms.',
    level: 'red',
    title: 'No lo abras',
    domain: 'pagos.example',
  },
  { text: 'javascript:alert(1)', level: 'red', title: 'No lo abras', domain: null },
  { text: 'https://xn--pypal-4ve.com/', level: 'red', title: 'No lo abras', domain: null },
  { text: 'https://192.0.2.10/login', level: 'yellow', title: 'Ten cuidado', domain: null },
  {
    text: 'https://bit.ly/abc',
    level: 'pending',
    // FR-044: a known shortener says so; FR-046: any other pending link, what is known and what is not.
    title: 'Enlace acortado. Falta comprobar la dirección de destino',
    domain: 'bit.ly',
  },
  {
    text: 'Actualice sus datos en www.ejemplo.com/pago hoy',
    level: 'pending',
    title: 'Sin señales de alarma en la dirección. Falta comprobar el enlace',
    domain: 'ejemplo.com',
  },
  {
    text: 'https://github.com/Taewan-P/gpt_mobile',
    level: 'pending',
    title: 'Sin señales de alarma en la dirección. Falta comprobar el enlace',
    domain: 'github.com',
  },
] as const;

for (const path of ['/es/', '/es/check']) {
  test(`${path}: each entrega-1 case shows its level, icon and real site, sending nothing`, async ({
    page,
    requests,
    baseURL,
  }) => {
    await page.goto(path);
    for (const c of CASES) {
      await paste(page, c.text);
      await expect(level(page)).toHaveAttribute('data-level', c.level);
      await expect(level(page).locator('h2')).toHaveText(c.title);
      await expect(level(page).locator('svg')).toBeVisible();
      if (c.domain) await expect(level(page).locator('.domain strong')).toHaveText(c.domain);
      expectNoUrlLeak(
        requests,
        baseURL ?? '',
        c.text.replace(/^.*?(https?:|javascript:|www\.)/, '$1'),
      );
    }
  });
}

test('the apparent site, the reasons and the version without tracking', async ({ page }) => {
  await page.goto('/es/');
  await paste(page, CASES[0].text);
  await expect(level(page)).toContainText('paypal.com');
  await expect(page.getByTestId('check-cleaned')).toHaveText('https://paypal.com@pagos.example/v');
  await expect(page.getByRole('button', { name: 'Copiar' })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/seguro|segura|fiable/i);
});

test('no URL of the result is a link, and nothing opens the checked link (FR-050)', async ({
  page,
}) => {
  await page.goto('/es/check');
  await paste(page, CASES[0].text);
  await expect(level(page)).toBeVisible();
  const hrefs = await page
    .locator('main a')
    .evaluateAll((links) => links.map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? ''));
  for (const href of hrefs) {
    expect(href.startsWith('/'), href).toBe(true);
    expect(href).not.toContain('pagos.example/v');
  }
  await expect(page.getByTestId('check-cleaned')).not.toHaveAttribute('href');
});

test('a shortener: pending, the follow button with its warning, and Redirect Inspector recommended', async ({
  page,
  requests,
}) => {
  await page.goto('/es/');
  await paste(page, 'https://bit.ly/abc');
  await expect(level(page)).toHaveAttribute('data-level', 'pending');
  // FR-044: a known shortener says so in the title.
  await expect(level(page)).toContainText(
    'Enlace acortado. Falta comprobar la dirección de destino',
  );
  // FR-021: the warning is visible before pressing, next to the button.
  await expect(page.getByRole('button', { name: 'Comprobar el enlace' })).toBeVisible();
  // FR-021: the warning says what the check does: works, where it goes, fraud lists.
  await expect(
    page.getByText(
      'Nuestro servidor visitará el enlace para ver si funciona, a dónde lleva y si aparece en listas de fraudes.',
    ),
  ).toBeVisible();
  await page
    .getByRole('region', { name: 'Para saber más' })
    .getByRole('link', { name: 'Redirect Inspector' })
    .click();
  await expect(page).toHaveURL(/\/es\/inspect\/#u=/);
  await expect(page.getByLabel('URL')).toHaveValue('https://bit.ly/abc');
  // FR-020 and FR-042: nothing is followed without its own click.
  expect(requests.filter((r) => /\/v1\/(inspect|check)/.test(r.url()))).toEqual([]);
});

const WRAPPED =
  'https://www.google.com/url?q=https%3A%2F%2Fcorreos-entrega.xyz%2Fpago%3Fref%3D123&sa=D';

test('a pass-through link shows its destination as the real site, with its signals (FR-011, FR-015)', async ({
  page,
}) => {
  await page.goto('/es/');
  await paste(page, WRAPPED);
  await expect(level(page)).toHaveAttribute('data-level', 'yellow');
  await expect(level(page).locator('.domain strong')).toHaveText('correos-entrega.xyz');
  await expect(level(page).getByText('a través de un enlace de paso de Google')).toBeVisible();
  await expect(level(page)).not.toContainText('google.com');
  const destination = page.getByRole('region', { name: 'En la dirección de destino' });
  await expect(destination).toContainText('extensión');
  await expect(page.getByTestId('check-wrapped')).toHaveText(
    'https://correos-entrega.xyz/pago?ref=123',
  );
  await expectAccessible(page);
});

test('a Proofpoint link shows its destination as the real site, without network (015, Q11)', async ({
  page,
  requests,
  baseURL,
}) => {
  await page.goto('/es/');
  await paste(page, 'https://urldefense.com/v3/__https://example-banco.top/acceso__;!!AbCd!EfGh$');
  await expect(level(page)).toHaveAttribute('data-level', 'yellow');
  await expect(level(page).locator('.domain strong')).toHaveText('example-banco.top');
  await expect(level(page)).toContainText('Proofpoint URL Defense');
  await expect(level(page)).not.toContainText('urldefense.com');
  await expect(page.getByTestId('check-wrapped')).toHaveText('https://example-banco.top/acceso');
  expectNoUrlLeak(requests, baseURL ?? '', 'example-banco.top');
  await expectAccessible(page);
});

const CUT = 'https://urldefense.com/v3/__https://example-banco.top/acceso';
for (const [lang, said] of [
  ['es', 'No se sabe a qué sitio lleva'],
  ['en', 'It’s not known which site it leads to'],
  ['de', 'Es ist nicht bekannt, zu welcher Website er führt'],
] as const) {
  test(`/${lang}/: an unreadable Proofpoint link is pending and never names urldefense.com (015, Q12)`, async ({
    page,
    requests,
    baseURL,
  }) => {
    await page.goto(`/${lang}/check`);
    await paste(page, CUT);
    await expect(level(page)).toHaveAttribute('data-level', 'pending');
    await expect(level(page).locator('.domain strong')).toHaveCount(0);
    await expect(page.locator('main')).toContainText(said);
    await expect(level(page)).not.toContainText('urldefense.com');
    expectNoUrlLeak(requests, baseURL ?? '', 'example-banco.top');
    if (lang === 'es') await expectAccessible(page);
  });
}

test('at 375 px a pass-through link shows the level and its destination without scrolling (FR-072)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/es/check');
  await paste(page, WRAPPED);
  await expect(level(page)).toBeInViewport();
  await expect(level(page).locator('.domain strong')).toHaveText('correos-entrega.xyz');
  await expect(level(page).locator('.domain strong')).toBeInViewport();
});

test('a www link says https:// was added', async ({ page }) => {
  await page.goto('/es/');
  await paste(page, 'Actualice sus datos en www.ejemplo.com/pago hoy');
  await expect(page.getByText('Le hemos añadido «https://»')).toBeVisible();
});

test('two URLs recommend URL Diff without checking; following it opens both', async ({ page }) => {
  await page.goto('/es/');
  await paste(page, 'https://a.example/1 https://a.example/2');
  await expect(level(page)).toHaveCount(0);
  await page.getByRole('link', { name: 'Abrir URL Diff' }).click();
  await expect(page).toHaveURL(/\/es\/diff\/#a=/);
});

test('a text with three links offers them, and only the chosen one is checked', async ({
  page,
}) => {
  await page.goto('/es/');
  await paste(page, 'Opciones: https://uno.example/ , https://bit.ly/x y https://192.0.2.1/');
  await expect(page.getByRole('button', { name: /uno\.example|bit\.ly|192\.0\.2\.1/ })).toHaveCount(
    3,
  );
  await expect(level(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'https://192.0.2.1/' }).click();
  await expect(level(page)).toHaveAttribute('data-level', 'yellow');
});

test('a text without links says so', async ({ page }) => {
  await page.goto('/es/');
  await paste(page, 'Hola, ¿quedamos mañana?');
  await expect(page.getByText('No encontramos ningún enlace en el texto.')).toBeVisible();
});

test('the recommendations open each tool with the link filled in', async ({ page }) => {
  await page.goto('/es/check');
  await paste(page, 'https://bit.ly/abc?utm_source=x');
  const recommendations = page.getByRole('region', { name: 'Para saber más' });
  await expect(recommendations.getByRole('link', { name: 'Smart Cleaner' })).toBeVisible();
  await expect(recommendations.getByRole('link', { name: 'Security Analysis' })).toBeVisible();
  await recommendations.getByRole('link', { name: 'Smart Cleaner' }).click();
  await expect(page).toHaveURL(/\/es\/clean\/#u=/);
});

test('a shared link shows the phase-1 result, also in English', async ({ page }) => {
  await page.goto(`/en/check#u=${encodeURIComponent('https://paypal.com@pagos.example/')}`);
  await expect(level(page)).toHaveAttribute('data-level', 'red');
  await expect(level(page).locator('h2')).toHaveText('Don’t open it');
});

test('at 375 px the level and the real site are visible without scrolling (FR-072)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/es/check');
  await paste(page, CASES[0].text);
  await expect(level(page)).toBeInViewport();
  await expect(level(page).locator('.domain strong')).toBeInViewport();
});

for (const width of [320, 375]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`fits ${width} px in ${colorScheme} mode and is accessible`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height: 800 });
      for (const path of ['/es/check', '/en/check', '/es/']) {
        await page.goto(path);
        await paste(page, CASES[0].text);
        await expect(level(page)).toBeVisible();
        const { scrollWidth, innerWidth } = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(scrollWidth, path).toBeLessThanOrEqual(innerWidth);
        await expectAccessible(page);
      }
    });
  }
}

// 011/T041 (US4): fixed advice per level, in both languages.
for (const [path, text, first] of [
  ['/es/check', 'https://paypal.com@pagos.example/', 'No abras el enlace ni respondas al mensaje.'],
  [
    '/en/check',
    'https://paypal.com@pagos.example/',
    'Don’t open the link or reply to the message.',
  ],
  ['/es/', 'https://bit.ly/abc', 'compruébalo antes de abrirlo'],
  ['/en/', 'https://bit.ly/abc', 'check it before opening it'],
] as const) {
  test(`${path} shows the advice of its level for ${text}`, async ({ page }) => {
    await page.goto(path);
    await paste(page, text);
    const advice = page.getByRole('region', { name: /Qué hacer|What to do/ });
    await expect(advice).toContainText(first);
    expect(await advice.locator('li').count()).toBeGreaterThanOrEqual(2);
  });
}

// 011/T035: phase 2. The API is mocked with the body the API itself would give: each one is made
// here by the core's checkTool, with a synthetic chain and list, so the page sees a real result.
const CORS = { 'Access-Control-Allow-Origin': '*' };
const SOURCE = {
  id: 'tweetfeed',
  name: 'TweetFeed',
  homepage: 'https://tweetfeed.live/',
  license: 'CC0-1.0',
  files: [{ url: 'https://lists.example/l', format: 'tweetfeed-json' as const }],
  categoryMap: { '*': 'phishing' as const },
  matchesIp: false,
  refreshMinutes: 30,
  removal: null,
};

async function phase2(
  url: string,
  hops: string[],
  opts: {
    error?: MessageCode;
    listed?: string[];
    disabled?: boolean;
    challenge?: boolean;
    computed?: boolean;
    /** 016 US2: the last hop redirects back because the site asks for cookies. */
    cookieLoop?: boolean;
    /** 017 US1: the last page submits a form on load to this address. */
    formTo?: string;
    /** 016: the distinct domains of the chain; by default, its different hosts. */
    domains?: number;
  } = {},
): Promise<SmartCheck> {
  const fetchChain: FetchChain = async (input) => ({
    ok: true,
    value: {
      chain: {
        input,
        hops: hops.map((u, index) => {
          const last = index === hops.length - 1;
          return {
            index,
            url: u,
            status: last && opts.error ? null : last ? 200 : 301,
            type: last ? ('final' as const) : ('permanent' as const),
            location: null,
            durationMs: 1,
            flags: [],
            ...(last && opts.error ? { error: { code: opts.error } } : {}),
            ...(last && opts.challenge
              ? {
                  status: 403,
                  error: { code: 'inspect.challenge' as const, params: { provider: 'Cloudflare' } },
                  rule: 'challenge.cloudflare',
                }
              : {}),
            ...(last && opts.computed
              ? {
                  type: 'javascript' as const,
                  error: { code: 'inspect.computed-redirect' as const },
                }
              : {}),
            ...(last && opts.cookieLoop
              ? {
                  status: 302,
                  type: 'temporary' as const,
                  error: { code: 'inspect.cookie-loop' as const },
                }
              : {}),
            ...(last && opts.formTo
              ? {
                  type: 'form-submit' as const,
                  method: 'POST' as const,
                  location: opts.formTo,
                  error: { code: 'inspect.form-submit' as const, params: { method: 'POST' } },
                }
              : {}),
          };
        }),
        final:
          opts.error || opts.challenge || opts.computed || opts.cookieLoop || opts.formTo
            ? null
            : (hops.at(-1) ?? null),
        stopReason: opts.challenge
          ? ('challenge' as const)
          : opts.formTo
            ? ('form-submit' as const)
            : opts.cookieLoop
              ? ('cookie-loop' as const)
              : opts.computed
                ? ('computed-redirect' as const)
                : opts.error
                  ? ('blocked' as const)
                  : ('final' as const),
        totalMs: 1,
        domains: opts.domains ?? new Set(hops.map((u) => new URL(u).hostname)).size,
      },
      finalResponse: null,
    },
  });
  const lookupReputation: LookupReputation = (keys) =>
    opts.disabled
      ? { kind: 'disabled' }
      : {
          observedAt: '2026-12-10T12:00:00.000Z',
          sources: [
            {
              source: SOURCE,
              state: 'loaded',
              dataAsOf: '2026-12-10T11:00:00.000Z',
              version: 'v',
              targets: keys.map((k) => ({
                url: opts.listed?.includes(k.url)
                  ? { category: 'phishing', originalCategory: 'phishing' }
                  : null,
                domain: null,
              })),
            },
          ],
        };
  const r = await checkTool.run({ url, follow: true }, { catalog, fetchChain, lookupReputation });
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}

function mockCheck(
  page: Page,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
) {
  const bodies: Array<{ body: string | null; auth: string | null }> = [];
  void page.route('**/v1/check', (route, request: Request) => {
    bodies.push({ body: request.postData(), auth: request.headers()['authorization'] ?? null });
    return route.fulfill({
      status,
      contentType: 'application/json',
      headers: { ...CORS, 'Access-Control-Expose-Headers': '*', ...headers },
      body: JSON.stringify(body),
    });
  });
  return bodies;
}
const followButton = (page: Page) => page.getByRole('button', { name: 'Comprobar el enlace' });

test('phase 2: a shortener to a listed page turns red, says where it goes and names the lists', async ({
  page,
}) => {
  const body = await phase2(
    'https://bit.ly/abc',
    ['https://bit.ly/abc', 'https://phish.example/login'],
    {
      listed: ['phish.example/login'],
    },
  );
  const sent = mockCheck(page, 200, body);
  await page.goto('/es/');
  await paste(page, 'Su paquete: https://bit.ly/abc gracias');
  await followButton(page).click();
  await expect(level(page)).toHaveAttribute('data-level', 'red');
  await expect(level(page)).toContainText('Te lleva a phish.example');
  await expect(page.getByTestId('check-final')).toHaveText('https://phish.example/login');
  await expect(page.getByTestId('check-lists')).toContainText('Listas consultadas: TweetFeed');
  // US3 scenario 1: which list, which category and the date of its data, for the listed hop.
  const listing = page.getByTestId('check-listings');
  await expect(listing).toContainText('TweetFeed');
  await expect(listing).toContainText('Categoría: Phishing');
  await expect(listing).toContainText('Datos del');
  await expect(listing).toContainText('https://phish.example/login');
  await expect(followButton(page)).toHaveCount(0);
  // FR-052: only the chosen link, never the rest of the message, and never a session.
  expect(sent).toEqual([
    { body: JSON.stringify({ url: 'https://bit.ly/abc', follow: true }), auth: null },
  ]);
  await expectAccessible(page);
});

test('phase 2: no signals shows its disclaimer; incomplete when the lists were not consulted', async ({
  page,
}) => {
  const url = 'https://tienda.example/';
  await page.route('**/v1/check', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: CORS,
      body: JSON.stringify(await phase2(url, [url])),
    }),
  );
  await page.goto('/es/check');
  await paste(page, url);
  await followButton(page).click();
  await expect(level(page)).toHaveAttribute('data-level', 'no-signals');
  await expect(page.getByText('No encontrar señales de alarma no garantiza')).toBeVisible();

  await page.unroute('**/v1/check');
  await page.route('**/v1/check', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: CORS,
      body: JSON.stringify(
        await phase2('https://otra.example/', ['https://otra.example/'], { disabled: true }),
      ),
    }),
  );
  await paste(page, 'https://otra.example/');
  await followButton(page).click();
  await expect(level(page)).toHaveAttribute('data-level', 'incomplete');
  await expect(page.getByTestId('check-lists')).toContainText('No se pudo consultar ninguna lista');
});

test('phase 2: an unresolvable domain is incomplete, never no signals', async ({ page }) => {
  const url = 'https://ya-no-existe.example/';
  mockCheck(page, 200, await phase2(url, [url], { error: 'inspect.blocked.unresolvable' }));
  await page.goto('/es/check');
  await paste(page, url);
  await followButton(page).click();
  await expect(level(page)).toHaveAttribute('data-level', 'incomplete');
  await expect(level(page)).toContainText('No llegamos a ninguna página');
});

test('phase 2: a shortener whose destination does not respond says so and where it went (FR-027a)', async ({
  page,
}) => {
  const last = 'https://s.gone.example/MEX?CN=1';
  mockCheck(
    page,
    200,
    await phase2('https://bit.ly/abc', ['https://bit.ly/abc', last], {
      error: 'inspect.blocked.unresolvable',
    }),
  );
  await page.goto('/es/check');
  await paste(page, 'https://bit.ly/abc');
  await followButton(page).click();
  await expect(level(page)).toHaveAttribute('data-level', 'incomplete');
  await expect(level(page)).toContainText('El destino no responde');
  await expect(level(page)).toContainText('Iba a gone.example');
  await expect(page.getByTestId('check-last')).toHaveText(last);
  const destination = page.getByTestId('check-destination');
  await expect(destination).toContainText('Redirecciones seguidas: 1.');
  await expect(destination).not.toContainText('antes de llegar');
  await expect(page.getByRole('link', { name: 'Comprobar seguridad' })).toHaveCount(0);
});

test('phase 2: a challenge page is incomplete, says so and where it went (013 FR-025)', async ({
  page,
}) => {
  const last = 'https://acceso.example/login';
  mockCheck(
    page,
    200,
    await phase2('https://bit.ly/abc', ['https://bit.ly/abc', last], { challenge: true }),
  );
  await page.goto('/es/check');
  await paste(page, 'https://bit.ly/abc');
  await followButton(page).click();
  await expect(level(page)).toHaveAttribute('data-level', 'incomplete');
  await expect(level(page)).toContainText('Una verificación anti-robots no dejó ver el destino');
  await expect(level(page)).not.toContainText('El destino no responde');
  await expect(level(page)).toContainText('Iba a acceso.example');
  await expect(page.getByTestId('check-last')).toHaveText(last);
  await expect(page.getByRole('link', { name: 'Comprobar seguridad' })).toHaveCount(0);
  await expectAccessible(page);
});

test('phase 2: a computed script redirect is incomplete and says why (013 FR-030)', async ({
  page,
}) => {
  const last = 'https://salto.example/go';
  mockCheck(
    page,
    200,
    await phase2('https://bit.ly/abc', ['https://bit.ly/abc', last], { computed: true }),
  );
  await page.goto('/es/check');
  await paste(page, 'https://bit.ly/abc');
  await followButton(page).click();
  await expect(level(page)).toHaveAttribute('data-level', 'incomplete');
  await expect(level(page)).toContainText('La página redirige con un script que no ejecutamos');
  await expect(level(page)).toContainText('Iba a salto.example');
  await expect(page.getByTestId('check-last')).toHaveText(last);
  await expectAccessible(page);
});

test('phase 2: Smart Cleaner is offered only when the final address carries tracking (FR-045)', async ({
  page,
}) => {
  const final = 'https://tienda.example/encuesta?id=7&utm_source=sms';
  mockCheck(page, 200, await phase2('https://bit.ly/abc', ['https://bit.ly/abc', final]));
  await page.goto('/es/check');
  await paste(page, 'https://bit.ly/abc');
  await followButton(page).click();
  await expect(level(page)).toHaveAttribute('data-level', 'no-signals');
  const cleaner = page
    .getByRole('region', { name: 'Siguiente paso' })
    .getByRole('link', { name: 'Smart Cleaner' });
  const href = (await cleaner.getAttribute('href')) ?? '';
  expect(href.split('#')[0]).toBe('/es/clean/');
  expect(new URLSearchParams(href.split('#')[1]).get('u')).toBe(final);
});

test('phase 2: an arrived destination offers «Comprobar seguridad» with the final address (FR-045)', async ({
  page,
  requests,
}) => {
  const final = 'https://tienda.example/encuesta?id=7';
  mockCheck(page, 200, await phase2('https://bit.ly/abc', ['https://bit.ly/abc', final]));
  await page.goto('/es/check');
  await paste(page, 'https://bit.ly/abc');
  await followButton(page).click();
  await expect(level(page)).toHaveAttribute('data-level', 'no-signals');
  const next = page.getByRole('region', { name: 'Siguiente paso' });
  const target = async (name: string) => {
    const href = (await next.getByRole('link', { name }).getAttribute('href')) ?? '';
    return [href.split('#')[0], new URLSearchParams(href.split('#')[1]).get('u')];
  };
  // FR-045: nothing to clean in the final address, so no Smart Cleaner.
  await expect(next.getByRole('link', { name: 'Smart Cleaner' })).toHaveCount(0);
  expect(await target('Redirect Inspector')).toEqual(['/es/inspect/', 'https://bit.ly/abc']);
  // FR-036: «Comprobar seguridad» checks; nothing says the link is safe.
  await expect(next).not.toContainText(/\bsegur[oa]s?\b/i);
  // FR-045: a tool offered as a button is not repeated under «Para saber más».
  const more = page.getByRole('region', { name: 'Para saber más' });
  await expect(more.getByRole('link', { name: 'Security Analysis' })).toHaveCount(0);
  await expect(more.getByRole('link', { name: 'Redirect Inspector' })).toHaveCount(0);
  await next.getByRole('link', { name: 'Comprobar seguridad' }).click();
  await expect(page).toHaveURL(/\/es\/security\/#u=/);
  await expect(page.getByLabel('URL')).toHaveValue(final);
  // FR-042: Security Analysis does not run until the person asks.
  expect(requests.filter((r) => /\/v1\/security/.test(r.url()))).toEqual([]);
  await expectAccessible(page);
});

test('phase 2: with the quota used up, phase 1 stays and the wait is shown (FR-026)', async ({
  page,
}) => {
  mockCheck(
    page,
    429,
    { code: 'quota.exceeded', retryAfterSeconds: 600 },
    { 'Retry-After': '600' },
  );
  await page.goto('/es/');
  await paste(page, 'https://bit.ly/abc');
  await followButton(page).click();
  await expect(page.getByRole('alert')).toContainText('10 min');
  await expect(level(page)).toHaveAttribute('data-level', 'pending');
});

test('phase 2: with the API down, phase 1 still works and the check is unavailable (FR-027)', async ({
  page,
}) => {
  await page.route('**/v1/check', (route) => route.abort());
  await page.goto('/es/');
  await paste(page, 'https://bit.ly/abc');
  await followButton(page).click();
  await expect(page.getByRole('alert')).toContainText('No hemos podido seguir el enlace');
  await expect(page.getByRole('alert')).toContainText('Sigues sin saber a dónde lleva');
  await expect(level(page)).toHaveAttribute('data-level', 'pending');
});

test('phase 2: changing the pasted text discards its result', async ({ page }) => {
  const url = 'https://tienda.example/';
  mockCheck(page, 200, await phase2(url, [url]));
  await page.goto('/es/');
  await paste(page, url);
  await followButton(page).click();
  await expect(level(page)).toHaveAttribute('data-level', 'no-signals');
  await paste(page, 'https://bit.ly/otro');
  await expect(level(page)).toHaveAttribute('data-level', 'pending');
  await expect(followButton(page)).toBeVisible();
});

test('phase 2: no button for a link the server cannot follow', async ({ page }) => {
  await page.goto('/es/');
  await paste(page, 'javascript:alert(1)');
  await expect(level(page)).toHaveAttribute('data-level', 'red');
  await expect(followButton(page)).toHaveCount(0);
});

test('phase 2: says how many sites the link went through, only from two (016 US1)', async ({
  page,
}) => {
  const hops = ['https://go.example/a', 'https://t.example/c', 'https://tienda.example/'];
  for (const [lang, follow, text] of [
    ['es', 'Comprobar el enlace', 'El enlace pasó por 3 sitios distintos.'],
    ['en', 'Check the link', 'The link went through 3 different sites.'],
    ['de', 'Link prüfen', 'Der Link führte über 3 verschiedene Websites.'],
  ] as const) {
    mockCheck(page, 200, await phase2(hops[0]!, hops));
    await page.goto(`/${lang}/check`);
    await paste(page, hops[0]!);
    await page.getByRole('button', { name: follow }).click();
    await expect(page.getByText(text)).toBeVisible();
    await page.unroute('**/v1/check');
  }
  await expectAccessible(page);

  const url = 'https://tienda.example/';
  mockCheck(
    page,
    200,
    await phase2(url, [url, 'https://www.tienda.example/inicio'], { domains: 1 }),
  );
  await page.goto('/es/check');
  await paste(page, url);
  await followButton(page).click();
  await expect(level(page)).toHaveAttribute('data-level', 'no-signals');
  await expect(page.getByText(/sitios distintos/)).toHaveCount(0);
});

test('phase 2: a site that asks for cookies is incomplete, not a loop (016 US2)', async ({
  page,
}) => {
  const last = 'https://tienda.example/comprobar';
  for (const [lang, follow, title] of [
    ['es', 'Comprobar el enlace', 'El sitio exige cookies'],
    ['en', 'Check the link', 'The site requires cookies'],
    ['de', 'Link prüfen', 'Die Website verlangt Cookies'],
  ] as const) {
    mockCheck(
      page,
      200,
      await phase2('https://tienda.example/', ['https://tienda.example/', last], {
        cookieLoop: true,
      }),
    );
    await page.goto(`/${lang}/check`);
    await paste(page, 'https://tienda.example/');
    await page.getByRole('button', { name: follow }).click();
    await expect(level(page)).toHaveAttribute('data-level', 'incomplete');
    await expect(level(page)).toContainText(title);
    await expect(page.getByTestId('check-last')).toHaveText(last);
    await page.unroute('**/v1/check');
  }
  await expectAccessible(page);
});

test('phase 2: a page that submits a form on load is incomplete, with its domain (017 US1)', async ({
  page,
}) => {
  const last = 'https://tienda.example/aviso';
  for (const [lang, follow, title, domainText] of [
    ['es', 'Comprobar el enlace', 'La página envía un formulario al abrirse', 'a example.net'],
    ['en', 'Check the link', 'The page submits a form when it opens', 'to example.net'],
    ['de', 'Link prüfen', 'Die Seite sendet beim Öffnen ein Formular ab', 'an example.net'],
  ] as const) {
    mockCheck(
      page,
      200,
      await phase2('https://tienda.example/', ['https://tienda.example/', last], {
        formTo: 'https://www.example.net/recoger',
      }),
    );
    await page.goto(`/${lang}/check`);
    await paste(page, 'https://tienda.example/');
    await page.getByRole('button', { name: follow }).click();
    await expect(level(page)).toHaveAttribute('data-level', 'incomplete');
    await expect(level(page)).toContainText(title);
    await expect(page.getByTestId('check-form-domain')).toContainText(domainText);
    await page.unroute('**/v1/check');
  }
  await expectAccessible(page);
});

test('phase 2: without a form, there is no form line (017)', async ({ page }) => {
  mockCheck(page, 200, await phase2('https://tienda.example/', ['https://tienda.example/']));
  await page.goto('/es/check');
  await paste(page, 'https://tienda.example/');
  await followButton(page).click();
  await expect(level(page)).toHaveAttribute('data-level', 'no-signals');
  await expect(page.getByTestId('check-form-domain')).toHaveCount(0);
});
