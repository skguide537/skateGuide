import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test('the mobile map search keeps its accessible name while filtering spots', async ({ page, baseURL }) => {
  await page.route(/^https?:\/\//, (route) => {
    const url = new URL(route.request().url());
    return url.origin === baseURL && url.pathname !== '/_next/image'
      ? route.continue()
      : route.abort();
  });
  await page.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({
    contentType: 'image/png',
    body: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGN4AAAA4gDhFXZEAAAAAABJRU5ErkJggg==',
      'base64',
    ),
  }));

  await page.goto('/map');
  const drawer = page.locator('.MuiDrawer-paper');
  await expect(drawer.getByRole('heading', { name: 'Skate Spots', exact: true })).toBeVisible();
  await expect(drawer.getByRole('textbox')).toBeVisible();
  const markers = page.locator('#map-container .leaflet-marker-icon');
  await expect(markers).toHaveCount(2);

  const search = drawer.getByRole('textbox', { name: 'Search spots', exact: true });
  await expect(search).toBeVisible();
  await expect(search).toHaveAttribute('placeholder', 'Search spots, tags, locations...');
  const park = 'E2E Tel Aviv Plaza';
  await search.fill(park);
  await expect(search).toHaveValue(park);
  await expect(markers).toHaveCount(1);

  await search.clear();
  await expect(search).toHaveValue('');
  await expect(markers).toHaveCount(2);
});
