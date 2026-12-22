import { expect, expectAccessible, fill, test } from './fixtures.ts';

test('names the real site behind userinfo (quickstart 9)', async ({ page }) => {
  await page.goto('/es/explain');
  await fill(page, 'URL', 'https://paypal.com@ejemplo-malo.xyz/login');
  await expect(page.locator('mark')).toHaveText('ejemplo-malo.xyz');
  await expect(page.locator('.signals')).toContainText('El sitio real es ejemplo-malo.xyz');
  await expect(page.locator('.signals')).not.toContainText(/seguro|peligroso/i);
});

test('says where a Proofpoint link leads, without its service data (015, Q9)', async ({ page }) => {
  await page.goto('/es/explain');
  await fill(page, 'URL', 'https://urldefense.com/v3/__https://example.net/acceso__;!!AbCd!EfGh$');
  await expect(page.locator('.parts')).toContainText(
    'Proofpoint URL Defense lleva aquí, codificado, el destino real: https://example.net/acceso (sitio: example.net).',
  );
  await expect(page.locator('main')).not.toContainText('AbCd');
  await expect(page.locator('main')).not.toContainText('EfGh');
  await expectAccessible(page);
});

for (const [lang, said] of [
  ['es', 'pero su destino no se puede leer'],
  ['en', 'but its destination can’t be read'],
  ['de', 'aber sein Ziel lässt sich nicht lesen'],
] as const) {
  test(`/${lang}/: an unreadable Proofpoint link is never shown as the real site (015 FR-011, Q10)`, async ({
    page,
  }) => {
    await page.goto(`/${lang}/explain`);
    await fill(page, 'URL', 'https://urldefense.com/v3/__https://example.net/acceso');
    await expect(page.locator('.signals')).toContainText(said);
    await expect(page.locator('#explain-site')).toHaveCount(0);
    await expect(page.locator('mark')).toHaveCount(0);
  });
}

test('explains a campaign URL part by part', async ({ page }) => {
  await page.goto('/es/explain');
  await fill(page, 'URL', 'https://www.tienda.example.com/oferta?utm_source=boletin&color=rojo');
  await expect(page.getByText('utm_source: parámetro de seguimiento de UTM')).toBeVisible();
  await expect(page.getByText('color: parámetro que el sitio puede usar')).toBeVisible();
});

test('a homograph shows its Punycode and a notice', async ({ page }) => {
  await page.goto('/es/explain');
  await fill(page, 'URL', 'https://аррӏе.com/');
  await expect(page.locator('.site mark')).toHaveText('xn--80ak6aa92e.com');
  await expect(page.locator('.site')).toContainText('Imita a: аррӏе.com');
  await expect(page.locator('.signals')).toContainText('otro alfabeto');
  // The part-by-part list agrees with the card: next to "El sitio real" it must not show the
  // Unicode form, which reads as the site it imitates (simulated pre-test, 2026-11-17).
  const parts = page.locator('.parts');
  await expect(parts.locator('dt', { hasText: 'Dominio registrable' })).toContainText(
    'xn--80ak6aa92e.com',
  );
  await expect(parts.locator('dt', { hasText: 'Host' })).toContainText('xn--80ak6aa92e.com');
  await expect(parts).not.toContainText('аррӏе.com');
});

test('opening another shared link in the same tab shows that link', async ({ page }) => {
  // Only the fragment changes, so the browser does not load the page again (pre-test 2026-11-17).
  await page.goto(`/es/explain#u=${encodeURIComponent('https://paypal.com@ejemplo-malo.xyz/')}`);
  await expect(page.locator('.site mark')).toHaveText('ejemplo-malo.xyz');
  await page.evaluate(() => {
    location.hash = `u=${encodeURIComponent('https://login.example.com.evil.top/')}`;
  });
  await expect(page.locator('.site mark')).toHaveText('evil.top');
});

test('a legitimate international domain keeps its Unicode form first', async ({ page }) => {
  await page.goto('/es/explain');
  await fill(page, 'URL', 'https://www.münchen.de/');
  await expect(page.locator('.site mark')).toHaveText('münchen.de');
  await expect(page.locator('.site')).toContainText('www.xn--mnchen-3ya.de');
  await expect(page.locator('.site')).not.toContainText('Imita a');
});

test('switching language changes the text and keeps the URL', async ({ page }) => {
  const url = 'https://paypal.com@ejemplo-malo.xyz/login';
  await page.goto(`/es/explain#u=${encodeURIComponent(url)}`);
  await expect(page.locator('.signals')).toContainText('El sitio real');
  await page.getByRole('link', { name: 'English' }).click();
  await expect(page).toHaveURL(/\/en\/explain\/#u=/);
  await expect(page.locator('.signals')).toContainText('The real site is ejemplo-malo.xyz');
});

test('the explain page is accessible (AA)', async ({ page }) => {
  await page.goto('/es/explain');
  await fill(
    page,
    'URL',
    'https://paypal.com@ejemplo-malo.xyz:8081/login?u=https%3A%2F%2Fx.example',
  );
  await expect(page.locator('.signals')).toBeVisible();
  await expectAccessible(page);
});

for (const [lang, label, said] of [
  [
    'es',
    'Parámetro del fragmento',
    'seccion: parámetro que lee la página. No se envía al servidor.',
  ],
  [
    'en',
    'Fragment parameter',
    'seccion: a parameter the page reads. It is not sent to the server.',
  ],
  [
    'de',
    'Fragment-Parameter',
    'seccion: ein Parameter, den die Seite liest. Er wird nicht an den Server gesendet.',
  ],
] as const) {
  test(`/${lang}/: describes each param of a query-shaped fragment (018, US3)`, async ({
    page,
  }) => {
    await page.goto(`/${lang}/explain`);
    await fill(page, 'URL', 'https://example.com/#utm_source=x&seccion=3');
    const parts = page.locator('.parts');
    await expect(parts).toContainText(label);
    await expect(parts).toContainText('utm_source=x');
    await expect(parts).toContainText(said);
    await expectAccessible(page);
  });
}
