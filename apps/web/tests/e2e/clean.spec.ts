import { expect, expectAccessible, expectNoUrlLeak, fill, test } from './fixtures.ts';

test('paste → clean result → copy, without sending the URL anywhere', async ({
  page,
  context,
  requests,
  baseURL,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/es/clean');
  await fill(page, 'URL', 'https://shop.example/p?id=7&utm_source=secreto-campana&fbclid=y');
  const output = page.locator('#clean-output');
  await expect(output).toHaveText('https://shop.example/p?id=7');
  await expect(page.getByText('utm_source=secreto-campana')).toBeVisible();
  await page.getByRole('button', { name: 'Copiar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copiado' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    'https://shop.example/p?id=7',
  );
  expectNoUrlLeak(requests, baseURL ?? '', 'secreto-campana');
  expect(await context.cookies()).toEqual([]);
});

test('unwraps a Google redirect (quickstart 2)', async ({ page }) => {
  await page.goto('/es/clean');
  await fill(
    page,
    'URL',
    'https://www.google.com/url?q=https%3A%2F%2Fejemplo.com%2F%3Futm_medium%3Dz',
  );
  await expect(page.locator('#clean-output')).toHaveText('https://ejemplo.com/');
});

test('reads a Proofpoint URL Defense link without network (015, Q1 and Q3)', async ({
  page,
  requests,
  baseURL,
}) => {
  await page.goto('/es/clean');
  await fill(page, 'URL', 'https://urldefense.com/v3/__https://example.net/acceso__;!!AbCd!EfGh$');
  await expect(page.locator('#clean-output')).toHaveText('https://example.net/acceso');
  await expect(page.getByText('Proofpoint URL Defense').first()).toBeVisible();
  await fill(
    page,
    'URL',
    'https://urldefense.proofpoint.com/v2/url?u=https-3A__example.net_acceso-3Fid-3D7-26utm-5Fsource-3Dx&d=DwMFAg&c=abc&r=def&m=ghi&s=jkl&e=',
  );
  await expect(page.locator('#clean-output')).toHaveText('https://example.net/acceso?id=7');
  await expect(page.getByText('Proofpoint URL Defense').first()).toBeVisible();
  // SC-004: nothing leaves the page but the metrics, and those never carry the link.
  expectNoUrlLeak(requests, baseURL ?? '', 'example.net');
});

test('warns that a cloaked link hides its destination instead of calling it clean (FR-015a)', async ({
  page,
}) => {
  await page.goto('/es/clean');
  const url = `https://search.brave.com/go/v1#${'A'.repeat(48)}`;
  await fill(page, 'URL', url);
  await expect(page.locator('#clean-output')).toHaveText(url);
  await expect(page.getByRole('status').filter({ hasText: 'Brave Search' })).toContainText(
    'Es un enlace de Brave Search que oculta su destino',
  );
  await expect(page.getByText('Esta URL ya está limpia')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Expandir enlace acortado' })).toBeVisible();
});

test('"limpieza máxima" shows the preview and persists after reload', async ({ page }) => {
  await page.goto('/es/clean');
  const url = 'https://www.amazon.es/Altavoz/dp/B08N5WRWNW/ref=sr_1_3?crid=2X&qid=1';
  await fill(page, 'URL', url);
  await expect(page.getByText('Con limpieza máxima quedaría así')).toBeVisible();
  await expect(page.locator('.preview output')).toHaveText('https://www.amazon.es/dp/B08N5WRWNW');
  await page.getByRole('switch', { name: 'Limpieza máxima' }).check();
  await expect(page.locator('#clean-output')).toHaveText('https://www.amazon.es/dp/B08N5WRWNW');
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Limpieza máxima' })).toBeChecked();
});

test('keeping a removed param recalculates the result', async ({ page }) => {
  await page.goto('/es/clean');
  await fill(page, 'URL', 'https://ejemplo.com/?utm_source=x&id=1');
  await page.getByLabel('Conservar utm_source').check();
  await expect(page.locator('#clean-output')).toHaveText('https://ejemplo.com/?utm_source=x&id=1');
});

test('a shared link keeps its list and mode without changing the visitor’s mode', async ({
  page,
}) => {
  const link = encodeURIComponent('https://ejemplo.com/?utm_source=x&id=1');
  await page.goto(`/es/clean#u=${link}&m=max&k=utm_source`);
  await expect(page.locator('#clean-output')).toHaveText('https://ejemplo.com/?utm_source=x&id=1');
  await expect(page.getByLabel('Conservar utm_source')).toBeChecked();
  await expect(page.getByRole('switch', { name: 'Limpieza máxima' })).toBeChecked();
  await page.goto('/es/clean');
  await expect(page.getByRole('switch', { name: 'Limpieza máxima' })).not.toBeChecked();
});

test('an already clean URL says so', async ({ page }) => {
  await page.goto('/en/clean');
  await fill(page, 'URL', 'https://ejemplo.com/ruta?id=1');
  await expect(page.getByText('This URL is already clean')).toBeVisible();
});

test('the cleaner page is accessible (AA)', async ({ page }) => {
  await page.goto('/es/clean');
  await fill(page, 'URL', 'https://shop.example/p?id=7&utm_source=x');
  await expect(page.locator('#clean-output')).toBeVisible();
  await expectAccessible(page);
});

for (const [lang, label, keep] of [
  ['es', 'en el fragmento', 'Conservar utm_source'],
  ['en', 'in the fragment', 'Keep utm_source'],
  ['de', 'im Fragment', 'utm_source behalten'],
] as const) {
  test(`removes tracking from the fragment and says where it was (018, US1, ${lang})`, async ({
    page,
    requests,
    baseURL,
  }) => {
    await page.goto(`/${lang}/clean`);
    await fill(page, 'URL', 'https://ejemplo.com/articulo#utm_source=fragmento-x');
    await expect(page.locator('#clean-output')).toHaveText('https://ejemplo.com/articulo');
    await expect(page.getByText(label, { exact: true })).toBeVisible();
    await expectAccessible(page);
    await page.getByLabel(keep).check();
    await expect(page.locator('#clean-output')).toHaveText(
      'https://ejemplo.com/articulo#utm_source=fragmento-x',
    );
    expectNoUrlLeak(requests, baseURL ?? '', 'fragmento-x');
  });
}
