import { expect, expectAccessible, fill, test } from './fixtures.ts';

const CHAIN = {
  input: 'https://bit.example/x',
  hops: [
    {
      index: 0,
      url: 'https://bit.example/x',
      status: 301,
      type: 'permanent',
      location: 'https://t.example/y',
      durationMs: 40,
      flags: ['domain-change'],
    },
    {
      index: 1,
      url: 'https://t.example/y',
      status: 302,
      type: 'temporary',
      location: 'https://destino.example/a?utm_source=x',
      durationMs: 30,
      flags: ['domain-change'],
    },
    {
      index: 2,
      url: 'https://destino.example/a?utm_source=x',
      status: 200,
      type: 'final',
      location: null,
      durationMs: 50,
      flags: [],
    },
  ],
  final: 'https://destino.example/a?utm_source=x',
  stopReason: 'final',
  totalMs: 120,
};

test('names the catalog rule on a cloaked-link hop (001 FR-037a)', async ({ page }) => {
  const destination = 'https://www.gob.example/acta';
  await page.route('**/v1/inspect', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({
        input: 'https://search.brave.com/go/v1#token',
        hops: [
          {
            index: 0,
            url: 'https://search.brave.com/go/v1/token',
            status: 200,
            type: 'interstitial',
            location: destination,
            durationMs: 40,
            flags: ['domain-change'],
            rule: 'cloaked.brave-search',
          },
          {
            index: 1,
            url: destination,
            status: 200,
            type: 'final',
            location: null,
            durationMs: 50,
            flags: [],
          },
        ],
        final: destination,
        stopReason: 'final',
        totalMs: 90,
        catalogVersion: '1.5.0',
      }),
    }),
  );
  await page.goto('/es/inspect');
  await fill(page, 'URL', 'https://search.brave.com/go/v1#token');
  await page.getByRole('button', { name: 'Inspeccionar' }).click();
  await expect(
    page.getByText(
      'Enlace encubierto: página de salida resuelta con la regla «cloaked.brave-search» del catálogo 1.5.0',
    ),
  ).toBeVisible();
  await expect(page.getByText('se siguió el enlace al destino que nombra')).toHaveCount(0);
  await expectAccessible(page);
});

test('a chain that ends on a challenge page does not say it arrived (013 FR-024)', async ({
  page,
}) => {
  await page.route('**/v1/inspect', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({
        input: 'https://bit.example/x',
        hops: [
          { ...CHAIN.hops[0], location: 'https://acceso.example/login' },
          {
            index: 1,
            url: 'https://acceso.example/login',
            status: 403,
            type: 'final',
            location: null,
            durationMs: 50,
            flags: [],
            error: { code: 'inspect.challenge', params: { provider: 'Cloudflare' } },
            rule: 'challenge.cloudflare',
          },
        ],
        final: null,
        stopReason: 'challenge',
        totalMs: 90,
        catalogVersion: '1.8.0',
      }),
    }),
  );
  await page.goto('/es/inspect');
  await fill(page, 'URL', 'https://bit.example/x');
  await page.getByRole('button', { name: 'Inspeccionar' }).click();
  await expect(page.getByText('Se detuvo en una verificación anti-robots')).toBeVisible();
  await expect(page.getByText(/verificación anti-robots de Cloudflare/)).toBeVisible();
  await expect(page.getByText('Llegó al destino.')).toHaveCount(0);
  await expect(page.getByText('Enlace encubierto')).toHaveCount(0);
  await expectAccessible(page);
});

test('a chain that ends on a computed script redirect does not say it arrived (013 FR-030)', async ({
  page,
}) => {
  await page.route('**/v1/inspect', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({
        input: 'https://salto.example/go',
        hops: [
          {
            index: 0,
            url: 'https://salto.example/go',
            status: 200,
            type: 'javascript',
            location: null,
            durationMs: 40,
            flags: [],
            error: { code: 'inspect.computed-redirect' },
          },
        ],
        final: null,
        stopReason: 'computed-redirect',
        totalMs: 40,
      }),
    }),
  );
  await page.goto('/es/inspect');
  await fill(page, 'URL', 'https://salto.example/go');
  await page.getByRole('button', { name: 'Inspeccionar' }).click();
  await expect(
    page.getByText('Se detuvo: la página redirige con un script que no se ejecuta'),
  ).toBeVisible();
  await expect(page.getByText('Llegó al destino.')).toHaveCount(0);
  await expectAccessible(page);
});

test('a Refresh header hop has its own label, not meta refresh (013 FR-011)', async ({ page }) => {
  await page.route('**/v1/inspect', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({
        input: 'https://a.example/',
        hops: [
          {
            index: 0,
            url: 'https://a.example/',
            status: 200,
            type: 'refresh-header',
            location: 'https://b.example/',
            durationMs: 30,
            flags: ['domain-change'],
          },
          { ...CHAIN.hops[2], index: 1, url: 'https://b.example/' },
        ],
        final: 'https://b.example/',
        stopReason: 'final',
        totalMs: 80,
      }),
    }),
  );
  await page.goto('/es/inspect');
  await fill(page, 'URL', 'https://a.example/');
  await page.getByRole('button', { name: 'Inspeccionar' }).click();
  await expect(page.getByText('Redirección por cabecera Refresh')).toBeVisible();
  await expect(page.getByText('Redirección meta refresh')).toHaveCount(0);
  await expectAccessible(page);
});

test('renders the chain and "Limpiar destino" opens the cleaner with it', async ({ page }) => {
  let calls = 0;
  await page.route('**/v1/inspect', (route) => {
    calls++;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: {
        'RateLimit-Remaining': '9',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'RateLimit-Remaining',
      },
      body: JSON.stringify(CHAIN),
    });
  });
  await page.goto('/es/inspect');
  await fill(page, 'URL', 'https://bit.example/x');
  await page.getByRole('button', { name: 'Inspeccionar' }).click();
  await expect(page.getByText('Paso 3')).toBeVisible();
  await expect(page.getByText('Estado 301')).toBeVisible();
  await expect(page.getByText('Llegó al destino.')).toBeVisible();
  expect(calls).toBe(1);
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Limpiar destino' }).click();
  await expect(page).toHaveURL(/\/es\/clean\/#u=/);
  await expect(page.locator('#clean-output')).toHaveText('https://destino.example/a');
});

test('the quota message shows the remaining time and other tools still work', async ({ page }) => {
  await page.route('**/v1/inspect', (route) =>
    route.fulfill({
      status: 429,
      contentType: 'application/json',
      headers: {
        'Retry-After': '1800',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Retry-After',
      },
      body: JSON.stringify({
        code: 'quota.exceeded',
        message: { code: 'quota.exceeded' },
        retryAfterSeconds: 1800,
      }),
    }),
  );
  await page.goto('/es/inspect');
  await fill(page, 'URL', 'https://bit.example/x');
  await page.getByRole('button', { name: 'Inspeccionar' }).click();
  await expect(page.getByRole('alert')).toContainText('30 min');
  await expect(page.getByRole('alert')).toContainText('red compartida');
  await page.goto('/es/clean');
  await fill(page, 'URL', 'https://ejemplo.com/?utm_source=x');
  await expect(page.locator('#clean-output')).toHaveText('https://ejemplo.com/');
});

test('a shared #u= link fills the input but never runs the inspection on its own', async ({
  page,
}) => {
  let calls = 0;
  await page.route('**/v1/inspect', (route) => {
    calls++;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(CHAIN),
    });
  });
  await page.goto(`/es/inspect#u=${encodeURIComponent('https://bit.example/x')}`);
  await expect(page.getByLabel('URL')).toHaveValue('https://bit.example/x');
  await page.waitForTimeout(500);
  expect(calls).toBe(0);
});

test('says how many sites the chain goes through, only from two (016 US1)', async ({ page }) => {
  for (const [lang, button, text] of [
    ['es', 'Inspeccionar', 'Pasa por 3 sitios distintos.'],
    ['en', 'Inspect', 'Goes through 3 different sites.'],
    ['de', 'Untersuchen', 'Führt über 3 verschiedene Websites.'],
  ] as const) {
    await page.route('**/v1/inspect', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ ...CHAIN, domains: 3 }),
      }),
    );
    await page.goto(`/${lang}/inspect`);
    await fill(page, 'URL', 'https://bit.example/x');
    await page.getByRole('button', { name: button }).click();
    await expect(page.getByText(text)).toBeVisible();
    await page.unroute('**/v1/inspect');
  }
  await expectAccessible(page);

  // One site, and a result saved before the 016 (no domains at all, FR-033): no line.
  for (const body of [
    { ...CHAIN, hops: [CHAIN.hops[2]], domains: 1 },
    { ...CHAIN, hops: [CHAIN.hops[2]] },
  ]) {
    await page.route('**/v1/inspect', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify(body),
      }),
    );
    await page.goto('/es/inspect');
    await fill(page, 'URL', 'https://bit.example/x');
    await page.getByRole('button', { name: 'Inspeccionar' }).click();
    await expect(page.getByText('Llegó al destino.')).toBeVisible();
    await expect(page.getByText(/sitios distintos/)).toHaveCount(0);
    await page.unroute('**/v1/inspect');
  }
});

test('a site that asks for cookies does not say the redirects loop (016 US2)', async ({ page }) => {
  await page.route('**/v1/inspect', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({
        input: 'https://tienda.example/',
        hops: [
          {
            index: 0,
            url: 'https://tienda.example/',
            status: 302,
            type: 'temporary',
            location: 'https://tienda.example/',
            durationMs: 40,
            flags: [],
            error: { code: 'inspect.cookie-loop' },
          },
        ],
        final: null,
        stopReason: 'cookie-loop',
        totalMs: 40,
        domains: 1,
        catalogVersion: '1.13.0',
      }),
    }),
  );
  for (const [lang, button, text] of [
    ['es', 'Inspeccionar', 'Se detuvo: el sitio exige cookies'],
    ['en', 'Inspect', 'Stopped: the site requires cookies'],
    ['de', 'Untersuchen', 'Abgebrochen: Die Website verlangt Cookies'],
  ] as const) {
    await page.goto(`/${lang}/inspect`);
    await fill(page, 'URL', 'https://tienda.example/');
    await page.getByRole('button', { name: button }).click();
    await expect(page.getByText(text)).toBeVisible();
  }
  await expect(page.getByText(/bucle|loop|Schleife/i)).toHaveCount(0);
  await expectAccessible(page);
});

test('a page that submits a form on load: reported, never submitted (017 US1)', async ({
  page,
}) => {
  await page.route('**/v1/inspect', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({
        input: 'https://tienda.example/aviso',
        hops: [
          {
            index: 0,
            url: 'https://tienda.example/aviso',
            status: 200,
            type: 'form-submit',
            method: 'POST',
            location: 'https://example.net/recoger',
            durationMs: 40,
            flags: ['domain-change'],
            error: { code: 'inspect.form-submit', params: { method: 'POST' } },
          },
        ],
        final: null,
        stopReason: 'form-submit',
        totalMs: 40,
        domains: 1,
        catalogVersion: '1.14.0',
      }),
    }),
  );
  for (const [lang, button, type, stop] of [
    [
      'es',
      'Inspeccionar',
      'Envío de formulario (detectado, no enviado)',
      'Se detuvo: la página envía un formulario al cargar',
    ],
    [
      'en',
      'Inspect',
      'Form submission (detected, not submitted)',
      'Stopped: the page submits a form on load',
    ],
    [
      'de',
      'Untersuchen',
      'Formularversand (erkannt, nicht abgesendet)',
      'Abgebrochen: Die Seite sendet beim Laden ein Formular ab',
    ],
  ] as const) {
    await page.goto(`/${lang}/inspect`);
    await fill(page, 'URL', 'https://tienda.example/aviso');
    await page.getByRole('button', { name: button }).click();
    await expect(page.getByText(type)).toBeVisible();
    await expect(page.getByText(stop)).toBeVisible();
    await expect(page.getByTestId('inspect-form-action')).toHaveText(
      'POST → https://example.net/recoger',
    );
  }
  await expectAccessible(page);
});
